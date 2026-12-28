// sw.js — Service Worker der App (/app/, bis v2.22 /v2/).
// Strategie (v1-bewährt + 01_ARCHITECTURE):
//  - index.html: NETWORK-FIRST (neue Builds "kleben" nicht), Cache als Offline-Fallback.
//  - Statische Assets (Styles, Module, Icons, Snapshot): CACHE-FIRST aus dem EIGENEN Cache.
//  - Google-Auth/Drive (accounts.google.com, www.googleapis.com): NIE cachen.
//  - Fonts (fonts.googleapis.com / fonts.gstatic.com): cache-first zur Laufzeit,
//    damit die Typo auch offline stimmt.
//
// Ein Build = ein Worker = ein Cache (v2.16.1). Neue Module kommen NUR als Ganzes mit dem neuen
// Worker (addAll beim install, dann skipWaiting + Aktivierung) — deshalb muss jeder Release CACHE
// ändern. Bis v2.15b hat der laufende Worker Assets zusätzlich im Hintergrund nachgeladen und
// Stück für Stück in seinen Cache gelegt („stale-while-revalidate“). Das hatte drei Folgen:
//  1. gemischter Modul-Graph: lädt ein Teil nicht nach (Funkloch) oder öffnet man die App, bevor
//     alles da ist, laufen neue Module neben alten (fehlender Export = leere App);
//  2. das Schreiben lief außerhalb der Event-Lebenszeit und konnte NACH der Aktivierung des neuen
//     Workers ankommen — caches.open() legte den gerade gelöschten alten Cache wieder an;
//  3. gelesen wurde über ALLE Caches (caches.match ohne cacheName), also auch aus so einem
//     Überbleibsel.
// Jetzt: lesen nur aus CACHE, schreiben nur solange CACHE existiert und innerhalb des Events.

const CACHE = "koch-v2-v3.0-a2-1";

// SHELL wird erzeugt: node app/tools/gen-shell.mjs (test-sw-shell.js prüft, dass die Liste stimmt).
// Bewusst NICHT im SHELL: add.html (Freundes-Seite des I3-Freunde-Links). Sie wird von Freunden
// ohne App geöffnet und braucht ohnehin Netz (Supabase); wird sie hier im Scope geladen, landet sie
// nur über den normalen Laufzeit-Cache unten im Cache (RC-01).
const SHELL = [
  "./",
  "./data/ingredients.json",
  "./data/longevity-daily-texts.json",
  "./data/longevity-daily.json",
  "./data/longevity.json",
  "./data/rezepte.snapshot.en.json",
  "./data/rezepte.snapshot.json",
  "./icon-192.png",
  "./icon-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./src/ai/client.js",
  "./src/ai/errorText.js",
  "./src/ai/gate.js",
  "./src/ai/languages.js",
  "./src/ai/models.js",
  "./src/ai/parse.js",
  "./src/ai/promptOptions.js",
  "./src/ai/prompts.js",
  "./src/ai/shareText.js",
  "./src/ai/usage.js",
  "./src/app.js",
  "./src/data/catalog.js",
  "./src/data/cookedToday.js",
  "./src/data/db.js",
  "./src/data/decideSync.js",
  "./src/data/derive.js",
  "./src/data/drive.js",
  "./src/data/englishStarters.js",
  "./src/data/foodGroup.js",
  "./src/data/friendInbox.js",
  "./src/data/household.js",
  "./src/data/ingredientLine.js",
  "./src/data/ingredientMatch.js",
  "./src/data/ingredients.js",
  "./src/data/items.js",
  "./src/data/lager.js",
  "./src/data/listFile.js",
  "./src/data/listSync.js",
  "./src/data/mealLog.js",
  "./src/data/mealStore.js",
  "./src/data/migrate.js",
  "./src/data/moveFile.js",
  "./src/data/nutrition.js",
  "./src/data/nutritionGoal.js",
  "./src/data/recipeExport.js",
  "./src/data/recipeImport.js",
  "./src/data/recipeMerge.js",
  "./src/data/schema.js",
  "./src/data/settings.js",
  "./src/data/supabase.js",
  "./src/data/sync.js",
  "./src/data/syncCore.js",
  "./src/data/syncRules.js",
  "./src/data/taste.js",
  "./src/data/units.js",
  "./src/data/windows.js",
  "./src/features/assistant/assistant.js",
  "./src/features/capture/capture.js",
  "./src/features/capture/draftStore.js",
  "./src/features/capture/parse.js",
  "./src/features/capture/photoInbox.js",
  "./src/features/capture/photoQueue.js",
  "./src/features/capture/photoStore.js",
  "./src/features/capture/photos.js",
  "./src/features/capture/review.js",
  "./src/features/cookbook/cookbook.js",
  "./src/features/cookbook/cooked.js",
  "./src/features/cookbook/cooknow.js",
  "./src/features/cookbook/detail.js",
  "./src/features/cookbook/export.js",
  "./src/features/cookbook/filter.js",
  "./src/features/cookbook/form.js",
  "./src/features/cookbook/importFile.js",
  "./src/features/cookbook/unfinished.js",
  "./src/features/cooking/chips.js",
  "./src/features/cooking/cooking.js",
  "./src/features/cooking/portions.js",
  "./src/features/cooking/timers.js",
  "./src/features/cooking/wake.js",
  "./src/features/feedback/feedback.js",
  "./src/features/feedback/logic.js",
  "./src/features/guide/guide.js",
  "./src/features/lager/fresh.js",
  "./src/features/lager/lager.js",
  "./src/features/lager/logic.js",
  "./src/features/lager/usedUp.js",
  "./src/features/longevity/balance.js",
  "./src/features/longevity/daily.js",
  "./src/features/longevity/logic.js",
  "./src/features/longevity/longevity.js",
  "./src/features/longevity/parts.js",
  "./src/features/menu.js",
  "./src/features/onboarding/tour-steps.js",
  "./src/features/planner/deck.js",
  "./src/features/planner/ideas.js",
  "./src/features/planner/logic.js",
  "./src/features/planner/planner.js",
  "./src/features/settings/aiSettings.js",
  "./src/features/settings/household.js",
  "./src/features/settings/move.js",
  "./src/features/settings/settings.js",
  "./src/features/shopping/friendMerge.js",
  "./src/features/shopping/listMerge.js",
  "./src/features/shopping/logic.js",
  "./src/features/shopping/shopping.js",
  "./src/i18n.js",
  "./src/router.js",
  "./src/store.js",
  "./src/ui/dialog.js",
  "./src/ui/helpers.js",
  "./src/ui/ingredientRows.js",
  "./src/ui/sheet.js",
  "./src/ui/spendNotice.js",
  "./src/ui/tabbar.js",
  "./src/ui/tabs.js",
  "./src/ui/tour.js",
  "./src/ui/tourLogic.js",
  "./src/version.js",
  "./styles/app.css",
  "./styles/base.css",
  "./styles/tokens.css",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

// Bei der Aktivierung gelöschte Caches der Vorgänger. Ein Worker bis v2.16 kann seinen noch kurz
// danach wieder anlegen (s. o., 2.) — beim nächsten Öffnen wird er erneut entfernt. Nur diese
// Namen, nie „alles außer CACHE“: sonst träfe es den Cache eines gerade installierenden Nachfolgers.
let retired = [];

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => { retired = keys.filter((k) => k.startsWith("koch-v2") && k !== CACHE); return Promise.all(retired.map((k) => caches.delete(k))); })
      .then(() => self.clients.claim())
  );
});

