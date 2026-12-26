// tour.js — Klick-Tour (#199): Bildschirm abgedunkelt, das echte Element hervorgehoben, eine kurze Sprechblase
// mit Zurück / Weiter / Überspringen. Die Schritte kommen von außen (features/onboarding/tour-steps.js).
//
// Schritt: { title, text, route?, target?, open?, panel?, next? }
//  - route:  Ansicht, die vorher geöffnet wird ("shopping")
//  - target: Selektor; mehrere Treffer werden gemeinsam umrahmt. Fehlt das Element, wird der Schritt ausgelassen.
//  - open:   öffnet vor dem Hervorheben z. B. ein Sheet
//  - panel:  (el, tour) => füllt den Bereich unter dem Text; tour.setNext(text) ändert den Weiter-Knopf,
//            tour.setBusy(true) sperrt Weiter/Zurück (Überspringen geht immer)
//  - next:   eigener Text für den Weiter-Knopf

import { t } from "../i18n.js";
import { esc } from "./helpers.js";
import { closeAllSheets } from "./sheet.js";
import { createTour, neighbor, progress, unionRect, bubbleBottom } from "./tourLogic.js";

const GUARD_MS = 450;   // wie bei Sheets: ein Doppeltipp überspringt keinen Schritt und trifft am Ende nichts darunter
const WAIT_MS = 1500;   // so lange darf eine Ansicht zum Aufbauen brauchen
const HOME = "cookbook";

let running = false;

/** Ansichten, die nur für die Tour offen sind, gelten nicht als besucht. */
export const isTourRunning = () => running;

const routeOf = () => location.hash.replace(/^#\/?/, "") || HOME;
const visible = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length);

async function waitFor(selector) {
  const end = Date.now() + WAIT_MS;
  for (;;) {
    const els = visible(selector);
    if (els.length || Date.now() > end) return els;
    await new Promise((r) => setTimeout(r, 50));
  }
}

