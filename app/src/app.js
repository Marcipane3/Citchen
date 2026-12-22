// app.js — Bootstrap: Service Worker, Datenladung (IndexedDB-first), Routen.
// Views leben in /features; Zustand in store.js; jede Route darf eine
// cleanup()-Funktion zurückgeben (Timer/Wake-Lock im Kochmodus).

import * as router from "./router.js";
import * as sync from "./data/sync.js";
import * as db from "./data/db.js";
import * as drive from "./data/drive.js";
import * as friendInbox from "./data/friendInbox.js";
import { state, onState, setRecipes, setSignedIn, applySynced, applyLanguageOverlay, setItemIndex } from "./store.js";
import { aisleLookup, buildIndex } from "./data/ingredientMatch.js";
import { setMasterLookup } from "./data/catalog.js";
import { renderCookbook } from "./features/cookbook/cookbook.js";
import { renderCook } from "./features/cooking/cooking.js";
import { renderShopping } from "./features/shopping/shopping.js";
import { renderPlanner } from "./features/planner/planner.js";
import { renderAssistant } from "./features/assistant/assistant.js";
import { renderSettings } from "./features/settings/settings.js";
import { renderAiSettings } from "./features/settings/aiSettings.js";
import { renderCapture } from "./features/capture/capture.js";
import { renderLager } from "./features/lager/lager.js";
import { renderGuide } from "./features/guide/guide.js";
import { initTheme } from "./data/settings.js";
import { getLang, hasLang, onLangChange, migrateDefaultLang, hasLegacyLocalData } from "./i18n.js";
import { showLanguageModal } from "./features/onboarding/language.js";
import { markFirstRun, maybeShowTour } from "./features/onboarding/tour-steps.js";
import { closeAllSheets } from "./ui/sheet.js";
import { mountTabBar, setActiveTab } from "./ui/tabbar.js";
import { esc } from "./ui/helpers.js";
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
  console.log("Koch v2 — Build", BUILD);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url)).catch(() => {});
  }

  // P8.2: Bestehende Nutzer ohne gespeicherte Sprache bleiben Deutsch (vor dem Seed durch loadLocal prüfen).
  if (!hasLang()) {
    let n = 0;
    try { n = (await db.getAll("recipes")).length; } catch (e) { /* egal */ }
    migrateDefaultLang(hasLegacyLocalData(n));
  }

  initTheme(); // Theme früh anwenden (kein Flackern)
  document.documentElement.setAttribute("lang", getLang());

  // Sprachwechsel → Basis-Rezept-Overlay neu laden, dann Ansicht neu rendern
  let langLoaded = Promise.resolve();
  onLangChange(() => {
    document.documentElement.setAttribute("lang", getLang());
    langLoaded = applyLanguageOverlay(getLang()).then(() => router.reload());
  });

  // Erststart ohne Sprache → Auswahl-Overlay
  const languageReady = hasLang() ? Promise.resolve()
    : new Promise((done) => showLanguageModal({ onPick: () => { markFirstRun(); router.reload(); done(); } }));

  // 1. Lokal laden (instant, offline) — Basis bleibt kanonisch deutsch
  const { recipes, meta } = await sync.loadLocal();
  setRecipes(recipes, meta);
  // 1b. Anzeige-Overlay für die aktive Sprache (Basis-Rezepte übersetzt; nur Anzeige)
  await applyLanguageOverlay(getLang());
  // 1c. Zutaten-Stamm → items[] der Rezepte (nur im Speicher, R3.2); fehlt die Datei, bleibt alles wie zuvor
  fetch(new URL("../data/ingredients.json", import.meta.url))
    .then((r) => (r.ok ? r.json() : null))
    .then((master) => {
      if (!master) return;
      const index = buildIndex(master);
      setMasterLookup(aisleLookup(index, buildIndex(master, "en"))); // vor setItemIndex: das zeichnet neu
      setItemIndex(index);
    })
    .catch((e) => console.warn("Zutaten-Stamm nicht ladbar:", e));

  // 2. Routen (+ J2: feste Tab-Leiste unten, außerhalb von #app)
  mountTabBar();
  router.register("cookbook", () => mount("cookbook", renderCookbook));
  router.register("cook/:id", ({ id }) => mount("cook", (c) => renderCook(c, id)));
  router.register("shopping", () => mount("shopping", renderShopping));
  router.register("planner", () => mount("planner", renderPlanner));
  router.register("assistant", () => mount("assistant", renderAssistant));
  router.register("capture", () => mount("capture", renderCapture));
  router.register("lager", () => mount("lager", renderLager));
  router.register("guide", () => mount("guide", renderGuide));
  router.register("settings", () => mount("settings", renderSettings));
  router.register("ai-settings", () => mount("ai-settings", renderAiSettings));
  router.setNotFound(() => router.navigate("cookbook"));
  router.start();
  // Erst wenn die Rezepte in der gewählten Sprache da sind: das Neuzeichnen danach schließt offene Rezepte.
  languageReady.then(() => langLoaded).then(maybeShowTour);

  // I3: Freunde-Vorschläge abholen (läuft auch ohne Google-Anmeldung) + Schaufenster pflegen.
  friendInbox.init();

  // 3. Zustand → Listen-Views aktualisieren (Kochmodus NICHT — Timer überleben)
  onState(() => {
    if (currentRouteName === "cookbook") renderCookbook(app());
  });
  sync.onStatus(() => {
    const el = document.querySelector(".sync-line");
    if (el) el.textContent = sync.getStatus();
  });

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
