// planner.js — Wochenplan-Ansicht (#/planner). Deterministischer Generator,
// Tag sperren / neu würfeln / manuell wählen, Reste-Tage, "Einkaufsliste erstellen".
// Persistenz: 'plans' (id "current") + kv 'plannerRecent' (Rotation über Wochen).

import { state, getRecipe, getStoredRecipe, getItemIndex, onState } from "../../store.js";
import * as db from "../../data/db.js";
import { getTotalMinutes } from "../../data/derive.js";
import { estimateNutrition, formatKcal } from "../../data/nutrition.js";
import { goalShare } from "../../data/nutritionGoal.js";
import { getNutritionGoal } from "../../data/settings.js";
import { esc, appHeader, wireHeader, buildLine, keepFocus, clickOnKey } from "../../ui/helpers.js";
import { aiErrorText } from "../../ai/errorText.js";
import { openSheet } from "../../ui/sheet.js";
import { askConfirm, askText, showNotice } from "../../ui/dialog.js";
import { openDetail, markCooked } from "../cookbook/detail.js";
import { navigate } from "../../router.js";
import { generatePlan, carryLocks, currentWeek, followingWeek, placeInWeek, replaceDay, snapToMonday, planRecipeIds, mealsPerRecipe, mondayOf, weekNutrition, isDinner, restingIds, weekdayIndex, DAYS, MEAL_CATEGORIES } from "./logic.js";
import { openDeck } from "./deck.js";
import { balanceLine } from "../longevity/balance.js";
import { cookedToday, noteCooked } from "../../data/cookedToday.js";
import { mealDates } from "../../data/mealLog.js";
import { isDisliked } from "../../data/taste.js";
import { dropMovedLeftovers, getMeals } from "../../data/mealStore.js";
import { addRecipesToList, showAddedSheet } from "../shopping/shopping.js";
import { shortDate, t, tCat, tCuisine, tDay } from "../../i18n.js";

const PLAN_ID = "current";
const RECENT_KEY = "plannerRecent";

let PLAN = null;
let leftovers = false;
let opening = false; // „Swipe through dishes“ wird gerade geöffnet
let goal = null; // Ernährungsziel, bei jedem Öffnen neu gelesen
const cooking = new Set(); // „Gekocht“ getippt, Rezept noch nicht gespeichert (cookKey)
let unsentWish = ""; // Wunsch einer gescheiterten KI-Anfrage: steht beim nächsten Versuch wieder im Feld

async function loadPlan() {
  PLAN = await db.get("plans", PLAN_ID) || null;
  if (PLAN && PLAN.weekOf) PLAN.weekOf = snapToMonday(PLAN.weekOf);
  leftovers = await db.kvGet("plannerLeftovers", false);
  goal = await getNutritionGoal();
}
function savePlan() {
  if (!PLAN) return;
  db.put("plans", { ...PLAN, id: PLAN_ID }).catch(() => {});
  dropMovedLeftovers(PLAN, new Date()).catch(() => {});
}

const cookKey = (d) => `${PLAN.weekOf}|${d.day}|${d.recipeId}`;
const isCooked = (d) => !!d.cooked || cooking.has(cookKey(d));

/** Rotation: kürzlich gekocht + letzte Pläne (Regeln in logic.js). */
async function buildAvoidSet() {
  const [recent, meals] = await Promise.all([db.kvGet(RECENT_KEY, []), getMeals().catch(() => [])]);
  return restingIds(state.recipes, { recent, meals });
}

async function rememberPlan(plan) {
  const recent = await db.kvGet(RECENT_KEY, []);
  const merged = [...new Set([...planRecipeIds(plan), ...recent])].slice(0, 14);
  await db.kvSet(RECENT_KEY, merged);
}

async function regenerate({ keepLocks = true } = {}) {
  const avoid = await buildAvoidSet();
  const monday = mondayOf(new Date());
  const weekOf = PLAN && PLAN.weekOf > monday ? PLAN.weekOf : monday; // schon für die nächste Woche ausgesucht: dort weiter
  PLAN = generatePlan(state.recipes, {
    weekOf,
    avoidIds: avoid,
    locked: keepLocks ? carryLocks(PLAN, weekOf) : {},
    leftovers,
    seed: Date.now() & 0xffffffff,
  });
  savePlan();
  await rememberPlan(PLAN);
}

