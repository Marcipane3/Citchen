// drive.js — Google-Auth (GIS) + Drive-Datei-I/O. Einzige Stelle mit Google-APIs.
// Regeln (SCHEMA.md / 01_ARCHITECTURE §5):
//  - Scope drive.file, bestehende rezepte.json wird IN PLACE aktualisiert (PATCH).
//  - Bekannte Datei-ID zuerst, Namenssuche als Fallback. NIE Duplikate anlegen,
//    außer es existiert wirklich keine Datei (Erstlauf eines neuen Kontos).
//  - Anmeldung ist OPTIONAL: ohne Token läuft die App rein lokal weiter.

const GOOGLE_CLIENT_ID = "977952120262-lht1tbbinnj8kmehmvqe1dpu5gp7k8d8.apps.googleusercontent.com";
// Google Picker (Partner-Verknüpfung der Einkaufsliste):
//  - APP_ID = Cloud-Projektnummer (= Zahlen-Präfix der Client-ID). PFLICHT für drive.file:
//    nur so darf die App die im Picker gewählte (fremde, geteilte) Datei danach lesen.
//  - API_KEY = Browser-API-Schlüssel mit aktivierter „Google Picker API“ (Google-Doku: Pflicht).
//    Einrichtung: siehe app/docs/SHARING.md. Leer = Picker wird trotzdem versucht.
const GOOGLE_API_KEY = "";
const GOOGLE_APP_ID = "977952120262";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FILE_NAME = "rezepte.json";
export const KNOWN_FILE_ID = "1t6KRviicPspYVj9oFjsUTJ6n8kZLHP1y";
const TOKEN_KEY = "kochv2_token";
const CONNECTED_KEY = "kochv2_connected"; // Gerät war schon mal verbunden → lautlose Erneuerung ok

let TOKEN = null;
let tokenClient = null;
let gisLoaded = null;
const listeners = new Set();

export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) fn(isSignedIn()); }

export function isSignedIn() { return !!TOKEN; }

/* ---------- Token-Persistenz (v1-Parität: kurzlebiges Access-Token + Ablauf) ---------- */

function saveToken(resp) {
  TOKEN = resp.access_token;
  const ttl = (resp.expires_in ? resp.expires_in * 1000 : 3600000) - 60000; // 60s Puffer
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ t: TOKEN, e: Date.now() + ttl }));
    localStorage.setItem(CONNECTED_KEY, "1");
  } catch (e) { /* egal */ }
  emit();
}

function wasConnectedBefore() {
  try { return localStorage.getItem(CONNECTED_KEY) === "1"; } catch (e) { return false; }
}

function loadStoredToken() {
  try {
    const s = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
    if (s && s.t && s.e > Date.now()) { TOKEN = s.t; return true; }
  } catch (e) { /* egal */ }
  return false;
}

export function clearToken() {
  TOKEN = null;
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* egal */ }
  emit();
}

/** Bewusst trennen (Settings): Token weg + keine lautlosen Erneuerungen mehr. */
export function logout() {
  clearToken();
  try { localStorage.removeItem(CONNECTED_KEY); } catch (e) { /* egal */ }
}

/* ---------- GIS laden & initialisieren (offline-sicher) ---------- */

function loadGis() {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((resolve, reject) => {
    if (typeof google !== "undefined" && google.accounts) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisLoaded = null; reject(new Error("Google sign-in could not be loaded (offline?)")); };
    document.head.appendChild(s);
  });
  return gisLoaded;
}

/**
 * Initialisiert Auth. silent=true versucht eine lautlose Token-Erneuerung,
 * wirft aber nie — ohne Netz/Session bleibt die App einfach lokal.
 */
export async function initAuth({ silent = true } = {}) {
  if (loadStoredToken()) { emit(); }
  try {
    await loadGis();
  } catch (e) {
    return isSignedIn(); // offline: gespeichertes Token reicht ggf. noch
  }
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: (resp) => { if (resp && resp.access_token) saveToken(resp); },
      error_callback: () => { /* lautlos: Login-Button bleibt verfügbar */ },
    });
  }
  // Lautlose Erneuerung nur, wenn dieses Gerät schon mal verbunden war —
  // sonst provoziert GIS einen (geblockten) Popup-Versuch bei jedem App-Start.
  if (!TOKEN && silent && wasConnectedBefore()) {
    try { tokenClient.requestAccessToken({ prompt: "" }); } catch (e) { /* egal */ }
  }
  return isSignedIn();
}

