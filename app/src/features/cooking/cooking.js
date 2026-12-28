// cooking.js — Kochmodus (Vollbild-Route #/cook/:id).
// v1-Parität P6.1–P6.7 (Wake Lock, Übersicht/Pager, Abhaken mit persistiertem
// Fortschritt, Schritt-Timer mit Alarm, einklappbare Zutaten ohne Re-Render)
// + v2: Portions-Scaler (live skalierte Mengen) und kontextuelle Tipps.

import { getRecipe } from "../../store.js";
import { askConfirm, askNumber } from "../../ui/dialog.js";
import { ingredientIcons } from "../../data/catalog.js";
import * as db from "../../data/db.js";
import { parseMinutes, parseTipps, hasStructuredTipps, scaleLine, parseServings } from "../../data/derive.js";
import { esc, clickOnKey, keepFocus } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { t, tn } from "../../i18n.js";
import { getHousehold, householdFactor, portionsOf, portionsText } from "../../data/household.js";
import { mealsToCook } from "../planner/logic.js";
import { finishCooking } from "../planner/planner.js";
import { getFactor, setFactor, startFor } from "./portions.js";
import { createTimers } from "./timers.js";
import { reconcileChips } from "./chips.js";
import { keepAwake } from "./wake.js";

/* ---------- Fortschritt (IndexedDB statt localStorage, gleiche Semantik) ---------- */
const progKey = (id) => "progress:" + id;

/* ---------- Alarm: 3 Pieptöne + Vibration (v1-Parität) ---------- */
function alarm() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = new C();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = "sine"; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.28);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
    });
  } catch (e) { /* egal */ }
  try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* egal */ }
}

/**
 * Rendert den Kochmodus in den Container. Gibt eine cleanup()-Funktion zurück
 * (Timer stoppen, Wake Lock freigeben) — wird vom Router beim Verlassen gerufen.
 */