/**
 * Ein gewischtes Gericht in den Plan. Der wird jedes Mal frisch gelesen: Von der Startseite aus war der Wochenplan
 * vielleicht noch nie offen. Ist diese Woche kein Tag mehr frei, fragt die App, bevor sie die nächste beginnt.
 */
async function addToWeek(recipe) {
  await loadPlan();
  const today = new Date();
  const taken = (d) => !!d.recipeId && isCooked(d);
  const say = (key, day, old = "") => t(key, { name: recipe.name, d: tDay(day), old });
  let plan = structuredClone(currentWeek(PLAN, today)); // scheitert das Speichern, bleibt der angezeigte Plan, wie er war
  const there = plan.days.find((d) => d.recipeId === recipe.id && !d.leftoverOf && !taken(d));
  if (there) return { day: there.day, text: say("ideas.plannedSay", there.day) }; // z. B. in einem zweiten Fenster eingeplant
  let spot = placeInWeek(plan, recipe, today, taken);
  const newWeek = !spot;
  if (newWeek) {
    const next = plan.weekOf === mondayOf(today) ? followingWeek(plan) : null;
    spot = next && placeInWeek(next, recipe, today, taken);
    if (!spot) { showNotice(t("ideas.noRoom")); return null; }
    if (!(await askConfirm(t("ideas.weekFull"), { ok: t("ideas.nextWeek") }))) return null;
    plan = next;
  }
  const before = PLAN;
  PLAN = plan; // vor dem Schreiben: ein „Gekocht“, das jetzt fertig wird, speichert dann schon diesen Stand
  try { await db.put("plans", { ...plan, id: PLAN_ID }); } catch (e) { PLAN = before; throw e; }
  await rememberPlan(PLAN).catch(() => {}); // nur für die Abwechslung: geplant ist es schon
  const old = spot.replaced && getRecipe(spot.replaced);
  return { day: spot.day, newWeek, text: say(old ? "ideas.plannedInstead" : "ideas.plannedSay", spot.day, old ? old.name : "") };
}

/** „Swipe through dishes“, vom Wochenplan und von der Startseite. onPlanned: Ansicht dahinter neu zeichnen. */
export async function openIdeas({ onPlanned = () => {} } = {}) {
  if (opening) return; // ein Doppeltipp öffnet ein Blatt, nicht zwei
  opening = true;
  try {
    await loadPlan();
    const plan = currentWeek(PLAN, new Date());
    let queue = Promise.resolve(); // zwei schnell getippte Karten nacheinander, sonst nehmen beide denselben Tag
    await openDeck({
      plannedIds: planRecipeIds(plan), avoidIds: await buildAvoidSet(),
      onWeek: (recipe) => {
        const job = queue.then(() => addToWeek(recipe));
        queue = job.catch(() => {});
        return job.then((done) => { if (done) onPlanned(); return done; });
      },
    });
  } finally { opening = false; }
}

async function rerollDay(day) {
  const avoid = await buildAvoidSet();
  for (const d of PLAN.days) if (d.recipeId) avoid.add(d.recipeId); // Rest der Woche meiden
  const locked = {};
  for (const d of PLAN.days) if (d.day !== day) locked[d.day] = d;
  const fresh = generatePlan(state.recipes, {
    weekOf: PLAN.weekOf, avoidIds: avoid, locked, leftovers, seed: Date.now() & 0xffffffff,
  });
  PLAN = replaceDay(PLAN, fresh.days.find((d) => d.day === day));
  savePlan();
}

function dayDate(weekOf, idx) {
  const d = new Date(weekOf);
  d.setDate(d.getDate() + idx);
  return shortDate(d);
}