/** Nur aus dem eigenen Cache — nie aus dem eines anderen Builds. */
const fromCache = (req) => caches.match(req, { cacheName: CACHE });

/** In den eigenen Cache legen — aber nur, solange es ihn gibt: ein abgelöster Worker legt den
 *  Cache, den sein Nachfolger gerade gelöscht hat, nicht wieder an. */
const store = (req, res) =>
  caches.has(CACHE).then((ok) => ok && caches.open(CACHE).then((c) => c.put(req, res))).catch(() => {});

/** Aus dem Netz holen und ablegen — innerhalb der Lebenszeit des Events (waitUntil), damit der
 *  Browser einen Nachfolger erst aktiviert, wenn das Schreiben durch ist. */
const fetchAndStore = (e, req, keep = (res) => res.ok) =>
  fetch(req).then((res) => {
    if (keep(res)) e.waitUntil(store(req, res.clone()));
    return res;
  });

// Foto über das Teilen-Menü (manifest share_target, US-13): der Browser schickt ein POST an diese Adresse.
// GitHub Pages kann kein POST annehmen, also nimmt es der Worker an: Fotos in einen eigenen Cache legen
// (nicht „koch-v2…“, sonst löschte ihn die Aktivierung) und die Erfassung öffnen, die sie dort abholt.
const inApp = (path) => new URL(path, self.location.href).href;
const SHARE_CACHE = "citchen-shared-photos"; // = features/capture/photoInbox.js
const SHARE_MAX = 81; // MAX_PHOTOS + 1: die App merkt noch, dass es zu viele waren

async function receiveShare(req) {
  await caches.delete(SHARE_CACHE);
  try {
    const photos = (await req.formData()).getAll("photos").filter((f) => typeof f !== "string" && f.type.startsWith("image/")).slice(0, SHARE_MAX);
    const cache = await caches.open(SHARE_CACHE);
    for (const [i, f] of photos.entries()) await cache.put(`./shared-photo/${i}`, new Response(f, { headers: { "content-type": f.type } }));
  } catch (err) {
    await caches.delete(SHARE_CACHE); // z. B. Speicher voll: lieber keines als ein halber Stapel, die App meldet es
  }
  return Response.redirect(inApp("./#/capture/shared"), 303);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method === "POST" && req.url === inApp("./share-photo")) {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Auth & Drive: immer live, nie cachen.
  if (url.hostname === "accounts.google.com" || url.hostname.endsWith("googleapis.com")) {
    // Ausnahme: Fonts-CSS kommt von fonts.googleapis.com → cachen erlaubt.
    if (url.hostname !== "fonts.googleapis.com") return;
  }

  // Fonts: cache-first (offline-Typo); auch opake Antworten (Stylesheet ohne CORS) ablegen.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(fromCache(req).then((hit) => hit || fetchAndStore(e, req, (res) => res.ok || res.type === "opaque")));
    return;
  }

  // Nur eigener Scope ab hier
  if (url.origin !== location.origin) return;

  const isHTML = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("index.html");

  if (isHTML) {
    // Überbleibsel alter Caches wegräumen — nicht während ein Update installiert.
    if (retired.length && !self.registration.installing && !self.registration.waiting) {
      e.waitUntil(Promise.all(retired.map((k) => caches.delete(k))).catch(() => {}));
    }
    // Network-first: immer den neuesten Build holen, Cache nur offline.
    e.respondWith(
      fetchAndStore(e, req).catch(() => fromCache(req).then((r) => r || fromCache("./index.html")))
    );
  } else {
    // Assets: cache-first aus dem eigenen Cache. Neue Versionen bringt allein der nächste Worker
    // (s. o.); nicht Vorgecachtes (z. B. add.html-Ressourcen) wird beim ersten Abruf abgelegt.
    e.respondWith(fromCache(req).then((hit) => hit || fetchAndStore(e, req)));
  }
});