export function startTour(steps, { onEnd } = {}) {
  if (running || !steps.length) return;
  const tour = createTour(steps.length);
  let route = routeOf(), ended = false, target = null, frame = 0, guard = 0;

  const root = document.createElement("div");
  root.className = "tour";
  root.innerHTML = `
    <div class="tour-spot" hidden></div>
    <div class="tour-bubble" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" tabindex="-1">
      <div class="tour-top"><span class="tour-pos"></span><button class="tour-skip" type="button">${esc(t("tour.skip"))}</button></div>
      <div aria-live="polite"><h2 id="tour-title"></h2><p id="tour-text"></p></div>
      <div class="tour-panel"></div>
      <div class="tour-btns"><button class="btn-sec tour-back" type="button">${esc(t("common.back"))}</button><button class="tour-next" type="button"></button></div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const spot = $(".tour-spot"), bubble = $(".tour-bubble"), next = $(".tour-next"), back = $(".tour-back");
  bubble.style.visibility = "hidden"; // bis der erste Schritt steht
  document.body.appendChild(root);

  /** Ansicht wechseln, ohne Einträge im Browser-Verlauf zu hinterlassen. */
  function go(to) {
    if (routeOf() === to) return Promise.resolve();
    route = to;
    return new Promise((done) => {
      window.addEventListener("hashchange", done, { once: true });
      location.replace("#/" + to);
    });
  }

  /** Schritt vorbereiten; false = sein Element gibt es gerade nicht. */
  async function prepare(step) {
    closeAllSheets();
    target = null;
    if (step.route) await go(step.route);
    if (ended) return true;
    if (step.open) step.open();
    if (!step.target) return true;
    const els = await waitFor(step.target);
    if (!els.length) return false;
    if (!ended) els[0].scrollIntoView({ block: "center" });
    target = step.target;
    return true;
  }

  function paint(step) {
    const { pos, total } = progress(tour);
    const last = neighbor(tour, 1) === null;
    $(".tour-pos").textContent = `${pos} / ${total}`;
    $("#tour-title").textContent = step.title;
    $("#tour-text").textContent = step.text;
    next.textContent = last ? t("tour.done") : step.next || t("tour.next");
    back.hidden = pos === 1;
    $(".tour-skip").hidden = last;
    const panel = $(".tour-panel");
    panel.innerHTML = "";
    if (step.panel) step.panel(panel, { setNext: (text) => { next.textContent = text; }, setBusy: (b) => { next.disabled = back.disabled = b; } });
    bubble.style.visibility = "";
    bubble.style.pointerEvents = "none";
    clearTimeout(guard);
    guard = setTimeout(() => { bubble.style.pointerEvents = ""; }, GUARD_MS);
    bubble.scrollTop = 0;
    place();
    (step.panel ? bubble : next).focus();
  }

  async function show(dir) {
    next.disabled = back.disabled = true;
    let i = neighbor(tour, dir);
    while (i !== null && !(await prepare(steps[i]))) {
      if (ended) return;
      tour.missing.add(i);
      i = neighbor(tour, dir);
    }
    if (ended) return;
    if (i === null) {
      if (dir > 0) { end(); return; }
      i = tour.i; // davor gibt es nichts mehr: denselben Schritt wieder herstellen
      await prepare(steps[i]);
      if (ended) return;
    }
    tour.i = i;
    next.disabled = back.disabled = false;
    paint(steps[i]);
  }

  /** Rahmen und Blase folgen dem Element: Ansichten zeichnen sich neu, Listen laden nach, das Handy dreht sich. */
  function place() {
    const pad = 6;
    const rect = target ? unionRect(visible(target).map((el) => el.getBoundingClientRect()), innerWidth, innerHeight) : null;
    spot.hidden = !rect;
    root.classList.toggle("plain", !rect);
    if (rect) {
      spot.style.left = `${rect.left - pad}px`;
      spot.style.top = `${rect.top - pad}px`;
      spot.style.width = `${rect.right - rect.left + 2 * pad}px`;
      spot.style.height = `${rect.bottom - rect.top + 2 * pad}px`;
    }
    bubble.style.bottom = `${bubbleBottom(rect, bubble.offsetHeight, innerHeight)}px`;
  }
  function follow() { place(); frame = requestAnimationFrame(follow); }

  function end({ stay = false } = {}) {
    if (ended) return;
    ended = true;
    running = false;
    cancelAnimationFrame(frame);
    window.removeEventListener("hashchange", onHash);
    document.removeEventListener("keydown", onKey, true);
    if (onEnd) onEnd();
    if (stay) { root.remove(); return; }
    root.className = "tour-end"; // fängt den zweiten Tap eines Doppeltipps ab
    root.innerHTML = "";
    setTimeout(() => {
      root.remove();
      if (document.activeElement === document.body) document.querySelector("#menuBtn")?.focus({ preventScroll: true });
    }, GUARD_MS);
    closeAllSheets();
    if (routeOf() !== HOME) location.replace("#/" + HOME);
    window.scrollTo(0, 0);
  }

  // Zurück-Taste oder Link: die Person geht selbst woanders hin, die Tour hört auf.
  function onHash() { if (routeOf() !== route) end({ stay: true }); }

  function onKey(e) {
    if (document.querySelector(".overlay.dlg")) return; // eine Rückfrage liegt darüber und hat die Tasten
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); end(); return; }
    if (e.key !== "Tab") return;
    const f = [...bubble.querySelectorAll("button, a[href], input")].filter((el) => !el.disabled && el.getClientRects().length);
    const first = f[0], lastEl = f[f.length - 1], active = document.activeElement;
    e.stopImmediatePropagation();
    if (!f.length) e.preventDefault();
    else if (e.shiftKey ? active === first || active === bubble || !bubble.contains(active) : active === lastEl || !bubble.contains(active)) {
      e.preventDefault();
      (e.shiftKey ? lastEl : first).focus();
    }
  }

  // Der abgedunkelte Hintergrund tut nichts: kein Weiter, kein Scrollen der Ansicht darunter.
  root.addEventListener("wheel", (e) => { if (!bubble.contains(e.target)) e.preventDefault(); }, { passive: false });
  window.addEventListener("hashchange", onHash);
  document.addEventListener("keydown", onKey, true);
  next.onclick = () => show(1);
  back.onclick = () => show(-1);
  $(".tour-skip").onclick = () => end();

  running = true;
  show(1);
  follow();
}