function dayCardHTML(entry, idx) {
  const r = entry.recipeId ? getRecipe(entry.recipeId) : null;
  const slotBadge = entry.leftoverOf
    ? `<span class="badge prep">${t("planner.leftoverOf", { d: esc(tDay(entry.leftoverOf)) })}</span>`
    : entry.slot === "besonders"
      ? `<span class="badge besonders">${t("badge.besonders")}</span>`
      : `<span class="badge alltag">${t("badge.alltag")}</span>`;
  const mins = r ? getTotalMinutes(r) : null;
  const on = (text) => esc(`${text}, ${tDay(entry.day)}`); // jeder Tag hat dieselben Knöpfe
  return `
    <div class="plan-day ${entry.locked ? "locked" : ""}" data-day="${entry.day}" role="group" aria-label="${esc(tDay(entry.day))}">
      <div class="pd-head">
        <span class="pd-day">${esc(tDay(entry.day))} <span class="pd-date">${dayDate(PLAN.weekOf, idx)}</span></span>
        ${slotBadge}
      </div>
      ${r ? `
        <button class="pd-recipe" data-open="${esc(r.id)}">
          <span class="pd-name">${esc(r.name)}</span>
          <span class="pd-meta">${mins ? `⏱ ${mins} min` : ""}${r.cuisine ? ` · ${esc(tCuisine(r.cuisine))}` : ""}${r.mealPrep ? " · 🍱" : ""}<span class="pd-kcal"></span></span>
        </button>` : `<p class="pd-empty">${t("planner.noRecipe")}</p>`}
      ${entry.leftoverOf ? "" : `
      <div class="pd-actions">
        <button class="icon-btn pd-lock" data-key="${entry.day}" aria-label="${on(t(entry.locked ? "planner.unlock" : "planner.lock"))}" title="${entry.locked ? t("planner.unlock") : t("planner.lock")}">${entry.locked ? "🔒" : "🔓"}</button>
        <button class="icon-btn pd-reroll" data-key="${entry.day}" aria-label="${on(t("planner.reroll"))}" title="${t("planner.reroll")}">🔄</button>
        <button class="icon-btn pd-pick" data-key="${entry.day}" aria-label="${on(t("planner.pick"))}" title="${t("planner.pick")}">📖</button>
        ${r ? `<button class="btn-sec pd-cooked" data-key="${entry.day}" ${isCooked(entry) ? "disabled" : ""}>${t(isCooked(entry) ? "planner.cookedDone" : "planner.cooked")}</button>` : ""}
      </div>`}
    </div>`;
}

