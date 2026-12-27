// balance.js — „Your week“ in der Longevity Kitchen (#321): wie oft gab es diese Woche Hülsenfrüchte, Fisch … ?
// Gekochtes ist gefüllt, Geplantes blass. Kein Urteil und kein Rot; Tage ohne Eintrag sind unbekannt, nicht schlecht.
import { getItemIndex, getRecipe, onState } from "../../store.js";
import * as db from "../../data/db.js";
import { FOOD_GROUPS, foodGroup } from "../../data/foodGroup.js";
import { TARGET_MAX, dayString, weekBalance, weekDay } from "../../data/mealLog.js";
import { getMeals, getTargets, logMeals, removeMeal, resetTargets, setTargets } from "../../data/mealStore.js";
import { mondayOf, snapToMonday } from "../planner/logic.js";
import { esc, keepFocus } from "../../ui/helpers.js";
import { openSheet } from "../../ui/sheet.js";
import { showNotice } from "../../ui/dialog.js";
import { t, tDay } from "../../i18n.js";

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
export const groupOfRecipe = (id) => foodGroup(getRecipe(id), getItemIndex());
const groupLabel = (g) => t("ideas.group." + g);
const rangeText = ([min, max]) => (min === max ? String(min) : min ? t("balance.range", { min, max }) : t("balance.upTo", { max }));
const failed = (e) => showNotice(t("balance.failed", { e: e.message }));

/** Punkte: gegessen gefüllt, geplant blass, der Rest bis zum Ziel leer. */
function rowHtml(group, { eaten, planned }, target) {
  const dots = ["eaten", "planned", "open"].map((kind, i) =>
    `<i class="${kind}"></i>`.repeat([eaten, planned, Math.max(0, target[1] - eaten - planned)][i])).join("");
  const spoken = t("balance.spoken", { group: groupLabel(group), eaten, planned, goal: rangeText(target) });
  return `<li data-group="${group}" aria-label="${esc(spoken)}">
    <span class="bal-name" aria-hidden="true">${esc(groupLabel(group))}</span>
    <span class="bal-dots" aria-hidden="true">${dots}</span>
    <span class="bal-goal" aria-hidden="true">${esc(rangeText(target))}</span>
  </li>`;
}

function mealHtml(m, weekOf) {
  const day = tDay(WEEKDAYS.find((_, i) => weekDay(weekOf, i) === m.date));
  const recipe = m.recipeId && getRecipe(m.recipeId);
  const label = m.group ? groupLabel(m.group) : t("balance.noGroup");
  const what = recipe ? `${recipe.name} · ${label}` : label;
  return `<li><span><b>${esc(day)}</b> ${esc(what)}${m.leftover ? ` · ${t(m.planned ? "balance.leftoverPlanned" : "balance.leftover")}` : ""}</span>
    <button class="icon-btn" data-remove="${esc(m.id)}" aria-label="${esc(t("balance.remove", { what: `${day}, ${what}` }))}">✕</button></li>`;
}

/** Karte in `box` zeichnen; gibt die Abmeldung vom Store zurück. */
export function mountBalance(box) {
  let listOpen = false, run = 0;
  const paint = async () => {
    const mine = ++run;
    const today = new Date(), weekOf = mondayOf(today);
    const [log, targets, saved] = await Promise.all([getMeals(), getTargets(), db.get("plans", "current")]);
    if (mine !== run || !box.isConnected) return; // inzwischen neu gezeichnet oder Seite verlassen
    const plan = saved && saved.weekOf ? { ...saved, weekOf: snapToMonday(saved.weekOf) } : null;
    const week = weekBalance({ weekOf, today, log, plan, groupOf: groupOfRecipe });
    keepFocus(box, () => {
      box.innerHTML = `
        <h2>${t("balance.title")}</h2>
        <p class="set-note">${t("balance.known", { n: week.known, m: week.soFar })}</p>
        <ul class="bal-rows">${FOOD_GROUPS.map((g) => rowHtml(g, week.groups[g], targets[g])).join("")}</ul>
        <p class="bal-key" aria-hidden="true"><i class="eaten"></i> ${t("balance.keyEaten")} <i class="planned"></i> ${t("balance.keyPlanned")} <i class="open"></i> ${t("balance.keyOpen")}</p>
        <div class="btn-row">
          <button class="btn-sec" id="balAdd" data-key="add">${t("balance.add")}</button>
          <button class="btn-sec" id="balTargets" data-key="targets">${t("balance.targets")}</button>
        </div>
        ${week.meals.length ? `<details class="bal-meals" ${listOpen ? "open" : ""}><summary>${t("balance.meals", { n: week.meals.length })}</summary>
          <ul>${week.meals.map((m) => mealHtml(m, weekOf)).join("")}</ul></details>` : ""}
        <p class="set-note">${t("balance.note")}</p>`;
    }, "#balAdd, summary");
    box.querySelector("#balAdd").onclick = () => openAdd(paint);
    box.querySelector("#balTargets").onclick = () => openTargets(targets, paint);
    const list = box.querySelector(".bal-meals");
    if (!list) return;
    list.ontoggle = () => { listOpen = list.open; };
    list.onclick = (e) => {
      const b = e.target.closest("[data-remove]");
      if (b) removeMeal(b.dataset.remove).then(paint).catch(failed);
    };
  };
  const refresh = () => paint().catch((e) => console.warn("Wochenbalance nicht lesbar:", e));
  refresh();
  return onState(refresh); // Rezepte oder Zutaten-Stamm nachgeladen
}

