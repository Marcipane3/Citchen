// app.js — Bootstrap: Service Worker, Datenladung (IndexedDB-first), Routen.
// Views leben in /features; Zustand in store.js; jede Route darf eine
// cleanup()-Funktion zurückgeben (Timer/Wake-Lock im Kochmodus).

import * as router from "./router.js";
import * as sync from "./data/sync.js";
import * as drive from "./data/drive.js";
import * as friendInbox from "./data/friendInbox.js";
import { onState, setRecipes, setSignedIn, applySynced, setItemIndex } from "./store.js";
import { aisleLookup, buildIndex, bilingualIndex } from "./data/ingredientMatch.js";
import { setMasterLookup } from "./data/catalog.js";
import { renderCookbook, refreshCookbook } from "./features/cookbook/cookbook.js";
import { renderCook } from "./features/cooking/cooking.js";
import { renderShopping } from "./features/shopping/shopping.js";
import { renderPlanner } from "./features/planner/planner.js";
import { renderAssistant } from "./features/assistant/assistant.js";
import { renderSettings } from "./features/settings/settings.js";
import { renderAiSettings } from "./features/settings/aiSettings.js";
import { renderCapture } from "./features/capture/capture.js";
import { takeShared } from "./features/capture/photoInbox.js";
import { renderLager } from "./features/lager/lager.js";
import { renderGuide } from "./features/guide/guide.js";
import { renderLongevity } from "./features/longevity/longevity.js";
import { renderFeedback } from "./features/feedback/feedback.js";
import { initTheme, startNewProfile } from "./data/settings.js";
import { forgetStoredLang } from "./i18n.js";
import { markFirstRun, maybeShowTour } from "./features/onboarding/tour-steps.js";
import { closeAllSheets } from "./ui/sheet.js";
import { showSpendNotice } from "./ui/spendNotice.js";
import { onLimitReached } from "./ai/usage.js";
import { mountTabBar, setActiveTab } from "./ui/tabbar.js";
import { holdWindow } from "./data/windows.js";
import { BUILD } from "./version.js";

const app = () => document.getElementById("app");

let currentCleanup = null;
let currentRouteName = null;

function mount(name, renderFn) {
  if (currentCleanup) { try { currentCleanup(); } catch (e) { /* egal */ } currentCleanup = null; }
  closeAllSheets();
  currentRouteName = name;
  setActiveTab(name); // J2: aktiven Tab markieren / im Kochmodus ausblenden
  const maybeCleanup = renderFn(app());
  if (typeof maybeCleanup === "function") currentCleanup = maybeCleanup;
}

async function boot() {
  console.log("Citchen — Build", BUILD);
  holdWindow();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url)).catch(() => {});
  }

  const usedBefore = forgetStoredLang();
  initTheme(); // Theme früh anwenden (kein Flackern)

  // 1. Lokal laden (instant, offline)
  if (!usedBefore) await startNewProfile().catch((e) => console.warn("Startprofil nicht vermerkt:", e));
  const { recipes, meta, seeded } = await sync.loadLocal();
  if (seeded && !usedBefore) markFirstRun();
  setRecipes(recipes, meta);
  // 1b. Zutaten-Stamm → items[] der Rezepte (nur im Speicher, R3.2); fehlt die Datei, bleibt alles wie zuvor
  fetch(new URL("../data/ingredients.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : null))
    .then((master) => {
      if (!master) return;
      const de = buildIndex(master), en = buildIndex(master, "en");
      setMasterLookup(aisleLookup(de, en)); // vor setItemIndex: das zeichnet neu
      setItemIndex(bilingualIndex(de, en));
    })
    .catch((e) => console.warn("Zutaten-Stamm nicht ladbar:", e));

  // Geteilte Fotos, die nie geöffnet wurden (App vorher geschlossen), nicht liegen lassen.
  if (location.hash !== "#/capture/shared") takeShared();

  onLimitReached(showSpendNotice);

  // 2. Routen (+ J2: feste Tab-Leiste unten, außerhalb von #app)
  mountTabBar();
  router.register("cookbook", () => mount("cookbook", renderCookbook));
  router.register("cook/:id", ({ id }) => mount("cook", (c) => renderCook(c, id)));
  router.register("shopping", () => mount("shopping", renderShopping));
  router.register("planner", () => mount("planner", renderPlanner));
  router.register("assistant", () => mount("assistant", renderAssistant));
  router.register("capture", () => mount("capture", renderCapture));
  router.register("capture/shared", () => mount("capture", (c) => renderCapture(c, { shared: true }))); // Teilen-Menü (sw.js)
  router.register("lager", () => mount("lager", renderLager));
  router.register("guide", () => mount("guide", renderGuide));
  router.register("longevity", () => mount("longevity", renderLongevity));
  router.register("longevity/:id", ({ id }) => mount("longevity", (c) => renderLongevity(c, id)));
  router.register("feedback", () => mount("feedback", renderFeedback));
  router.register("settings", () => mount("settings", renderSettings));
  router.register("ai-settings", () => mount("ai-settings", renderAiSettings));
  router.setNotFound(() => router.navigate("cookbook"));
  router.start();
  maybeShowTour();

  // I3: Freunde-Vorschläge abholen (läuft auch ohne Google-Anmeldung) + Schaufenster pflegen.
  friendInbox.init();

  // 3. Zustand → Listen-Views aktualisieren (Kochmodus NICHT — Timer überleben)
  onState(() => {
    if (currentRouteName === "cookbook") refreshCookbook(app());
  });
  sync.onStatus(() => {
    const el = document.querySelector(".sync-line");
    if (el) el.textContent = sync.getStatus();
  });

  sync.onScheduled(applySynced);

  // 4. Auth lautlos, dann Hintergrund-Sync
  drive.onAuthChange(async (signedIn) => {
    setSignedIn(signedIn);
    if (signedIn) applySynced(await sync.syncWithDrive());
  });
  drive.initAuth({ silent: true });

  // 5. T1: zurück in die App (aus dem Hintergrund) oder wieder online → Rezepte abgleichen, damit
  //    Änderungen von Claude/v1/dem anderen Gerät da sind, bevor hier weiter bearbeitet wird.
  let lastResume = 0;
  const resume = async () => {
    if (!drive.isSignedIn() || Date.now() - lastResume < 10000) return;
    lastResume = Date.now();
    applySynced(await sync.syncWithDrive());
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") resume(); });
  window.addEventListener("online", resume);
}

boot();