/** Expliziter Login (mit Popup) — für den Button. Auflösung über onAuthChange. */
export async function login() {
  await loadGis();
  await initAuth({ silent: false });
  tokenClient.requestAccessToken();
}

/* ---------- Drive REST ---------- */

let stallMs = 60_000;
/** Nur für Tests: nach so vielen ms ohne Antwort gilt eine Anfrage als hängend. */
export function setStallForTest(ms) { stallMs = ms; }
const SLOWEST_UPLOAD = 10; // Bytes je ms (10 KB/s): so viel länger darf ein großer Upload dauern, der Browser meldet keinen Fortschritt
const uploadSize = (body) => (body instanceof FormData ? [...body.values()].reduce((n, v) => n + (v.size ?? v.length), 0) : body ? body.length : 0);

/**
 * Eine Drive-Anfrage; read(antwort, weiter) liest den Inhalt, solange die Anfrage noch überwacht wird.
 * #293: hängt sie (keine Antwort, oder mitten im Laden kommt nichts mehr), wird sie abgebrochen — sonst hielte sie den
 * Abgleich fest, auch den der anderen Fenster. Langsam ist nicht hängend: weiter() startet die Frist neu.
 * patient: ohne Frist, für Fotos: auf sie wartet kein Abgleich, und viele auf einmal stehen an.
 */
async function driveFetch(url, { patient = false, ...opts } = {}, read = () => undefined) {
  if (!TOKEN) throw new DriveError("Nicht angemeldet", 401);
  const stop = new AbortController();
  let timer;
  const watch = (ms = stallMs, again = true) => {
    clearTimeout(timer);
    if (patient) return;
    const due = Date.now() + ms;
    // Viel zu spät dran = das Gerät hat geschlafen; vielleicht liegt die Antwort schon da (#303) → einmal kurz nachwarten.
    timer = setTimeout(() => (again && Date.now() - due > 5_000 ? watch(Math.min(stallMs, 10_000), false) : stop.abort()), ms);
  };
  watch(stallMs + uploadSize(opts.body) / SLOWEST_UPLOAD);
  try {
    const r = await fetch(url, {
      ...opts,
      signal: stop.signal,
      headers: { Authorization: "Bearer " + TOKEN, ...(opts.headers || {}) },
    });
    if (r.status === 401) { clearToken(); throw new DriveError("Token abgelaufen", 401); }
    if (!r.ok) throw new DriveError(`Drive ${r.status}: ${url.split("?")[0]}`, r.status);
    watch();
    return await read(r, watch);
  } catch (e) {
    if (stop.signal.aborted) throw new DriveError("Drive is not responding", 0); // 0 = wie ein Netzfehler
    throw e;
  } finally { clearTimeout(timer); }
}

async function readBlob(r, more) {
  const reader = r.body.getReader(), parts = [];
  for (let c = await reader.read(); !c.done; c = await reader.read()) { more(); parts.push(c.value); }
  return new Blob(parts, { type: r.headers.get("content-type") || "" });
}
const readJson = async (r, more) => JSON.parse(await (await readBlob(r, more)).text());

export class DriveError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

/** Datei-ID ermitteln: bekannte ID prüfen, sonst Namenssuche. null = existiert nicht. */
export async function findFile() {
  try {
    const j = await driveFetch(`https://www.googleapis.com/drive/v3/files/${KNOWN_FILE_ID}?fields=id,name,trashed`, {}, readJson);
    if (j && j.id && !j.trashed) return j.id;
  } catch (e) {
    // Nur 404/403 heißt „gibt es hier nicht“ → Namenssuche. Anmeldung, Netz, Hänger (#293) sind keine fehlende Datei.
    if (e.status !== 404 && e.status !== 403) throw e;
  }
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const j = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=modifiedTime desc`, {}, readJson); // gibt es doch zwei: die, die benutzt wird
  return j.files && j.files.length ? j.files[0].id : null;
}

/** Eigene (von diesem Konto angelegte) Datei per Name finden — NICHT die geteilte eines Partners. */
export async function findOwnFileByName(name) {
  const q = encodeURIComponent(`name='${name}' and trashed=false and 'me' in owners`);
  const j = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)&orderBy=createdTime`, {}, readJson);
  return j.files && j.files.length ? j.files[0].id : null;
}