export function renderPlanner(container) {
  container.innerHTML = `
    ${appHeader({
      icon: "🗓",
      title: t("planner.title"),
      sub: t("planner.subtitle"),
      subId: "plan-sub",
      source: "planner",
      extra: `
      <div class="plan-controls">
        <button class="btn-primary" id="genBtn">${t("planner.newWeek")}</button>
        <button class="btn-sec" id="ideasBtn">${t("ideas.open")}</button>
        <button class="btn-sec" id="shopBtn">${t("planner.makeShopping")}</button>
        <button class="btn-sec" id="aiBtn" style="display:none">${t("planner.aiWish")}</button>
        <label class="check" style="margin:0"><input type="checkbox" id="leftoverChk" /> ${t("planner.leftovers")}</label>
      </div>`,
    })}
    <main class="app-main">
      <div id="plan-week" class="plan-week" hidden></div>
      <button id="plan-balance" class="plan-balance" hidden></button>
      <div id="plan-days"><p class="empty">…</p></div>
    </main>
    ${buildLine()}
  `;
  wireHeader(container, "planner");

  loadPlan().then(() => {
    container.querySelector("#leftoverChk").checked = leftovers;
    paintDays(container);
  });

  container.querySelector("#leftoverChk").onchange = (e) => {
    leftovers = e.target.checked;
    db.kvSet("plannerLeftovers", leftovers).catch(() => {});
  };

  container.querySelector("#genBtn").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    await regenerate();
    btn.disabled = false;
    paintDays(container);
  };

  container.querySelector("#ideasBtn").onclick = () => openIdeas({ onPlanned: () => paintDays(container) });

  container.querySelector("#shopBtn").onclick = async (e) => {
    if (!PLAN) { showNotice(t("planner.needPlan")); return; }
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    let res;
    try {
      const recipes = planRecipeIds(PLAN).map((id) => getStoredRecipe(id)).filter(Boolean);
      res = await addRecipesToList(recipes, { plan: true, meals: mealsPerRecipe(PLAN) }); // Lager + Basics abgezogen (T6); Herkunft „Wochenplan“ (T9)
    } finally {
      btn.disabled = false;
    }
    const { items, skipped } = res;
    if (!items.length) { showNotice(skipped ? t("detail.allInStock") : t("detail.nothingToAdd")); return; }
    showAddedSheet(res, { onToList: () => navigate("shopping") }); // T9 (UX-14): statt confirm()
  };

  // Optionaler KI-Hook (Premium): Wochenplan per Wunsch anpassen
  import("../../ai/gate.js").then((gate) => {
    if (!gate.isPremium()) return;
    const aiBtn = container.querySelector("#aiBtn");
    if (!aiBtn) return;
    aiBtn.style.display = "";
    aiBtn.onclick = async () => {
      if (!PLAN) { showNotice(t("planner.needPlan")); return; }
      const wish = await askText({
        title: t("planner.aiWishTitle"), label: t("planner.aiWishLabel"), placeholder: t("planner.aiWishPlaceholder"),
        value: unsentWish, examples: [t("planner.aiWishEx1"), t("planner.aiWishEx2"), t("planner.aiWishEx3")],
        note: t("planner.aiWishLocked"), ok: t("planner.aiWishGo"),
      });
      if (!wish) return;
      unsentWish = wish;
      aiBtn.disabled = true;
      aiBtn.textContent = t("planner.aiThinking");
      try {
        const [{ complete }, { buildSystemPrompt, planUserPrompt }, { extractJson, coercePlanDays }, { getStaples, getProfile, getNutritionGoal, getAiLanguage }] = await Promise.all([
          import("../../ai/client.js"), import("../../ai/prompts.js"), import("../../ai/parse.js"), import("../../data/settings.js"),
        ]);
        const [staples, profile, goal, language] = await Promise.all([getStaples(), getProfile(), getNutritionGoal(), getAiLanguage()]);
        const lockedDays = PLAN.days.filter((d) => d.locked || isCooked(d)).map((d) => d.day);
        const planned = new Set(PLAN.days.map((d) => d.recipeId));
        const recipes = state.recipes.filter((r) => !isDisliked(r) || planned.has(r.id)); // 👎 schlägt auch die KI nicht vor
        const { text } = await complete({
          system: buildSystemPrompt({ recipes, staples, profile, goal, language, nutritionOf: (r) => estimateNutrition(r, getItemIndex()) }),
          messages: [{ role: "user", content: planUserPrompt({ wish, plan: PLAN, lockedDays }) }],
          action: "planner",
        });
        const parsed = coercePlanDays(extractJson(text), new Set(recipes.map((r) => r.id)));
        if (!parsed) { showNotice(t("planner.aiBad")); return; }
        for (const d of PLAN.days) {
          if (d.locked || isCooked(d) || !parsed.days[d.day]) continue;
          if (isDisliked(getRecipe(parsed.days[d.day]))) continue; // steht schon im Plan, kommt aber auf keinen weiteren Tag
          d.recipeId = parsed.days[d.day];
          delete d.leftoverOf;
        }
        savePlan();
        unsentWish = "";
        paintDays(container);
        if (parsed.note) showNotice("✨ " + parsed.note);
      } catch (e) {
        showNotice(t("planner.aiFailed", { e: aiErrorText(e) }));
      } finally {
        aiBtn.disabled = false;
        aiBtn.textContent = t("planner.aiWish");
      }
    };
  });

  // Zutaten-Stamm nachgeladen oder Rezept geändert: nur die Zahlen neu, die Karten bleiben unter dem Finger stehen.
  return onState(() => paintNutrition(container));
}

const estimate = (id) => estimateNutrition(getRecipe(id), getItemIndex());

