// assistant.js — KI-Assistent (#/assistant, Premium/BYOK).
// Drei Werkzeuge: "Was koche ich heute?", Reste-Verwerter, Rezept erfinden —
// plus Freitext, dazu Vorgaben für die nächste Anfrage (ai/promptOptions.js). Sprache der Antworten: KI-Einstellungen; Vorschläge verlinken ins Kochbuch,
// generierte Rezepte gehen über eine Vorschau in die Sammlung (addRecipe).
// Ohne Key: freundlicher Hinweis Richtung Einstellungen — Free-Tier bleibt voll nutzbar.

import { state, addRecipe, getStoredRecipe, updateRecipe, getItemIndex } from "../../store.js";
import { estimateNutrition } from "../../data/nutrition.js";
import * as gate from "../../ai/gate.js";
import { complete } from "../../ai/client.js";
import { aiErrorHtml } from "../../ai/errorText.js";
import { buildSystemPrompt, suggestUserPrompt, leftoverUserPrompt, fromStockUserPrompt, generateUserPrompt, elaborateUserPrompt, changeUserPrompt, withOptions } from "../../ai/prompts.js";
import { OPTION_GROUPS, toggleOption, optionList, optionMisses } from "../../ai/promptOptions.js";
import { extractJson, coerceRecipe, coerceSuggestions, coerceUpdate, coerceChange, coerceDelete, recipeChanges, makeUpdatePatch, applyUpdatePatch } from "../../ai/parse.js";
import { getStaples, getProfile, getInstructions, getNutritionGoal, getAiLanguage } from "../../data/settings.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { openSheet, closeAllSheets } from "../../ui/sheet.js";
import { askConfirm, askText, showNotice } from "../../ui/dialog.js";
import { openDetail, removeRecipe } from "../cookbook/detail.js";
import { navigate } from "../../router.js";
import { t, tCat, tCuisine, tSeason, tDifficulty } from "../../i18n.js";

let history = [];   // [{role, content}] — API-Verlauf (Session, nicht persistiert)
let chatLog = [];   // gerenderte Einträge {who:"user"|"ai", html}
let busy = false;
let options = {};       // Vorgaben für die nächsten Anfragen (Session), siehe promptOptions.js
let optionsOpen = false;
let attachedId = null; // G3.2 (#73): Rezept, das die nächste Nachricht im Wortlaut mitschickt

/** G3.2: „✨ Mit Assistent ändern“ — dieses Rezept anhängen und den Assistenten öffnen. */
export function startChange(id) {
  if (!getStoredRecipe(id)) return;
  attachedId = id;
  closeAllSheets();
  navigate("assistant");
}

// KI nicht nutzbar: ehrlich erklären, warum (kein Key vs. offline), statt nur
// fehlzuschlagen. Offline = vorübergehend → „Erneut versuchen“ statt Einstellungen.
function unavailableView(container, reason) {
  const offline = reason === "offline";
  const icon = offline ? "📡" : "🔐";
  const title = offline ? t("assistant.offlineTitle") : t("assistant.lockedTitle");
  const body = offline ? t("assistant.offlineBody") : t("assistant.lockedBody");
  const btn = offline
    ? `<button class="btn-primary" id="retry">${t("assistant.retry")}</button>`
    : `<button class="btn-primary" id="goSettings">${t("assistant.goSettings")}</button>`;
  container.innerHTML = `
    ${appHeader({ icon: "✨", title: t("assistant.title"), sub: t("assistant.premiumSub"), source: "assistant" })}
    <main class="app-main">
      <div class="card" style="text-align:center;padding:28px 20px">
        <div style="font-size:40px;margin-bottom:10px">${icon}</div>
        <h3 style="color:var(--accent);margin-bottom:8px">${title}</h3>
        <p style="color:var(--muted-strong);line-height:1.6;margin-bottom:16px">${body}</p>
        ${btn}
      </div>
    </main>
    ${buildLine()}`;
  wireHeader(container, "assistant");
  const gs = container.querySelector("#goSettings");
  if (gs) gs.onclick = () => navigate("ai-settings");
  const rt = container.querySelector("#retry");
  if (rt) rt.onclick = () => renderAssistant(container);
}