export function renderCook(container, id) {
  const r = getRecipe(id);
  if (!r) { navigate("cookbook"); return () => {}; }

  const ings = r.ingredients || [], steps = r.steps || [];
  const ingIcons = ingredientIcons(ings); // D2
  const tipps = parseTipps(r.tips || "");
  const baseServings = parseServings(r.servings);

  let mode = "list";       // "list" | "pager"
  let cur = 0;
  let ingOpen = true;
  let tippOpen = false;
  // QW-2: zuletzt gewählte Portionen dieses Rezepts (nur auf diesem Gerät), sonst Faktor 1
  // target = Ziel-Portionen (wenn Basis bekannt), factor = Portions-Faktor
  // Ohne eigene Wahl gilt der Haushalt (#322), ohne Haushalt das Rezept, wie es dasteht.
  const portions = portionsOf(getHousehold());
  // Dessen Menge ist exakt die der Einkaufsliste („2¼“), erst beim Tippen auf −/+ wird sie ganz.
  let usual = 1;
  const standard = (meals) => {
    usual = householdFactor(r, portions, meals) || 1;
    return usual === 1 ? startFor(baseServings, 1) : { target: portions * meals, factor: usual };
  };
  let chosen = getFactor(id);
  let { target, factor } = standard(1);
  if (chosen !== null) ({ target, factor } = startFor(baseServings, chosen));
  // QW-8: Timer-Zustand lebt außerhalb des DOM (timers.js) — paint() darf ihn nicht anfassen.
  const timers = createTimers();
  let ticker = null; // ein Intervall für alle Timer; läuft nur, solange einer läuft
  let prog = { steps: {}, ings: {} };

  const view = document.createElement("div");
  view.className = "cook";
  container.innerHTML = "";
  container.appendChild(view);
  // Ansagen für Screenreader; außerhalb von view, weil paint() dort alles ersetzt.
  const news = document.createElement("div");
  news.className = "vh";
  news.setAttribute("role", "status");
  container.appendChild(news);
  const say = (text) => { news.textContent = text; };
  view.onkeydown = clickOnKey;
  // Gilt für Übersicht und Schritt-für-Schritt; der Hinweis oben sagt, ob das Handy mitmacht.
  let awake = true;
  const wakeText = () => t(awake ? "cooking.screenOn" : "cooking.screenMayTurnOff");
  const stopAwake = keepAwake((state) => {
    awake = state === "on";
    const el = view.querySelector(".waketext");
    if (el) el.textContent = wakeText();
  });

  // Fortschritt laden (async), dann neu zeichnen
  db.kvGet(progKey(id), { steps: {}, ings: {} }).then((p) => {
    prog = p && typeof p === "object" ? { steps: p.steps || {}, ings: p.ings || {} } : { steps: {}, ings: {} };
    paint();
  });

  // Hängen im Wochenplan Reste-Tage an diesem Gericht, kocht der Haushalt gleich für sie mit (so rechnet auch die Einkaufsliste).
  if (portions) db.get("plans", "current").then((plan) => {
    const before = usual;
    const start = standard(mealsToCook(plan, id, new Date()));
    if (chosen !== null || usual === before) return;
    ({ target, factor } = start);
    paint();
  }).catch(() => {});

  const saveProg = () => { db.kvSet(progKey(id), prog).catch(() => {}); };
  const stopTicker = () => { if (ticker) { clearInterval(ticker); ticker = null; } };
  const clearTimers = () => { timers.clear(); stopTicker(); };
  const exit = () => navigate("cookbook"); // cleanup macht der Router

  /* ---------- Timer (Zustand in timers.js, Buttons sind nur Anzeige) ---------- */
  const fmt = (s) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

  function timerBaseLabel(btn) {
    const m = parseInt(btn.dataset.mins, 10) || null;
    return btn.classList.contains("pager-timer")
      ? (t("cooking.countdown") + (m ? ` (${t("cooking.countdownMin", { m })})` : ""))
      : ("⏱" + (m ? ` ${m}′` : ""));
  }

  // Restzeit in ganzen Minuten: Eine Ansage, die sich jede Sekunde ändert, liest niemand mit.
  function timerName(i, mins, run, done, now) {
    const step = i + 1;
    if (run) return t("a11y.timerStop", { a: step, m: Math.ceil(timers.remaining(i, now) / 60) });
    if (done) return t("a11y.timerDone", { a: step });
    return mins ? t("a11y.timerStartMin", { a: step, m: mins }) : t("a11y.timerStart", { a: step });
  }

  // Zeichnet alle sichtbaren Timer-Buttons aus dem Zustand (nach jedem paint() und bei jedem Tick).
  function refreshTimers() {
    const now = Date.now();
    view.querySelectorAll(".step-timer, .pager-timer").forEach((btn) => {
      const i = +btn.dataset.timer;
      const run = timers.running(i, now), done = timers.fired(i, now);
      btn.classList.toggle("running", run);
      btn.classList.toggle("fired", done);
      btn.textContent = run ? "⏱ " + fmt(timers.remaining(i, now)) : done ? t("cooking.timerDone") : timerBaseLabel(btn);
      const name = timerName(i, btn.dataset.mins, run, done, now);
      if (btn.getAttribute("aria-label") !== name) btn.setAttribute("aria-label", name);
    });
    refreshChips();
  }

  // UX-02 (#178): Chips in der Kopfleiste für Timer anderer Schritte (laufend oder abgelaufen).
  let chipSig = "";
  function refreshChips() {
    const box = view.querySelector(".timer-chips");
    if (!box) return;
    const now = Date.now();
    const list = timers.active(now).filter((i) => !(mode === "pager" && i === cur));
    const sig = list.map((i) => i + ":" + (timers.running(i, now) ? fmt(timers.remaining(i, now)) : "x")).join("|");
    if (sig === chipSig && box.dataset.ready) return;
    chipSig = sig; box.dataset.ready = "1";
    const label = (i, done) => (done ? `\u2713 ${i + 1}` : `\u23f1 ${i + 1} \u00b7 ${fmt(timers.remaining(i, now))}`);
    reconcileChips(box, list.map((i) => ({ key: i, done: timers.fired(i, now) })), (it) => {
      const b = document.createElement("button");
      b.dataset.chip = it.key;
      b.setAttribute("aria-label", t("cooking.chipJump", { a: it.key + 1 }));
      b.className = "timer-chip" + (it.done ? " fired" : "");
      b.textContent = label(it.key, it.done);
      return b;
    }, (b, it) => {
      b.classList.toggle("fired", it.done);
      b.textContent = label(it.key, it.done);
    });
  }

  function onChipClick(i) {
    if (timers.fired(i, Date.now())) timers.tap(i, Date.now()); // abgelaufen: quittieren
    if (mode === "pager") { cur = i; paint(); return; }
    const el = view.querySelector(`.cook-step[data-step="${i}"]`);
    if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    refreshTimers();
  }

  function tick() {
    const now = Date.now();
    const fired = timers.takeFired(now);
    if (fired.length) { alarm(); say(fired.map((i) => t("a11y.timerFired", { a: i + 1 })).join(" ")); } // auch wenn der Schritt gerade nicht gezeigt wird
    if (!timers.anyRunning(now)) stopTicker();
    refreshTimers();
  }

  async function onTimerClick(btn) {
    const i = +btn.dataset.timer;
    if (timers.tap(i, Date.now()) !== "idle") {
      // läuft → gestoppt; abgelaufen → quittiert (kein Neustart)
    } else {
      let m = parseInt(btn.dataset.mins, 10) || null;
      if (!m) {
        m = await askNumber({ title: t("cooking.timerTitle"), label: t("cooking.timerPrompt"), value: 5, ok: t("cooking.timerStart") });
        if (!m) return;
      }
      timers.start(i, m * 60, Date.now());
      if (!ticker) ticker = setInterval(tick, 250);
    }
    refreshTimers();
  }

  const toggleStep = (i) => { prog.steps[i] = !prog.steps[i]; if (!prog.steps[i]) delete prog.steps[i]; saveProg(); };
  const toggleIng = (i) => { prog.ings[i] = !prog.ings[i]; if (!prog.ings[i]) delete prog.ings[i]; saveProg(); };

  /* ---------- HTML-Blöcke ---------- */
  function scalerHTML() {
    if (!ings.length) return "";
    const display = baseServings !== null
      ? tn("cooking.portion", target <= 1 ? 1 : target, { n: portionsText(target) })
      : `×${factor}`;
    return `<div class="scaler">
      <span class="lbl">${t("cooking.portions")}</span>
      <button data-scale="-" aria-label="${esc(t("a11y.fewer", { v: display }))}">−</button>
      <span class="val">${esc(display)}</span>
      <button data-scale="+" aria-label="${esc(t("a11y.moreServings", { v: display }))}">+</button>
      ${factor !== 1 ? `<span class="note">${t("cooking.amountsAdjusted")}${chosen === null ? ` ${t("household.cooking")}` : ""}</span>` : ""}
    </div>`;
  }

  function ingredientsBlock() {
    if (!ings.length) return "";
    return `<div class="cook-sec foldhead" data-fold="ing" role="button" tabindex="0" aria-expanded="${ingOpen}">${t("cooking.ingredients")} <span class="chev" aria-hidden="true">${ingOpen ? "▾" : "▸"}</span></div>
      <div class="foldbody-ing"${ingOpen ? "" : ' style="display:none"'}>
        ${ings.map((txt, idx) => `<div class="cook-ing ${prog.ings[idx] ? "done" : ""}" data-ing="${idx}" role="checkbox" tabindex="0" aria-checked="${!!prog.ings[idx]}"><span class="tick"></span><span class="ing-ic" aria-hidden="true">${ingIcons[idx] || "·"}</span><span>${esc(factor !== 1 ? scaleLine(txt, factor) : txt)}</span></div>`).join("")}
      </div>`;
  }

  function tippsBlock() {
    if (!r.tips) return "";
    const inner = hasStructuredTipps(tipps)
      ? [
          tipps.toppings.length ? `<strong>${t("detail.tippTopping")}:</strong> ${tipps.toppings.map(esc).join(" · ")}` : "",
          tipps.variationen.length ? `<strong>${t("detail.tippVariation")}:</strong> ${tipps.variationen.map(esc).join(" · ")}` : "",
          tipps.alltagsUpgrade ? `<strong>${t("detail.tippUpgrade")}:</strong> ${esc(tipps.alltagsUpgrade)}` : "",
          tipps.technik ? `<strong>${t("detail.tippTechnik")}:</strong> ${esc(tipps.technik)}` : "",
          tipps.rest ? esc(tipps.rest) : "",
        ].filter(Boolean).join("<br>")
      : esc(tipps.rest || r.tips);
    return `<div class="cook-sec foldhead" data-fold="tipp" role="button" tabindex="0" aria-expanded="${tippOpen}">${t("cooking.tips")} <span class="chev" aria-hidden="true">${tippOpen ? "▾" : "▸"}</span></div>
      <div class="foldbody-tipp"${tippOpen ? "" : ' style="display:none"'}>
        <div class="cook-tipp" style="margin-top:4px">${inner}</div>
      </div>`;
  }

  function bodyHTML() {
    if (mode === "list") {
      return `${scalerHTML()}${ingredientsBlock()}${tippsBlock()}
        ${steps.length ? `<div class="cook-sec" role="heading" aria-level="3">${t("cooking.steps")}</div>${steps.map((s, i) => {
          const mins = parseMinutes(s);
          return `<div class="cook-step ${prog.steps[i] ? "done" : ""}" data-step="${i}">
            <span class="cook-num">${i + 1}</span>
            <span class="cook-text" data-tick="${i}" role="checkbox" tabindex="0" aria-checked="${!!prog.steps[i]}">${esc(s)}</span>
            <button class="step-timer" data-timer="${i}" data-mins="${mins || ""}"></button>
          </div>`;
        }).join("")}` : ""}`;
    }
    // Pager
    const s = steps[cur] || "";
    const mins = parseMinutes(s);
    const isLast = cur >= steps.length - 1;
    const upgradeHint = isLast && (tipps.alltagsUpgrade || tipps.toppings.length)
      ? `<div class="cook-tipp">✨ ${esc(tipps.alltagsUpgrade || ("Topping: " + tipps.toppings[0]))}</div>`
      : "";
    return `${scalerHTML()}${ingredientsBlock()}${tippsBlock()}
      <div class="pager">
        <div class="pager-count">${t("cooking.step", { a: cur + 1, b: steps.length })}</div>
        <div class="pager-step ${prog.steps[cur] ? "done" : ""}">
          <span class="cook-num big">${cur + 1}</span>
          <div class="pager-text">${esc(s)}</div>
        </div>
        <button class="pager-timer" data-timer="${cur}" data-mins="${mins || ""}"></button>
        ${upgradeHint}
        <div class="pager-nav">
          <button class="btn-sec pg-prev" aria-label="${t("a11y.prevStep")}" ${cur === 0 ? "disabled" : ""}>←</button>
          <button class="btn-sec pg-check" aria-pressed="${!!prog.steps[cur]}">${prog.steps[cur] ? t("cooking.checked") : t("cooking.check")}</button>
          <button class="btn-primary pg-next" aria-label="${t("a11y.nextStep")}" ${cur >= steps.length - 1 ? "disabled" : ""}>→</button>
        </div>
      </div>`;
  }

  function paint() { keepFocus(view, draw); }

  function draw() {
    view.innerHTML = `
      <div class="cook-top">
        <span class="ct">${t("cooking.title")}</span>
        <div class="timer-chips"></div>
        <div style="display:flex;gap:8px;align-items:center">
          <div class="modeswitch">
            <button class="ms ${mode === "list" ? "on" : ""}" data-mode="list" aria-pressed="${mode === "list"}">${t("cooking.overview")}</button>
            <button class="ms ${mode === "pager" ? "on" : ""}" data-mode="pager" aria-pressed="${mode === "pager"}">${t("cooking.pager")}</button>
          </div>
          <button class="icon-btn close" aria-label="${t("common.close")}">✕</button>
        </div>
      </div>
      <h2>${esc(r.name)}</h2>
      <div class="wakeinfo"><span class="waketext">${wakeText()}</span><button class="reset-prog">${t("cooking.reset")}</button></div>
      ${bodyHTML()}
      <button class="cook-done-btn done-btn">${t("cooking.finish")}</button>`;
    wire();
  }

  function wire() {
    chipSig = "";
    view.querySelector(".timer-chips").onclick = (e) => {
      const b = e.target.closest("[data-chip]");
      if (b) onChipClick(+b.dataset.chip);
    };
    view.querySelector(".close").onclick = exit;
    view.querySelector(".done-btn").onclick = () => {
      // Erst nach dem Ansichtswechsel (der Router hört zuerst): er schließt alle Blätter, auch „How was it?“.
      window.addEventListener("hashchange", () => finishCooking(id), { once: true });
      exit();
    };
    view.querySelectorAll(".ms").forEach((b) => {
      b.onclick = () => { if (mode !== b.dataset.mode) { mode = b.dataset.mode; paint(); } };
    });
    const rp = view.querySelector(".reset-prog");
    if (rp) rp.onclick = async () => {
      if (await askConfirm(t("cooking.resetConfirm"), { ok: t("common.reset") })) { prog = { steps: {}, ings: {} }; saveProg(); paint(); }
    };

    // Scaler: −/+ ändert Ziel-Portionen bzw. Faktor (Repaint; laufende Timer überleben, QW-8)
    view.querySelectorAll("[data-scale]").forEach((b) => {
      b.onclick = () => {
        if (baseServings !== null) {
          target = Math.max(1, Math.min(24, b.dataset.scale === "+" ? Math.floor(target) + 1 : Math.ceil(target) - 1));
          factor = target / baseServings;
        } else {
          const stepsF = [0.5, 1, 1.5, 2, 3, 4];
          let i = stepsF.indexOf(factor);
          if (i < 0) i = 1;
          i = Math.max(0, Math.min(stepsF.length - 1, i + (b.dataset.scale === "+" ? 1 : -1)));
          factor = stepsF[i];
        }
        chosen = factor;
        setFactor(id, factor, { usual }); // der übliche entfernt den gemerkten Wert
        paint();
      };
    });

    // Falten ohne Re-Render (laufende Timer überleben)
    view.querySelectorAll("[data-fold]").forEach((fold) => {
      fold.onclick = () => {
        const which = fold.dataset.fold;
        const body = view.querySelector(which === "ing" ? ".foldbody-ing" : ".foldbody-tipp");
        const open = body.style.display === "none";
        body.style.display = open ? "" : "none";
        fold.querySelector(".chev").textContent = open ? "▾" : "▸";
        fold.setAttribute("aria-expanded", String(open));
        if (which === "ing") ingOpen = open; else tippOpen = open;
      };
    });

    view.querySelectorAll("[data-ing]").forEach((el) => {
      el.onclick = () => { toggleIng(+el.dataset.ing); el.setAttribute("aria-checked", String(el.classList.toggle("done"))); };
    });
    view.querySelectorAll(".cook-step").forEach((el) => {
      el.onclick = () => { toggleStep(+el.dataset.step); el.querySelector(".cook-text").setAttribute("aria-checked", String(el.classList.toggle("done"))); };
    });

    const turn = (by) => {
      const focused = view.contains(document.activeElement);
      cur += by;
      paint();
      say(`${t("cooking.step", { a: cur + 1, b: steps.length })}: ${steps[cur]}`);
      // Am ersten und letzten Schritt ist der gedrückte Pfeil gesperrt und verliert den Fokus.
      if (focused && !view.contains(document.activeElement)) view.querySelector(".pg-check").focus({ preventScroll: true });
    };
    const prev = view.querySelector(".pg-prev");
    if (prev) prev.onclick = () => { if (cur > 0) turn(-1); };
    const next = view.querySelector(".pg-next");
    if (next) next.onclick = () => { if (cur < steps.length - 1) turn(1); };
    const chk = view.querySelector(".pg-check");
    if (chk) chk.onclick = () => { toggleStep(cur); paint(); };

    view.querySelectorAll(".step-timer, .pager-timer").forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); onTimerClick(btn); }; // nicht den Schritt abhaken
    });
    refreshTimers();
  }

  paint();

  // Cleanup für den Router
  return () => { clearTimers(); stopAwake(); };
}