/** Kalorien an jedem Tag und die Zeile zur Woche: eine Portion pro Essen, mit Ziel auch der Anteil am Tag. */
function paintNutrition(container) {
  paintBalance();
  const box = container.querySelector("#plan-week");
  if (!box || !PLAN) return;
  container.querySelectorAll(".plan-day").forEach((card) => {
    const span = card.querySelector(".pd-kcal");
    const entry = PLAN.days.find((d) => d.day === card.dataset.day);
    if (!span || !entry) return;
    const est = estimate(entry.recipeId);
    span.textContent = isDinner(est) ? ` · ${formatKcal(est)}` : "";
  });
  const week = weekNutrition(PLAN, estimate);
  box.hidden = !week;
  if (!week) return;
  const kcal = (v) => formatKcal({ perServing: { kcal: v }, approx: week.approx });
  const share = goalShare({ perServing: week.average }, goal);
  const parts = share ? ["kcal", "protein"].filter((k) => share[k] !== null).map((k) => t("detail.nut.share." + k, { n: (week.approx ? "≈ " : "") + share[k] })) : [];
  box.innerHTML = `
    <p class="pw-main"><b>${esc(kcal(week.total.kcal))}</b> ${esc(t("planner.weekKcal", { v: kcal(week.average.kcal) }))}</p>
    ${parts.length ? `<p>${esc(t("planner.weekGoal", { v: parts.join(` ${t("detail.nut.and")} `) }))}</p>` : ""}
    <p>${esc(week.counted < week.planned ? t("planner.weekPartial", { n: week.counted, m: week.planned }) : t("planner.weekNote"))}</p>`;
}

/** Zeile „Weekly balance“, führt zur Karte in der Longevity Kitchen. Sucht im Dokument, weil „Gekocht“ später fertig werden kann. */
async function paintBalance() {
  const meals = await getMeals().catch(() => []);
  const btn = document.querySelector("#plan-balance");
  if (!btn) return;
  const line = PLAN && PLAN.weekOf >= mondayOf(new Date()) ? balanceLine(PLAN, meals, new Date()) : null;
  btn.hidden = !line;
  if (!line) return;
  btn.textContent = `${t("balance.line")} ${line.short} ›`;
  btn.setAttribute("aria-label", `${t("balance.line")} ${line.spoken}`);
  btn.onclick = () => navigate("longevity");
}

function paintDays(container) {
  const el = container.querySelector("#plan-days");
  if (!el) return;
  if (!PLAN) {
    el.innerHTML = `<p class="empty">${t("planner.noPlan")}</p>`;
    return;
  }
  keepFocus(el, () => { el.innerHTML = PLAN.days.map((d, i) => dayCardHTML(d, i)).join(""); });
  paintNutrition(container);

  el.querySelectorAll(".pd-recipe").forEach((b) => {
    b.onclick = () => {
      const entry = PLAN.days.find((d) => d.day === b.closest(".plan-day").dataset.day);
      // „Heute gekocht“ im Rezept ist dasselbe Kochen wie „Gekocht“ am Tag; Reste-Tage und schon gekochte zählen wie im Kochbuch.
      openDetail(b.dataset.open, { cook: (id) => (entry.leftoverOf || isCooked(entry) ? markCooked(id) : cookDay(entry, { now: true })) });
    };
  });
  el.querySelectorAll(".pd-lock").forEach((b) => {
    b.onclick = () => {
      const day = b.closest(".plan-day").dataset.day;
      const entry = PLAN.days.find((d) => d.day === day);
      entry.locked = !entry.locked;
      delete entry.picked; // selbst gesperrt: gilt wie immer auch für die nächste Woche
      savePlan();
      paintDays(container);
    };
  });
  el.querySelectorAll(".pd-reroll").forEach((b) => {
    b.onclick = async () => {
      const day = b.closest(".plan-day").dataset.day;
      await rerollDay(day);
      paintDays(container);
    };
  });
  el.querySelectorAll(".pd-cooked").forEach((b) => {
    b.onclick = () => cookDay(PLAN.days.find((d) => d.day === b.closest(".plan-day").dataset.day))
      .catch((e) => showNotice(t("planner.cookedFailed", { e: e.message })));
  });
  el.querySelectorAll(".pd-pick").forEach((b) => {
    b.onclick = () => {
      const day = b.closest(".plan-day").dataset.day;
      openPicker(day, container);
    };
  });
}

/** Alle „Gekocht“-Knöpfe auf den aktuellen Stand; sucht im Dokument, weil die Ansicht inzwischen neu aufgebaut sein kann. */
function paintCooked() {
  document.querySelectorAll("#plan-days .pd-cooked").forEach((b) => {
    const entry = PLAN && PLAN.days.find((d) => d.day === b.closest(".plan-day").dataset.day);
    if (!entry) return;
    b.disabled = isCooked(entry);
    b.textContent = t(b.disabled ? "planner.cookedDone" : "planner.cooked");
  });
}