export function renderAssistant(container) {
  const reason = gate.aiUnavailableReason();
  if (reason) { unavailableView(container, reason); return; }

  container.innerHTML = `
    ${appHeader({
      icon: "✨",
      title: t("assistant.title"),
      sub: esc(gate.getModel()),
      source: "assistant",
      extra: `
      <div class="ai-tools">
        <button class="chip" data-tool="suggest">${t("assistant.toolSuggest")}</button>
        <button class="chip" data-tool="fromStock">${t("assistant.toolFromStock")}</button>
        <button class="chip" data-tool="leftover">${t("assistant.toolLeftover")}</button>
        <button class="chip" data-tool="generate">${t("assistant.toolGenerate")}</button>
      </div>`,
    })}
    <main class="app-main">
      <div id="chat"></div>
      <div id="ai-busy" role="status" style="display:none" class="ai-busy">${t("assistant.thinking")}</div>
    </main>
    <div class="vh" id="ai-news" role="status"></div>
    <div class="ai-inputbar">
      ${attachedHTML()}
      <div class="ai-options" id="ai-options"></div>
      <input id="ai-input" aria-label="${t("a11y.askAi")}" placeholder="${attachedId ? t("assistant.changePlaceholder") : t("assistant.inputPlaceholder")}" />
      <button class="btn-primary" id="ai-send" aria-label="${t("a11y.send")}">➤</button>
    </div>
    <div id="ai-space" style="height:90px"></div>`;

  wireHeader(container, "assistant");
  paintChat(container);
  paintOptions(container);

  const input = container.querySelector("#ai-input");
  const send = () => {
    const v = input.value.trim();
    if (!v || busy) return;
    input.value = "";
    const target = attachedId && getStoredRecipe(attachedId);
    if (target) {
      // Das gespeicherte Rezept geht mit, ohne abgeleitete items.
      attachedId = null;
      renderAssistant(container);
      ask(container, `📎 ${target.name}: ${v}`, changeUserPrompt(target, v));
    } else ask(container, v, v, options);
  };
  container.querySelector("#ai-send").onclick = send;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  // Beim Tippen rutscht die Leiste, sobald das Feld den Fokus verliert — der Tipp ginge daneben. Also Fokus halten.
  container.querySelector(".ai-inputbar").addEventListener("mousedown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
  const detach = container.querySelector("#ai-detach");
  if (detach) detach.onclick = () => { attachedId = null; renderAssistant(container); };
  if (attachedId) input.focus();

  container.querySelectorAll("[data-tool]").forEach((b) => {
    b.onclick = async () => {
      if (busy) return;
      const tool = b.dataset.tool;
      if (tool === "suggest") {
        const wd = new Date().getDay();
        ask(container, t("assistant.toolSuggest"), suggestUserPrompt({ isWeekend: wd === 0 || wd === 6, options }), options);
      } else if (tool === "fromStock") {
        import("../../data/lager.js").then(async ({ getFridge }) => {
          const fridge = await getFridge();
          ask(container, t("assistant.toolFromStock"), fromStockUserPrompt({ fridge }), options);
        });
      } else if (tool === "leftover") {
        const ing = await askFor("leftover");
        if (ing) ask(container, `${t("assistant.toolLeftover")}: ${ing}`, leftoverUserPrompt(ing), options);
      } else if (tool === "generate") {
        const wish = await askFor("generate");
        if (wish) ask(container, `${t("assistant.toolGenerate")}: ${wish}`, generateUserPrompt(wish), options);
      }
    };
  });
}

/** Zutaten bzw. Wunsch für ein Werkzeug; gewählte Vorgaben stehen dabei. */
function askFor(tool) {
  const picked = optionsText(options);
  return askText({
    title: t(`assistant.ask.${tool}.title`), label: t(`assistant.ask.${tool}.label`), placeholder: t(`assistant.ask.${tool}.placeholder`),
    note: picked ? t("assistant.ask.options", { list: picked }) : "", ok: t(`assistant.ask.${tool}.go`),
  });
}

const optionLabel = ([group, value]) => t(`assistant.opt.${group}.${value}`);
const optionsText = (o) => optionList(o).map(optionLabel).join(" · ");

/** Zeile über dem Eingabefeld: Knopf + gewählte Vorgaben, aufgeklappt die Auswahl. Beim Ändern eines Rezepts gelten sie nicht. */
function paintOptions(container, focus = "") {
  const el = container.querySelector("#ai-options");
  if (!el) return;
  el.hidden = !!attachedId;
  if (attachedId) return;
  const scroll = el.querySelector("#ai-opt-panel")?.scrollTop || 0;
  const picked = new Set(optionList(options).map((o) => o.join(".")));
  el.innerHTML = `
    <div class="filter-panel" id="ai-opt-panel" ${optionsOpen ? "" : "hidden"}>
      ${OPTION_GROUPS.map((g) => `
      <div class="filter-group" role="group" aria-label="${esc(t("assistant.optGroup." + g.id))}"><span class="fg-label">${t("assistant.optGroup." + g.id)}</span>
        <div class="fg-chips">${g.values.map((v) => {
          const on = picked.has(`${g.id}.${v}`);
          return `<button class="chip mini${on ? " active" : ""}" data-opt="${g.id}.${v}" aria-pressed="${on}">${optionLabel([g.id, v])}</button>`;
        }).join("")}</div>
      </div>`).join("")}
    </div>
    <div class="ai-opt-row">
      <button class="chip mini more-toggle" id="ai-opt-toggle" aria-expanded="${optionsOpen}" aria-controls="ai-opt-panel">${t("assistant.options")}</button>
      <span class="ai-opt-sum" id="ai-opt-sum">${picked.size ? esc(optionsText(options)) : t("assistant.optionsNone")}</span>
      ${picked.size ? `<button class="icon-btn" id="ai-opt-clear" aria-label="${t("assistant.optionsClear")}">✕</button>` : ""}
    </div>`;
  el.querySelector("#ai-opt-panel").scrollTop = scroll;
  el.querySelector("#ai-opt-toggle").onclick = () => { optionsOpen = !optionsOpen; paintOptions(container, "#ai-opt-toggle"); };
  const clear = el.querySelector("#ai-opt-clear");
  if (clear) clear.onclick = () => { options = {}; paintOptions(container, "#ai-opt-toggle"); };
  el.querySelectorAll("[data-opt]").forEach((b) => {
    b.onclick = () => {
      const [group, value] = b.dataset.opt.split(".");
      options = toggleOption(options, group, value);
      paintOptions(container, `[data-opt="${b.dataset.opt}"]`);
    };
  });
  // Platz unter dem Chat = Höhe der Leiste: auch bei offener Auswahl lässt sich die letzte Antwort hochschieben.
  container.querySelector("#ai-space").style.height = container.querySelector(".ai-inputbar").offsetHeight + "px";
  if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
}

/** Hinweis an der Karte, wenn ein Vorschlag eine nachrechenbare Vorgabe verfehlt. */
function missesHTML(used, recipe, isNew) {
  const misses = optionMisses(used, recipe, { isNew });
  if (!misses.length) return "";
  const list = misses.map((m) => t("assistant.optMiss." + m.option, { v: m.option === "difficulty" ? tDifficulty(m.value) : m.value }));
  return `<div class="ai-miss">${esc(t("assistant.optMissIntro", { list: list.join(", ") }))}</div>`;
}

function attachedHTML() {
  const target = attachedId && getStoredRecipe(attachedId);
  if (!target) { attachedId = null; return ""; }
  return `<div class="ai-attach" id="ai-attach">📎 <span>${esc(t("assistant.attached", { name: target.name }))}</span>
    <button class="icon-btn" id="ai-detach" aria-label="${t("common.remove")}">✕</button></div>`;
}

function paintChat(container) {
  const el = container.querySelector("#chat");
  if (!el) return;
  el.innerHTML = chatLog.length ? chatLog.map((m, i) => `<div class="ai-msg ${m.who}" data-i="${i}">${m.html}</div>`).join("")
    : `<p class="empty" style="margin-top:30px">${t("assistant.empty")}</p>`;
  wireChat(container);
  el.querySelectorAll(".ai-msg").forEach((d) => {
    if (chatLog[Number(d.dataset.i)]?.applied) d.querySelectorAll("[data-apply-update]").forEach((b) => { b.disabled = true; b.textContent = t("assistant.changeApplied"); });
    if (chatLog[Number(d.dataset.i)]?.deleted) d.querySelectorAll("[data-delete-recipe]").forEach((b) => { b.disabled = true; b.textContent = t("assistant.deleted"); });
  });
  el.scrollTop = el.scrollHeight;
  window.scrollTo(0, document.body.scrollHeight);
}

/** `used`: Vorgaben, die für diese Anfrage gelten (beim Ändern eines Rezepts keine). */
async function ask(container, displayText, apiPrompt, used = {}) {
  if (busy) return;
  busy = true;
  const usedText = optionsText(used);
  let news = t("a11y.answerReady");
  chatLog.push({ who: "user", html: esc(displayText) + (usedText ? `<div class="ai-opt-used">${esc(usedText)}</div>` : "") });
  optionsOpen = false;
  paintOptions(container);
  paintChat(container);
  container.querySelector("#ai-busy").style.display = "";
  container.querySelector("#ai-news").textContent = "";

  try {
    const [staples, profile, goal, template, language, { getFridge }] = await Promise.all([getStaples(), getProfile(), getNutritionGoal(), getInstructions(), getAiLanguage(), import("../../data/lager.js")]);
    const fridge = await getFridge();
    // Q4.2: eigene Anweisungen aus den Einstellungen (Default = unverändert); der Planner nutzt sie nicht.
    const system = buildSystemPrompt({ recipes: state.recipes, staples, fridge, profile, goal, template, language, nutritionOf: (r) => estimateNutrition(r, getItemIndex()) });
    // Erst mit der Antwort in den Verlauf: sonst gälten die Vorgaben einer gescheiterten Anfrage in der nächsten weiter.
    const messages = [...history, { role: "user", content: withOptions(apiPrompt, used) }].slice(-11); // begrenzt; beginnt immer mit "user"
    // Q2: System-Prompt (Profil + Vorrat + Kochbuch) bleibt im Gespräch gleich → aus dem Cache.
    const { text } = await complete({ system, messages, cacheSystem: true, action: "assistant" });
    history = [...messages, { role: "assistant", content: text }];
    chatLog.push({ who: "ai", html: renderAnswer(text, used), used });
  } catch (e) {
    news = t("a11y.answerFailed");
    chatLog.push({ who: "ai", html: `<span style="color:var(--danger)">${aiErrorHtml(e)}</span>` });
  }
  busy = false;
  const b = container.querySelector("#ai-busy");
  if (b) b.style.display = "none";
  const box = container.querySelector("#ai-news");
  if (box) box.textContent = news;
  paintChat(container);
}

/** Antwort-JSON → hübsches HTML (Vorschlags-Karten / Rezept-Vorschau / Text). */
function renderAnswer(text, used = {}) {
  const json = extractJson(text);
  const knownIds = new Set(state.recipes.map((r) => r.id));

  if (json && json.type === "suggestions") {
    const s = coerceSuggestions(json, knownIds);
    if (s) {
      return `${s.intro ? `<p>${esc(s.intro)}</p>` : ""}
        <div class="ai-suggestions">
        ${s.items.map((it) => `
          <div class="ai-sug">
            <div class="sug-name">${esc(it.name)}${it.id ? "" : ` <span class="badge totry">${t("assistant.newIdea")}</span>`}</div>
            <div class="sug-reason">${esc(it.reason)}</div>
            ${it.id ? missesHTML(used, state.recipes.find((r) => r.id === it.id)) : ""}
            ${it.id
              ? `<button class="btn-sec" data-open-recipe="${esc(it.id)}">${t("assistant.openInCookbook")}</button>`
              : `<button class="btn-sec" data-elaborate="${esc(it.name)}">${t("assistant.elaborate")}</button>`}
          </div>`).join("")}
        </div>`;
    }
  }

  if (json && json.type === "recipe") {
    const { recipe, errors } = coerceRecipe(json.recipe);
    if (recipe) {
      const payload = esc(JSON.stringify(recipe));
      return `${json.intro ? `<p>${esc(json.intro)}</p>` : ""}
        <div class="ai-recipe">
          <div class="cat-label">${esc(tCat(recipe.category))}</div>
          <div class="sug-name" style="font-size:19px">${esc(recipe.name)}</div>
          <div class="rmeta">${recipe.time ? `⏱ ${esc(recipe.time)}` : ""} · 🍽 ${esc(recipe.servings)}${recipe.cuisine ? ` · ${esc(tCuisine(recipe.cuisine))}` : ""}</div>
          <p class="sug-reason" style="margin-top:6px">${t("assistant.recipeCounts", { i: recipe.ingredients.length, s: recipe.steps.length })}${recipe.tips ? ` · ${t("assistant.withTips")}` : ""}</p>
          ${missesHTML(used, recipe, true)}
          <button class="btn-primary" data-save-recipe="${payload}">${t("assistant.saveToCookbook")}</button>
          <button class="btn-sec" data-preview-recipe="${payload}">${t("assistant.lookFirst")}</button>
        </div>`;
    }
    return `<p>${t("assistant.schemaFail", { errors: esc(errors.join("; ")) })}</p>`;
  }

  if (json && json.type === "update") return renderUpdate(json);

  if (json && json.type === "delete") return renderDelete(json);

  if (json && json.type === "change") {
    const c = coerceChange(json, knownIds);
    const target = c && getStoredRecipe(c.id);
    if (target) {
      return `${c.intro ? `<p>${esc(c.intro)}</p>` : ""}
        <button class="btn-primary" data-change-recipe="${esc(c.id)}">${esc(t("assistant.changeThis", { name: target.name }))}</button>`;
    }
    return `<p>${esc(toStr(json.intro) || text)}</p>`; // unbekannte id: nur Klartext, kein Raten
  }

  if (json && json.type === "text") return `<p>${esc(json.text)}</p>`;
  return `<p>${esc(text)}</p>`; // Fallback: Rohtext
}

const toStr = (v) => (v === null || v === undefined) ? "" : String(v);

/** Feldname für die Bestätigungskarte (Anzeigetext). */
function fieldLabel(f) {
  const map = {
    name: "form.name", category: "form.category", time: "form.time", servings: "form.servings",
    effort: "form.effort", difficulty: "form.difficulty", cuisine: "form.cuisine", season: "form.season",
    ingredients: "detail.ingredients", steps: "detail.steps", tips: "detail.tips",
  };
  return t(map[f] || "assistant.field." + f);
}
const VALUE_LABEL = {
  category: tCat, cuisine: tCuisine, season: tSeason, difficulty: tDifficulty,
  effort: (v) => t(v === "alltag" ? "form.effortAlltag" : "form.effortBesonders"),
};
function fieldValue(field, v) {
  if (v === undefined || v === null || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "boolean") return v ? "✓" : "✗";
  return VALUE_LABEL[field] ? VALUE_LABEL[field](String(v)) : String(v);
}

/** G3.2: Update-Antwort → Bestätigungskarte (nur was sich ändert). Nichts wird hier gespeichert. */
function renderUpdate(json) {
  const before = getStoredRecipe(toStr(json.id));
  const { recipe, errors } = coerceUpdate(json, before);
  if (!recipe) return `<p>${t("assistant.schemaFail", { errors: esc(errors.join("; ")) })}</p>`;
  const changes = recipeChanges(before, recipe);
  if (!changes.length) return `<p>${t("assistant.updateNoChange")}</p>`;
  const rows = changes.map((c) => {
    if (c.added) {
      return `<li class="upd-field" data-field="${c.field}"><b>${fieldLabel(c.field)}</b>
        ${c.removed.map((l) => `<div class="upd-rm">− ${esc(l)}</div>`).join("")}
        ${c.added.map((l) => `<div class="upd-add">+ ${esc(l)}</div>`).join("")}
        ${!c.added.length && !c.removed.length ? `<div class="upd-order">${t("assistant.updateOrder")}</div>` : ""}</li>`;
    }
    return `<li class="upd-field" data-field="${c.field}"><b>${fieldLabel(c.field)}</b>
      <div><span class="upd-old">${esc(fieldValue(c.field, c.before))}</span> → <span class="upd-new">${esc(fieldValue(c.field, c.after))}</span></div></li>`;
  }).join("");
  const payload = esc(JSON.stringify(makeUpdatePatch(before, recipe)));
  return `${json.intro ? `<p>${esc(json.intro)}</p>` : ""}
    <div class="ai-recipe ai-update">
      <div class="sug-name" style="font-size:19px">${esc(before.name)}</div>
      <ul class="upd-changes">${rows}</ul>
      <button class="btn-primary" data-apply-update="${payload}">${t("assistant.applyChange")}</button>
      <button class="btn-sec" data-preview-update="${payload}">${t("assistant.lookFirst")}</button>
    </div>`;
}

/** G3.3 (#74): Löschen-Antwort → Karte mit Knopf, nur für selbst angelegte Rezepte; sonst Hinweis ohne Knopf. */
function renderDelete(json) {
  const stored = typeof json.id === "string" ? getStoredRecipe(json.id.trim()) : null;
  const d = coerceDelete(json, stored ? [stored] : []);
  if (!d.recipe) return `<p>${esc(t("assistant.deleteRefused." + d.reason))}</p>`;
  return `${d.intro ? `<p>${esc(d.intro)}</p>` : ""}
    <div class="ai-recipe ai-delete">
      <div class="sug-name" style="font-size:19px">${esc(d.recipe.name)}</div>
      <button class="btn-sec btn-del" data-delete-recipe="${esc(d.recipe.id)}">🗑 ${t("assistant.deleteRecipe")}</button>
    </div>`;
}

/** „Rezept löschen“: Guard erneut gegen das aktuell gespeicherte Rezept, dann dieselbe Bestätigung wie in der Detailansicht. */
export async function deleteFromCard(id) {
  const stored = getStoredRecipe(id);
  const d = coerceDelete({ id }, stored ? [stored] : []);
  if (!d.recipe) throw new Error(t("assistant.deleteRefused." + d.reason));
  if (!(await askConfirm(t("detail.confirmDelete"), { ok: t("common.delete"), danger: true }))) return false;
  const now = getStoredRecipe(id); // während der Frage kann ein Abgleich gelaufen sein
  const again = coerceDelete({ id }, now ? [now] : []);
  if (!again.recipe) throw new Error(t("assistant.deleteRefused." + again.reason));
  await removeRecipe(again.recipe);
  return true;
}

/** „Änderung übernehmen“: nur die Felder der Karte, auf das aktuell gespeicherte Rezept; Rest bleibt. */
async function applyUpdate(patch) {
  let result;
  await updateRecipe(patch.id, (x) => { result = applyUpdatePatch(x, patch); });
  if (!result.applied) throw new Error(t("assistant.changeStale"));
  return getStoredRecipe(patch.id);
}

/** Karte als übernommen merken, damit sie nach einem Neuzeichnen deaktiviert bleibt. */
function markApplied(btn) {
  const m = chatLog[Number(btn.closest(".ai-msg")?.dataset.i)];
  if (m) m.applied = true;
  btn.textContent = t("assistant.changeApplied");
  btn.disabled = true;
}

function wireChat(container) {
  container.querySelectorAll("[data-change-recipe]").forEach((b) => {
    b.onclick = () => startChange(b.dataset.changeRecipe);
  });
  container.querySelectorAll("[data-delete-recipe]").forEach((b) => {
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        if (await deleteFromCard(b.dataset.deleteRecipe)) {
          const m = chatLog[Number(b.closest(".ai-msg")?.dataset.i)];
          if (m) m.deleted = true;
          b.textContent = t("assistant.deleted");
          if (!b.isConnected) paintChat(container); // inzwischen neu gezeichnet: die Karte dort sperren
        } else b.disabled = false;
      } catch (e) {
        b.disabled = false;
        showNotice(e.message);
      }
    };
  });
  container.querySelectorAll("[data-apply-update]").forEach((b) => {
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        await applyUpdate(JSON.parse(b.dataset.applyUpdate));
        markApplied(b);
      } catch (e) {
        b.disabled = false;
        showNotice(t("form.saveFailed", { e: e.message }));
      }
    };
  });
  container.querySelectorAll("[data-preview-update]").forEach((b) => {
    b.onclick = () => {
      const patch = JSON.parse(b.dataset.previewUpdate);
      const applyBtn = b.parentElement.querySelector("[data-apply-update]");
      const current = getStoredRecipe(patch.id);
      if (!current) return;
      const merged = { ...current };
      if (!applyUpdatePatch(merged, patch).applied) { showNotice(t("assistant.changeStale")); return; }
      previewRecipe(merged, applyBtn, { label: t("assistant.applyChange"), done: t("assistant.changeApplied"), save: async () => { const r = await applyUpdate(patch); markApplied(applyBtn); return r; } });
    };
  });
  container.querySelectorAll("[data-open-recipe]").forEach((b) => {
    b.onclick = () => openDetail(b.dataset.openRecipe);
  });
  container.querySelectorAll("[data-elaborate]").forEach((b) => {
    // Die Vorgaben der Vorschläge gelten weiter; was seitdem gewählt wurde, gewinnt.
    b.onclick = () => ask(container, `${t("assistant.elaborate")}: ${b.dataset.elaborate}`, elaborateUserPrompt(b.dataset.elaborate),
      { ...chatLog[Number(b.closest(".ai-msg")?.dataset.i)]?.used, ...options });
  });
  container.querySelectorAll("[data-save-recipe]").forEach((b) => {
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      try {
        const recipe = JSON.parse(b.dataset.saveRecipe);
        const saved = await addRecipe(recipe);
        b.textContent = t("common.saved");
        setTimeout(() => openDetail(saved.id), 400);
      } catch (e) {
        b.disabled = false;
        showNotice(t("form.saveFailed", { e: e.message }));
      }
    };
  });
  container.querySelectorAll("[data-preview-recipe]").forEach((b) => {
    b.onclick = () => previewRecipe(JSON.parse(b.dataset.previewRecipe), b);
  });
}

