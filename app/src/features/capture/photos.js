// photos.js — Foto-Karte der Erfassung: ein Foto oder ein ganzer Stapel Kochbuchseiten.
// Jede Rezept-Gruppe ist ein eigener KI-Aufruf, nacheinander. Gelesene Entwürfe liegen sofort in
// IndexedDB (kv "captureDrafts"): abbrechen, Ansicht wechseln oder App schließen verliert nichts Bezahltes.

import { exclusive, newId } from "../../data/windows.js";
import { getStaples, getAiLanguage } from "../../data/settings.js";
import { parsePhotos } from "./parse.js";
import { groupPhotos, remainingPhotos, estimateCost, stopsQueue, MAX_PHOTOS } from "./photoQueue.js";
import { handOver, takeHandedOver, takeShared } from "./photoInbox.js";
import { createDraftStore, draftId } from "./draftStore.js";
import { savePicked, loadPicked } from "./photoStore.js";
import { createReview, held } from "./review.js";
import { openForm } from "../cookbook/form.js";
import { compressImage, pickPhotos, esc } from "../../ui/helpers.js";
import { t } from "../../i18n.js";

// Modulweit, damit ein Aufruf, der nach dem Verlassen der Ansicht fertig wird, seinen Entwurf noch ablegt.
let activeReview = null;
let kept = { book: "", photos: [] }; // noch nicht gelesene Fotos beim Verlassen der Ansicht (z. B. um den KI-Schlüssel einzutragen)
let restored = false;  // gesicherte Fotos von vor dem Neuladen schon geholt? (#281)
let activeView = null; // offene Ansicht: { book(), unread(), giveBack(photos, book), collect(), warn() }
const runs = new Set(); // laufende Lese-Vorgänge: { rest } — was davon noch nicht gelesen ist

// Gelesen, aber der Entwurf ließ sich nicht speichern (Handy voll, #291): er steht nur auf dem Bildschirm. Die Fotos bleiben
// gesichert, aber nicht gewählt (sonst bezahlt man sie zweimal); schließt die App, kommen sie beim nächsten Öffnen zurück.
let unstored = []; // je Lese-Vorgang { photos, ids: Kennungen seiner Entwürfe }
const unstoredPhotos = () => unstored.flatMap((u) => u.photos);

/** Alles sichern, was noch gebraucht wird: laufende Vorgänge (auch aus einer verlassenen Ansicht), #291 und die Auswahl. */
const saveAll = () => savePicked({
  book: activeView ? activeView.book() : kept.book,
  photos: [...[...runs].flatMap((r) => r.rest), ...unstoredPhotos(), ...(activeView ? activeView.unread() : kept.photos)],
});

// Andere offene Fenster (#282): Bescheid geben, wenn sich die Entwürfe hier ändern, und nachladen, wenn sie es dort tun.
const channel = typeof document !== "undefined" && "BroadcastChannel" in globalThis ? new BroadcastChannel("citchen-drafts") : null;
const { list: drafts, sync: syncDrafts } = createDraftStore({
  onRemote: () => { if (activeReview) activeReview.refresh(); },
  tell: () => channel && channel.postMessage("changed"),
});
/** Entwürfe speichern → true, wenn sie auf dem Gerät liegen. Erst dann gehen ihre Fotos aus `unstored`, oder wenn sie
 *  nicht mehr in der Liste sind (ins Kochbuch gespeichert oder verworfen). */
async function saveDrafts() {
  const ok = await syncDrafts();
  const left = new Set(drafts.map(draftId));
  const keep = ok ? [] : unstored.filter((u) => u.ids.some((id) => left.has(id)));
  if (keep.length < unstored.length) {
    unstored = keep;
    if (activeView) activeView.warn();
    await saveAll();
  }
  return ok;
}
if (channel) channel.onmessage = () => saveDrafts();
// Wer in den Einstellungen Platz geschaffen hat und zurückkommt, muss nichts weiter tun.
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (!document.hidden && unstored.length) saveDrafts(); });
const loadDrafts = () => saveDrafts().then(() => drafts);

/** Einen Entwurf speichern, ein Fenster nach dem anderen (#282). false = er ist nicht mehr da.
 *  Die Sperre gilt bis zum lokalen Speichern (das hinter einem laufenden Abgleich warten kann), nicht für den eigenen Abgleich. */
const claimDraft = (r, start) => new Promise((ok, fail) => {
  exclusive("drafts", async () => {
    await saveDrafts();
    if (!drafts.includes(r)) { ok(false); return; }
    await new Promise((stored) => { start(stored).then(() => ok(true), fail).finally(stored); });
  }).catch(fail);
});