/**
 * „Gekocht“ am geplanten Tag: wie „Heute gekocht“ im Rezept, einmal pro Tag. Der Knopf reagiert sofort. Im Plan steht
 * der Tag erst, wenn das Rezept lokal gespeichert ist; das kann hinter einem laufenden Drive-Abgleich warten, und PLAN
 * kann bis dahin ein anderes Objekt sein. Deshalb wird der Tag über seinen Schlüssel gesucht. now: heute gegessen, auch wenn ein anderer Tag geplant war.
 */
async function cookDay(entry, { now = false } = {}) {
  if (isCooked(entry)) return;
  const key = cookKey(entry);
  cooking.add(key);
  paintCooked();
  try {
    await markCooked(entry.recipeId, {
      dates: mealDates(PLAN, entry.day, new Date(), { now }),
      onStored: () => {
        const day = PLAN && PLAN.days.find((d) => cookKey(d) === key);
        if (day) day.cooked = true;
        savePlan(); // auch ohne den Tag: Reste eines inzwischen ersetzten Tags fallen dann wieder weg
      },
    });
  } finally {
    cooking.delete(key);
    paintCooked();
    paintBalance();
  }
}

/**
 * „Fertig“ im Kochmodus: heute gekocht. Steht das Gericht noch offen im Plan dieser Woche, ist es dieses Kochen; bei
 * mehreren Tagen der, der heute am nächsten liegt. Zählt es heute schon, passiert nichts.
 */
export async function finishCooking(id) {
  if (await cookedToday(id)) return;
  try {
    await loadPlan();
    const today = new Date();
    const away = (d) => Math.abs(DAYS.indexOf(d.day) - weekdayIndex(today));
    const [entry] = PLAN && PLAN.weekOf === mondayOf(today)
      ? PLAN.days.filter((d) => d.recipeId === id && !d.leftoverOf && !isCooked(d)).sort((a, b) => away(a) - away(b)) : [];
    const saved = entry ? cookDay(entry, { now: true }) : markCooked(id);
    noteCooked(id, { finished: true });
    await saved;
  } catch (e) {
    showNotice(t("planner.cookedFailed", { e: e.message }));
  }
}

/** Rezept-Picker: durchsuchbare Liste der Hauptgerichte. */
function openPicker(day, container) {
  const pool = state.recipes.filter((r) => MEAL_CATEGORIES.includes(r.category));
  const rowHTML = (r) => {
    const mins = getTotalMinutes(r);
    return `<div class="match-row" data-pick="${esc(r.id)}" role="button" tabindex="0">
      <div class="match-info"><div class="mn">${esc(r.name)}</div>
        <div class="mm">${esc(tCat(r.category))}${mins ? ` · ⏱ ${mins} min` : ""}${r.cuisine ? ` · ${esc(tCuisine(r.cuisine))}` : ""}</div></div>
    </div>`;
  };
  const { el, close } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("planner.pickFor", { d: esc(tDay(day)) })}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <div class="search-wrap"><span aria-hidden="true">🔍</span><input id="pick-search" aria-label="${t("common.search")}" placeholder="${t("common.search")}" /></div>
    <div id="pick-list">${pool.map(rowHTML).join("")}</div>
  `);
  el.querySelector("#pick-list").onkeydown = clickOnKey;
  const wire = () => {
    el.querySelectorAll("[data-pick]").forEach((row) => {
      row.onclick = () => {
        const entry = PLAN.days.find((d) => d.day === day);
        entry.recipeId = row.dataset.pick;
        entry.locked = true; // manuell gewählt = gesperrt
        delete entry.leftoverOf;
        delete entry.cooked;
        delete entry.picked;
        savePlan();
        close();
        paintDays(container);
      };
    });
  };
  wire();
  el.querySelector("#pick-search").oninput = (e) => {
    const q = e.target.value.toLowerCase();
    el.querySelector("#pick-list").innerHTML = pool
      .filter((r) => r.name.toLowerCase().includes(q) || (r.ingredients || []).join(" ").toLowerCase().includes(q))
      .map(rowHTML).join("");
    wire();
  };
}
