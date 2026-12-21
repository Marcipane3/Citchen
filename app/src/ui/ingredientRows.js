// ingredientRows.js — R4.3: Zutaten-Editor mit Zeilen Menge · Einheit · Name (Type-ahead über den Stamm)
// und Freitext-Umschalter je Zeile. Gespeichert wird weiter nur Text (kanonisch deutsch) über composeLine.
import { composeLine, splitLineParts } from "../data/ingredientLine.js";
import { UNITS, UNIT_IDS } from "../data/units.js";
import { searchIngredients } from "../data/ingredientMatch.js";
import { getItemIndex } from "../store.js";
import { getLang, t } from "../i18n.js";
import { esc } from "./helpers.js";

const MAX_SUGGESTIONS = 6;
const recsCache = new WeakMap(); // Index → Liste der Datensätze (searchIngredients cached je Objekt)

/** Anzeigename einer Zutat in einer Sprache (Fallback deutsch). */
export function ingName(rec, lang) {
  return (rec && rec.names && (rec.names[lang] || rec.names.de)) || "";
}

/** Zeile (deutscher Text) → Zeilen-Zustand. Zeilen, die nicht verlustfrei zerlegbar sind, bleiben Freitext. */
export function rowFromLine(line) {
  const p = splitLineParts(line);
  if (typeof p.free === "string") return { free: true, text: p.free };
  const amount = p.amount === null || p.amount === undefined ? "" : String(p.amount).replace(".", ",");
  const keep = { amountMax: p.amountMax, group: p.group, optional: p.optional, buy: p.buy };
  return { free: false, amount, unit: p.unit || "", name: p.name, keep, pick: null };
}

/**
 * Zeilen-Zustand → deutsche Zeile. Eine aus dem Stamm gewählte Zutat (`pick`, solange der Name
 * unverändert der Anzeigename ist) wird mit ihrem deutschen Stamm-Namen gespeichert (Regel 2).
 */
export function lineFromRow(row, lang, byId) {
  if (row.free) return String(row.text || "").trim();
  let name = String(row.name || "").trim();
  const rec = row.pick && byId ? byId.get(row.pick) : null;
  if (rec && name === ingName(rec, lang)) name = ingName(rec, "de");
  return composeLine({ ...(row.keep || {}), amount: row.amount, unit: row.unit, name });
}

/** Zeilen-Zustand → { line, ing }: `ing` nur, solange der Name unverändert der gewählte Anzeigename ist (#164). */
export function pairFromRow(row, lang, byId) {
  const line = lineFromRow(row, lang, byId);
  const rec = !row.free && row.pick && byId ? byId.get(row.pick) : null;
  return { line, ing: rec && String(row.name || "").trim() === ingName(rec, lang) ? rec.id : null };
}

/** Bis zu 6 Vorschläge aus dem Stamm (leer, solange er nicht geladen ist). */
export function suggest(index, query, lang) {
  if (!index || !index.byId) return [];
  let recs = recsCache.get(index);
  if (!recs) recsCache.set(index, (recs = [...index.byId.values()]));
  return searchIngredients(recs, query, lang, MAX_SUGGESTIONS);
}

/**
 * Baut den Editor in `mount`; liefert eine Funktion, die { line, ing }-Paare (ohne leere Zeilen) zurückgibt:
 * `line` ist die deutsche Zeile, `ing` die gewählte Stamm-ID (#164) oder null (Freitext, keine Auswahl,
 * Name nach der Auswahl geändert).
 * `index` optional (Tests); sonst der geladene Stamm-Index zum Zeitpunkt der Eingabe.
 */