/** Hooks fürs Formular, solange `draft` noch in der Liste liegt: beim Speichern sperren, danach herausnehmen. */
function hooksFor(draft) {
  return {
    claim: (start) => claimDraft(draft, start),
    onSaving: (on) => { held[on ? "add" : "delete"](draft); if (activeReview) activeReview.refresh(); },
    onStored: () => {
      const at = drafts.indexOf(draft);
      if (at >= 0) drafts.splice(at, 1);
      if (activeReview) activeReview.refresh();
      return saveDrafts();
    },
  };
}

/** #281: dieselben Hooks für ein fortgesetztes Formular; json = der Entwurf, wie er beim Öffnen war. Sonst {}. */
export async function draftHooks(json) {
  const draft = json && (await loadDrafts()).find((d) => JSON.stringify(d) === json);
  return draft ? hooksFor(draft) : {};
}

export function photoCardHtml() {
  return `
      <div class="card set-card" id="card-photo">
        <h3>${t("capture.photoHeading")}</h3>
        <div class="photo-from">
          <button class="photo-add ai-run" id="cap-camera">${t("capture.photos.camera")}</button>
          <button class="photo-add ai-run" id="cap-photo">${t("capture.photos.gallery")}</button>
        </div>
        <div id="cap-preview"></div>
        <button class="btn-sec ai-run" id="cap-photo-clear" style="width:100%;margin-top:10px;display:none">${t("capture.photos.clear")}</button>
        <label for="cap-book" class="set-label">${t("capture.photos.bookLabel")}</label>
        <input class="f" id="cap-book" maxlength="120" autocomplete="off" placeholder="${esc(t("capture.photos.bookPh"))}" />
        <p class="set-note" style="margin-top:6px">${t("capture.photos.bookNote")}</p>
        <button class="btn-primary ai-run" id="cap-photo-analyze" style="width:100%;margin-top:10px;display:none"></button>
        <button class="btn-sec" id="cap-photo-stop" style="width:100%;margin-top:10px;display:none">${t("capture.photos.stop")}</button>
        <div class="cap-slot" aria-live="polite"></div>
        <p class="set-note cap-msg" id="cap-unstored" role="status"></p>
        <div id="cap-photo-review"></div>
      </div>`;
}

/**
 * ui: { say(slot, html), showBusy(slot, text), requireKey(slot), lock(on), isRunning(), errorHtml(e) } aus capture.js.
 * Gibt eine Aufräum-Funktion zurück (Ansicht verlassen → Lauf hält nach dem aktuellen Foto an).
 */