export async function readFile(id) {
  return driveFetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {}, readJson);
}

/** IN-PLACE-Update — gleiche Datei-ID, niemals neue Datei. */
export async function updateFile(id, contentString) {
  await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: contentString,
  });
}

/** Nur für den echten Erstlauf (keine Datei vorhanden). fileName-Parameter erlaubt
 *  listSync.js, eine eigene Datei (einkaufsliste.json) anzulegen, ohne FILE_NAME zu berühren. */
export async function createFile(contentString, fileName = FILE_NAME) {
  const meta = { name: fileName, mimeType: "application/json" };
  const body = new FormData();
  body.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  body.append("file", new Blob([contentString], { type: "application/json" }));
  const j = await driveFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST", body,
  }, readJson);
  return j.id;
}

/* ---------- Bilddateien (eigene Fotos — Phase 1 nutzt das) ---------- */

const imgCache = new Map(); // fileId -> ObjectURL

export async function uploadImage(blob, name) {
  const meta = { name, mimeType: blob.type || "image/jpeg" };
  const body = new FormData();
  body.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  body.append("file", blob);
  const j = await driveFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST", body, patient: true,
  }, readJson);
  return j.id;
}

export async function deleteFile(id) {
  try {
    await driveFetch(`https://www.googleapis.com/drive/v3/files/${id}`, { method: "DELETE" });
  } catch (e) { /* schon weg? egal */ }
  imgCache.delete(id);
}

export async function imageUrl(fileId) {
  if (imgCache.has(fileId)) return imgCache.get(fileId);
  const url = URL.createObjectURL(await driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, { patient: true }, readBlob));
  imgCache.set(fileId, url);
  return url;
}

/* ---------- Google Picker — Partner-Verknüpfung ---------- */
// Picker-Bibliothek wird lazy geladen (gapi.load einmalig). TOKEN bleibt privat in
// diesem Modul — shopping.js benötigt keinen getToken()-Export (behebt Open Question 2).
// Wenn Picker "developer key invalid" wirft: GOOGLE_API_KEY und GOOGLE_APP_ID oben
// befüllen und die beiden Kommentar-Zeilen in der Builder-Konfiguration einkommentieren.

let pickerLoaded = null;

function loadPickerApi() {
  if (pickerLoaded) return pickerLoaded;
  pickerLoaded = new Promise((resolve, reject) => {
    const ready = () => gapi.load("picker", { callback: resolve, onerror: () => reject(new Error("The Google file picker could not be loaded")) });
    if (typeof gapi !== "undefined" && gapi.load) return ready();
    // Bug bis v2.10: api.js wurde nie geladen → gapi undefined → „Partner verbinden“ tat nichts.
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = ready;
    s.onerror = () => reject(new Error("The Google API could not be loaded (offline?)"));
    document.head.appendChild(s);
  }).catch((e) => { pickerLoaded = null; throw e; });
  return pickerLoaded;
}

/**
 * Öffnet den Google Picker. Zeigt JSON-Dateien „Für mich freigegeben“ zuerst, dann „Meine Ablage“.
 * Rückgabe: Promise, die bei Ladefehler/nicht angemeldet rejected. onFilePicked(fileId, fileName).
 */
export async function openPickerForFile(mimeType, onFilePicked) {
  if (!TOKEN) throw new DriveError("Nicht angemeldet", 401);
  await loadPickerApi();
  const shared = new google.picker.DocsView(google.picker.ViewId.DOCS)
    .setMimeTypes(mimeType).setOwnedByMe(false).setMode(google.picker.DocsViewMode.LIST);
  const mine = new google.picker.DocsView(google.picker.ViewId.DOCS)
    .setMimeTypes(mimeType).setOwnedByMe(true).setMode(google.picker.DocsViewMode.LIST);
  const builder = new google.picker.PickerBuilder()
    .setOAuthToken(TOKEN)
    .setAppId(GOOGLE_APP_ID)
    .addView(shared)
    .addView(mine)
    .setCallback((data) => {
      if (data.action === google.picker.Action.PICKED) {
        const doc = data[google.picker.Response.DOCUMENTS][0];
        onFilePicked(doc[google.picker.Document.ID], doc[google.picker.Document.NAME] || "");
      }
    });
  if (GOOGLE_API_KEY) builder.setDeveloperKey(GOOGLE_API_KEY);
  builder.build().setVisible(true);
}