/** „Ich habe etwas anderes gegessen“: ein Tipp auf die Gruppe genügt, heute ist vorausgewählt. */
function openAdd(done) {
  const today = new Date(), weekOf = mondayOf(today), now = dayString(today);
  const days = WEEKDAYS.map((day, i) => ({ day, date: weekDay(weekOf, i) })).filter((d) => d.date <= now);
  const { el, close } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("balance.addTitle")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <div class="bal-days" role="group" aria-label="${t("balance.when")}">${days.map((d) => `<button class="chip" data-date="${d.date}">${esc(d.date === now ? t("balance.today") : tDay(d.day))}</button>`).join("")}</div>
    <p class="set-note">${t("balance.addNote")}</p>
    <div class="bal-pick">${FOOD_GROUPS.map((g) => `<button class="btn-sec" data-group="${g}">${esc(groupLabel(g))}</button>`).join("")}</div>`);
  let date = now, saving = false;
  const choose = () => el.querySelectorAll("[data-date]").forEach((b) => {
    b.classList.toggle("active", b.dataset.date === date);
    b.setAttribute("aria-pressed", String(b.dataset.date === date));
  });
  choose();
  el.onclick = (e) => {
    const b = e.target.closest("[data-date], [data-group]");
    if (!b) return;
    if (b.dataset.date) { date = b.dataset.date; choose(); return; }
    if (saving) return; // Doppeltipp
    saving = true;
    logMeals([{ id: `${date}|${crypto.randomUUID()}`, date, group: b.dataset.group, recipeId: null }])
      .then(() => { close(); return done(); })
      .catch((err) => { saving = false; failed(err); });
  };
}

function openTargets(targets, done) {
  const select = (g, i) => `<select data-group="${g}" aria-label="${esc(t(i ? "balance.most" : "balance.least", { group: groupLabel(g) }))}">${
    Array.from({ length: TARGET_MAX + 1 }, (_, n) => `<option ${n === targets[g][i] ? "selected" : ""}>${n}</option>`).join("")}</select>`;
  const { el, close } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("balance.targetsTitle")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <p class="set-note">${t("balance.targetsNote")}</p>
    <div class="bal-targets">${FOOD_GROUPS.map((g) => `<div><span>${esc(groupLabel(g))}</span>${select(g, 0)}<span aria-hidden="true">–</span>${select(g, 1)}</div>`).join("")}</div>
    <div class="btn-row"><button class="btn-primary" id="balSave">${t("common.save")}</button><button class="btn-sec" id="balReset">${t("balance.reset")}</button></div>`);
  const finish = (job) => job.then(() => { close(); return done(); }).catch(failed);
  el.querySelector("#balSave").onclick = () => finish(setTargets(Object.fromEntries(FOOD_GROUPS.map((g) =>
    [g, [...el.querySelectorAll(`select[data-group="${g}"]`)].map((s) => Number(s.value))]))));
  el.querySelector("#balReset").onclick = () => finish(resetTargets());
}

/** Kurzzeile für den Wochenplan aus Gekochtem und Geplantem dieser Planwoche: { short: „🫘 2 · 🐟 1“, spoken } oder null. */
export function balanceLine(plan, log, today) {
  const { groups } = weekBalance({ weekOf: plan.weekOf, today, log, plan, groupOf: groupOfRecipe });
  const counts = FOOD_GROUPS.map((g) => [groupLabel(g).split(" "), groups[g].eaten + groups[g].planned]).filter(([, n]) => n);
  if (!counts.length) return null;
  return {
    short: counts.map(([[icon], n]) => `${icon} ${n}`).join(" · "),
    spoken: counts.map(([[, ...name], n]) => `${name.join(" ")} ${n}`).join(", "),
  };
}