/** Vorschau-Sheet (Review vor dem Speichern). Ohne opts: neues Rezept anlegen; G3.2: mit opts eine Änderung übernehmen. */
function previewRecipe(recipe, sourceBtn, opts = {}) {
  const label = opts.label || t("assistant.saveToCookbook");
  const save = opts.save || ((r) => addRecipe(r));
  const { el, close } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("assistant.previewTitle", { cat: esc(tCat(recipe.category)) })}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <div class="detail-name">${esc(recipe.name)}</div>
    <div class="rmeta">${recipe.time ? `⏱ ${esc(recipe.time)}` : ""} · 🍽 ${esc(recipe.servings)}${recipe.cuisine ? ` · ${esc(tCuisine(recipe.cuisine))}` : ""}</div>
    <h3>${t("detail.ingredients")}</h3><ul>${recipe.ingredients.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
    <h3>${t("detail.steps")}</h3><ol>${recipe.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    ${recipe.tips ? `<h3>${t("detail.tips")}</h3><p class="tips-box">${esc(recipe.tips)}</p>` : ""}
    <button class="save-btn" id="pv-save">${label}</button>
  `);
  el.querySelector("#pv-save").onclick = async (e) => {
    const btn = e.currentTarget; // nach dem await ist e.currentTarget null
    btn.disabled = true;
    try {
      const saved = await save(recipe);
      close();
      if (sourceBtn) { sourceBtn.textContent = opts.done || t("common.saved"); sourceBtn.disabled = true; }
      openDetail(saved.id);
    } catch (err) {
      btn.disabled = false;
      showNotice(t("form.saveFailed", { e: err.message }));
    }
  };
}