export function wirePhotos(container, ui, { shared = false } = {}) {
  const card = container.querySelector("#card-photo");
  const slot = card.querySelector(".cap-slot");
  const preview = card.querySelector("#cap-preview");
  const bookInput = card.querySelector("#cap-book");
  const runBtn = card.querySelector("#cap-photo-analyze");
  const stopBtn = card.querySelector("#cap-photo-stop");
  const clearBtn = card.querySelector("#cap-photo-clear");
  let photos = kept.photos; // { id, file, thumb (Object-URL), joined, failed? }
  let reading = false;
  let late = [];        // kam zurück, während hier gelesen wird
  let stopped = false;
  let gone = false;

  const review = createReview(card.querySelector("#cap-photo-review"), {
    prefix: "photo", keepRest: true, say: (html) => ui.say(slot, html), onChange: saveDrafts,
    claim: claimDraft,
  });
  activeReview = review;
  loadDrafts().then((d) => { if (!gone) review.show(d); });

  function setPhotos(next) {
    for (const p of photos) if (!next.some((n) => n.thumb === p.thumb)) URL.revokeObjectURL(p.thumb);
    photos = next;
    paint();
    saveAll();
  }

  function paint() {
    runBtn.style.display = clearBtn.style.display = photos.length ? "" : "none";
    if (!photos.length) { preview.innerHTML = ""; return; }
    if (photos.length === 1) {
      preview.innerHTML = `<img class="cap-thumb" src="${photos[0].thumb}" alt="">`;
      runBtn.textContent = t("capture.analyze");
      return;
    }
    const groups = groupPhotos(photos);
    preview.innerHTML = `
      <p class="set-note" style="margin-top:10px">${t("capture.photos.joinNote", { n: photos.length })}</p>
      <div class="cap-pages">${photos.map((p, i) => `
        <button type="button" class="cap-page ${p.joined ? "joined" : ""}" data-i="${i}" ${i ? `aria-pressed="${!!p.joined}" aria-label="${esc(t("capture.photos.joinAria", { n: i + 1 }))}"` : "disabled"}>
          <img src="${p.thumb}" alt=""><span class="cap-page-n">${p.joined ? "🔗 " : ""}${i + 1}</span>
        </button>`).join("")}</div>`;
    preview.querySelectorAll(".cap-page:not([disabled])").forEach((b) => {
      b.onclick = () => {
        if (ui.isRunning()) return;
        photos[+b.dataset.i].joined = !photos[+b.dataset.i].joined;
        paint();
        saveAll();
      };
    });
    runBtn.textContent = t("capture.photos.run", { n: photos.length, usd: estimateCost(groups).toFixed(2) });
  }

  /** Neue Fotos hinten anhängen: die Kamera liefert immer nur eines, ein Rezept hat oft mehrere Seiten.
   *  Vorschaubilder klein rechnen: 80 Fotos in voller Größe sprengen den Speicher eines Handys. */
  const pick = (files) => add(files.map((file) => ({ file, joined: false })));

  /** restoring: gesicherte Fotos zurückholen — die ersetzen nichts. false = Ansicht inzwischen verlassen. */
  async function add(files, { restoring = false } = {}) {
    // Was die KI nicht lesen konnte, ersetzt die neue Auswahl: sonst bezahlt man es beim nächsten Versuch mit.
    const keep = () => photos.filter((p) => restoring || !p.failed);
    const room = Math.max(0, MAX_PHOTOS - keep().length - unstoredPhotos().length);
    const list = files.slice(0, room);
    const next = [];
    let unreadable = 0;
    ui.lock(true);
    for (const [i, item] of list.entries()) {
      if (list.length > 1) ui.say(slot, esc(t("capture.photos.loading", { i: i + 1, n: list.length })));
      try { next.push({ id: newId(), ...item, thumb: URL.createObjectURL(await compressImage(item.file, list.length > 1 ? 240 : 900, 0.7)) }); }
      catch (e) { unreadable++; }
      if (gone) break;
    }
    ui.lock(false);
    if (gone) { next.forEach((p) => URL.revokeObjectURL(p.thumb)); return false; }
    setPhotos([...keep(), ...next]);
    ui.say(slot, unreadable ? "⚠️ " + esc(t("capture.err.badPhoto"))
      : files.length > room ? esc(t("capture.photos.max", { n: MAX_PHOTOS })) : "");
    return true;
  }

  card.querySelector("#cap-camera").onclick = () => pickPhotos(pick, { camera: true });
  card.querySelector("#cap-photo").onclick = () => pickPhotos(pick);
  clearBtn.onclick = () => { setPhotos([]); ui.say(slot, ""); };
  bookInput.oninput = () => { if (photos.length) saveAll(); };

  /** Ansicht verlassen, bevor die Fotos da waren: an die offene weitergeben, sonst an die nächste. */
  function passOn(files) {
    handOver(files);
    if (activeView) activeView.collect();
  }

  /** Beim Öffnen: gesicherte Fotos von vor einem Neuladen, dann die vom „+“-Formular oder aus dem Teilen-Menü.
   *  Gleich gewählt zeigen, gelesen wird erst auf Knopfdruck. */
  async function receive() {
    const files = takeHandedOver();
    if (shared) history.replaceState(null, "", "#/capture"); // Neuladen fragt nicht noch einmal nach geteilten Fotos
    if (!restored) {
      ui.lock(true);
      const old = await loadPicked();
      ui.lock(false);
      if (!gone && old.photos.length) {
        bookInput.value ||= old.book;
        await add(old.photos, { restoring: true });
      }
      if (!gone) restored = true;
    }
    if (shared) files.push(...await takeShared());
    if (gone) { passOn(files); return; }
    if (shared && !files.length) { ui.say(slot, "⚠️ " + esc(t("capture.photos.shareFailed"))); return; }
    if (!files.length) return;
    if (!await pick(files)) { passOn(files); return; }
    // Steht oben „Noch nicht gespeichert“ (#281), soll man auch das sehen.
    if (container.querySelector("#cap-unfinished").hidden) card.scrollIntoView({ block: "start" });
  }
  if (photos.length) bookInput.value = kept.book;
  kept = { book: "", photos: [] };
  const view = {
    /** Rest eines Laufs aus der vorigen Ansicht. */
    giveBack(list, book) {
      if (list.length) bookInput.value ||= book;
      if (reading) late.push(...list); else setPhotos([...list, ...photos]);
    },
    book: () => bookInput.value,
    unread: () => (reading ? late : photos), // was gerade gelesen wird, steht in `runs`
    collect() { if (!ui.isRunning()) pick(takeHandedOver()); },
    warn() { card.querySelector("#cap-unstored").textContent = unstored.length ? "⚠️ " + t("capture.photos.notStored") : ""; },
  };
  activeView = view;
  view.warn();
  paint();
  receive();

  stopBtn.onclick = () => {
    stopped = true;
    stopBtn.disabled = true;
    stopBtn.textContent = t("capture.photos.stopping");
  };

  runBtn.onclick = async () => {
    if (ui.isRunning() || !photos.length || !ui.requireKey(slot)) return;
    const groups = groupPhotos(photos);
    const many = groups.length > 1;
    const book = bookInput.value;
    const failed = [];
    let done = 0, read = 0, lastError = null, single = null, wake = null;
    stopped = false;
    reading = true;
    const run = { rest: remainingPhotos(groups, 0) };
    runs.add(run);
    ui.lock(true);
    if (many) {
      stopBtn.style.display = ""; stopBtn.disabled = false; stopBtn.textContent = t("capture.photos.stop");
      // Bildschirm an lassen: geht das Handy in den Ruhezustand, brechen laufende Aufrufe ab.
      try { if ("wakeLock" in navigator) wake = await navigator.wakeLock.request("screen"); } catch (e) { /* egal */ }
    }
    try {
      const [staples, language] = await Promise.all([getStaples().catch(() => []), getAiLanguage().catch(() => undefined), loadDrafts()]);
      for (const group of groups) {
        if (stopped || unstored.length) break; // #291: Handy voll — nichts mehr bezahlen, was nur auf dem Bildschirm läge
        ui.showBusy(slot, many ? t("capture.photos.progress", { i: done + 1, n: groups.length }) : t("capture.reading"), many ? t("capture.photos.keepOpen") : "");
        try {
          const recipes = await parsePhotos({ blobs: group.map((p) => p.file), book, staples, language });
          read += recipes.length;
          if (!many && recipes.length === 1) single = recipes[0];
          drafts.push(...recipes);
          if (!await saveDrafts() && recipes.some((r) => drafts.includes(r))) {
            unstored.push({ photos: group.map((p) => ({ ...p, failed: false })), ids: recipes.map(draftId) });
            if (activeView) activeView.warn();
          }
          if (activeReview) activeReview.refresh();
          done++;
        } catch (e) {
          lastError = e;
          if (stopsQueue(e)) break; // Rest bleibt gewählt
          failed.push(group.map((p) => ({ ...p, failed: true })));
          done++;
        }
        run.rest = remainingPhotos(groups, done, failed);
        await saveAll(); // lädt die App jetzt neu, wird nichts zweimal bezahlt
      }
    } finally {
      try { if (wake) wake.release(); } catch (e) { /* egal */ }
      ui.lock(false);
      stopBtn.style.display = "none";
    }
    reading = false;
    runs.delete(run);
    const rest = [...late, ...remainingPhotos(groups, done, failed)];
    late = [];
    if (gone) {
      for (const p of photos) if (!rest.some((n) => n.thumb === p.thumb)) URL.revokeObjectURL(p.thumb);
      if (activeView) activeView.giveBack(rest, book);
      else { kept = { book: kept.book || book, photos: [...rest, ...kept.photos] }; saveAll(); }
      return;
    }
    setPhotos(rest);
    const msg = [];
    if (read) msg.push(single ? "✓ " + t("capture.gotRecipe") : t("capture.photos.doneN", { n: read }));
    if (lastError) msg.push(ui.errorHtml(lastError));
    if (many && photos.length) msg.push(esc(t("capture.photos.leftN", { n: photos.length })));
    ui.say(slot, msg.join("<br>"));
    // Ein Foto, ein Rezept: direkt ins Prüf-Formular. Bis zum Speichern bleibt es auch als Entwurf liegen.
    // Nicht gespeichert (#291): Liste und Hinweis zeigen, statt sie mit dem Formular zu verdecken.
    if (single && !unstored.length) openForm(single, { draft: true, ...hooksFor(single) });
  };

  return () => {
    gone = true;
    stopped = true;
    if (activeReview === review) activeReview = null;
    if (activeView === view) activeView = null;
    kept = { book: bookInput.value, photos: reading ? [] : photos }; // sonst gibt der Lauf am Ende den Rest zurück
  };
}