export function makeIngredientEditor(mount, initial, { getIndex = getItemIndex } = {}) {
  const wrap = document.createElement("div");
  const rows = []; // { el, state, read() }
  const lang = () => getLang();

  function addRow(line) {
    const st = line ? rowFromLine(line) : { free: false, amount: "", unit: "", name: "", keep: {}, pick: null };
    const el = document.createElement("div");
    el.className = "frow ing-row";
    el.innerHTML = `
      <div class="ing-parts">
        <input class="f ing-amount" inputmode="decimal" placeholder="${esc(t("form.ingAmount"))}" aria-label="${esc(t("form.ingAmount"))}">
        <select class="f ing-unit" aria-label="${esc(t("form.ingUnit"))}"><option value="">${esc(t("form.ingNoUnit"))}</option>${UNIT_IDS.map((u) => `<option value="${esc(u)}">${esc(UNITS[u].names[lang()] || UNITS[u].names.de)}</option>`).join("")}</select>
        <span class="ing-namebox"><input class="f ing-name" autocomplete="off" placeholder="${esc(t("form.ingName"))}" aria-label="${esc(t("form.ingName"))}" role="combobox" aria-expanded="false"><ul class="ing-sugg" role="listbox" hidden></ul></span>
      </div>
      <input class="f ing-free" placeholder="${esc(t("form.ingPlaceholder"))}" aria-label="${esc(t("form.ingredients"))}">
      <button class="ing-toggle" type="button"></button>
      <button class="rm" type="button" aria-label="${esc(t("common.remove"))}">✕</button>`;
    const q = (s) => el.querySelector(s);
    const amount = q(".ing-amount"), unit = q(".ing-unit"), name = q(".ing-name"), free = q(".ing-free");
    const list = q(".ing-sugg"), toggle = q(".ing-toggle");
    let hits = [], active = -1;

    const paint = () => {
      q(".ing-parts").hidden = st.free;
      free.hidden = !st.free;
      toggle.textContent = st.free ? t("form.ingStructured") : t("form.ingFree");
    };
    const closeList = () => { list.hidden = true; name.setAttribute("aria-expanded", "false"); hits = []; active = -1; };
    const pick = (rec) => { st.pick = rec.id; name.value = ingName(rec, lang()); st.name = name.value; closeList(); };
    const renderList = () => {
      list.innerHTML = hits.map((r, i) => `<li role="option" data-i="${i}" class="${i === active ? "on" : ""}">${esc(ingName(r, lang()))}</li>`).join("");
      list.hidden = !hits.length;
      name.setAttribute("aria-expanded", String(!!hits.length));
    };

    amount.value = st.free ? "" : st.amount;
    unit.value = st.free ? "" : st.unit;
    name.value = st.free ? "" : st.name;
    free.value = st.free ? st.text : "";

    amount.addEventListener("input", () => { st.amount = amount.value; });
    unit.addEventListener("change", () => { st.unit = unit.value; });
    free.addEventListener("input", () => { st.text = free.value; });
    name.addEventListener("input", () => {
      st.name = name.value; st.pick = null;
      hits = suggest(getIndex(), name.value.trim(), lang()); active = -1; renderList();
    });
    name.addEventListener("keydown", (e) => {
      if (list.hidden || !hits.length) {
        if (e.key === "Enter") { e.preventDefault(); addRow("").querySelector(".ing-name").focus(); }
        return;
      }
      if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % hits.length; renderList(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + hits.length) % hits.length; renderList(); }
      else if (e.key === "Enter") { e.preventDefault(); pick(hits[active >= 0 ? active : 0]); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeList(); }
    });
    name.addEventListener("blur", () => setTimeout(closeList, 150));
    list.addEventListener("pointerdown", (e) => { // vor dem blur, damit der Tipp nicht verloren geht
      const li = e.target.closest("li");
      if (li) { e.preventDefault(); pick(hits[Number(li.dataset.i)]); }
    });
    free.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addRow("").querySelector(".ing-name").focus(); } });
    toggle.onclick = () => {
      if (st.free) { // Freitext → Teile: nur wenn verlustfrei zerlegbar, sonst bleibt der Text
        const next = (st.text || "").trim() ? rowFromLine(st.text) : { free: false, amount: "", unit: "", name: "", keep: {}, pick: null };
        if (next.free) return;
        Object.assign(st, next); amount.value = st.amount; unit.value = st.unit; name.value = st.name;
      } else {
        st.text = lineFromRow(st, lang(), (getIndex() || {}).byId); st.free = true; free.value = st.text;
      }
      paint();
    };
    el.querySelector(".rm").onclick = () => { el.remove(); rows.splice(rows.findIndex((r) => r.el === el), 1); };

    paint();
    wrap.appendChild(el);
    rows.push({ el, st });
    return el;
  }

  (initial && initial.length ? initial : [""]).forEach((v) => addRow(v));
  const add = document.createElement("button");
  add.className = "addrow";
  add.type = "button";
  add.textContent = t("form.addRow");
  add.onclick = () => addRow("").querySelector(".ing-name").focus();
  mount.appendChild(wrap);
  mount.appendChild(add);
  return () => rows.map((r) => pairFromRow(r.st, lang(), (getIndex() || {}).byId)).filter((p) => p.line);
}
