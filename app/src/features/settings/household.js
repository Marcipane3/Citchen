// household.js — Einstellungen → „Who eats with you“ (#322). Regeln und Speicher in data/household.js.
import { APPETITES, MAX_PEOPLE, getHousehold, portionsOf, portionsText, setHousehold } from "../../data/household.js";
import { showNotice } from "../../ui/dialog.js";
import { esc, keepFocus } from "../../ui/helpers.js";
import { t, tn } from "../../i18n.js";

/** „1 serving“, „2¼ servings“ */
export const servingsText = (n) => tn("household.servings", n <= 1 ? 1 : n, { n: portionsText(n) });

export function householdCardHtml() {
  return `<div class="card set-card" id="household-card">
        <h3>${t("household.title")}</h3>
        <p class="set-note">${t("household.note")}</p>
        <div id="household-people"></div>
        <button class="btn-sec" id="household-add">${t("household.add")}</button>
        <p class="set-note" id="household-sum" role="status"></p>
      </div>`;
}

export function wireHousehold(container) {
  const box = container.querySelector("#household-people");
  const add = container.querySelector("#household-add");
  let people = getHousehold();

  const save = () => { try { setHousehold(people); } catch (e) { showNotice(t("household.failed", { e: e.message })); } };
  const sum = () => {
    add.disabled = people.length >= MAX_PEOPLE;
    container.querySelector("#household-sum").textContent = people.length ? t("household.sum", { n: servingsText(portionsOf(people)) }) : t("household.none");
  };
  const row = (p, i) => {
    const who = p.name || t("household.person", { n: i + 1 });
    return `<div class="hh-row" data-i="${i}">
      <input data-key="name${i}" value="${esc(p.name)}" maxlength="40" autocomplete="off" placeholder="${esc(t("household.person", { n: i + 1 }))}" aria-label="${esc(t("household.nameOf", { n: i + 1 }))}" />
      <select data-key="appetite${i}" aria-label="${esc(t("household.appetiteOf", { who }))}">${Object.keys(APPETITES).map((a) =>
        `<option value="${a}" ${a === p.appetite ? "selected" : ""}>${t("household.appetite." + a)}</option>`).join("")}</select>
      <button class="icon-btn" data-key="remove${i}" aria-label="${esc(t("household.remove", { who }))}">✕</button>
    </div>`;
  };
  const paint = () => { keepFocus(box, () => { box.innerHTML = people.map(row).join(""); }, "input"); sum(); };
  const at = (e) => Number(e.target.closest(".hh-row").dataset.i);

  box.oninput = (e) => {
    people[at(e)][e.target.tagName === "SELECT" ? "appetite" : "name"] = e.target.value;
    save();
    sum();
  };
  box.onclick = (e) => {
    if (!e.target.closest("button")) return;
    people = people.filter((_, i) => i !== at(e));
    save();
    paint();
    if (!people.length) add.focus();
  };
  add.onclick = () => {
    people.push({ name: "", appetite: "normal" });
    save();
    paint();
    box.querySelector(".hh-row:last-child input").focus();
  };
  paint();
}
