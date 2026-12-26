// photos.js — Foto-Karte der Erfassung: ein Foto oder ein ganzer Stapel Kochbuchseiten.
// Jede Rezept-Gruppe ist ein eigener KI-Aufruf, nacheinander. Gelesene Entwürfe liegen sofort in
// IndexedDB (kv "captureDrafts"): abbrechen, Ansicht wechseln oder App schließen verliert nichts Bezahltes.

import * as db from "../../data/db.js";
import { getStaples } from "../../data/settings.js";
import { parsePhotos } from "./parse.js";
import { groupPhotos, remainingPhotos, estimateCost, stopsQueue, MAX_PHOTOS } from "./photoQueue.js";
import { takeHandedOver, takeShared } from "./photoInbox.js";
import { createReview, held } from "./review.js";
import { openForm } from "../cookbook/form.js";
import { compressImage, pickPhotos, esc } from "../../ui/helpers.js";
import { t } from "../../i18n.js";

const DRAFTS_KEY = "captureDrafts";

// Modulweit, damit ein Aufruf, der nach dem Verlassen der Ansicht fertig wird, seinen Entwurf noch ablegt.
let drafts = null;
let activeReview = null;
let kept = []; // noch nicht gelesene Fotos beim Verlassen der Ansicht (z. B. um den KI-Schlüssel einzutragen)

async function loadDrafts() {
  if (!drafts) {
    const stored = await db.kvGet(DRAFTS_KEY, []).catch(() => []);
    if (!drafts) drafts = (Array.isArray(stored) ? stored : []).filter((r) => r && r.name && Array.isArray(r.ingredients) && Array.isArray(r.steps));
  }
  return drafts;
}
const saveDrafts = () => db.kvSet(DRAFTS_KEY, drafts).catch((e) => console.warn("Entwürfe nicht gesichert:", e));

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
  let photos = kept;    // { file, thumb (Object-URL), joined, failed? }
  let stopped = false;
  let gone = false;

  const review = createReview(card.querySelector("#cap-photo-review"), {
    prefix: "photo", keepRest: true, say: (html) => ui.say(slot, html), onChange: saveDrafts,
  });
  activeReview = review;
  loadDrafts().then((d) => { if (!gone) review.show(d); });

  function setPhotos(next) {
    for (const p of photos) if (!next.some((n) => n.thumb === p.thumb)) URL.revokeObjectURL(p.thumb);
    photos = next;
    paint();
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
      };
    });
    runBtn.textContent = t("capture.photos.run", { n: photos.length, usd: estimateCost(groups).toFixed(2) });
  }

  /** Neue Fotos hinten anhängen: die Kamera liefert immer nur eines, ein Rezept hat oft mehrere Seiten.
   *  Vorschaubilder klein rechnen: 80 Fotos in voller Größe sprengen den Speicher eines Handys. */
  async function pick(files) {
    // Was die KI nicht lesen konnte, ersetzt die neue Auswahl: sonst bezahlt man es beim nächsten Versuch mit.
    const keep = () => photos.filter((p) => !p.failed);
    const room = MAX_PHOTOS - keep().length;
    const list = files.slice(0, room);
    const next = [];
    let unreadable = 0;
    ui.lock(true);
    for (const [i, file] of list.entries()) {
      if (list.length > 1) ui.say(slot, esc(t("capture.photos.loading", { i: i + 1, n: list.length })));
      try { next.push({ file, thumb: URL.createObjectURL(await compressImage(file, list.length > 1 ? 240 : 900, 0.7)), joined: false }); }
      catch (e) { unreadable++; }
      if (gone) break;
    }
    ui.lock(false);
    if (gone) { next.forEach((p) => URL.revokeObjectURL(p.thumb)); return; }
    setPhotos([...keep(), ...next]);
    ui.say(slot, unreadable ? "⚠️ " + esc(t("capture.err.badPhoto"))
      : files.length > room ? esc(t("capture.photos.max", { n: MAX_PHOTOS })) : "");
  }

  card.querySelector("#cap-camera").onclick = () => pickPhotos(pick, { camera: true });
  card.querySelector("#cap-photo").onclick = () => pickPhotos(pick);
  clearBtn.onclick = () => { setPhotos([]); ui.say(slot, ""); };

  /** Fotos vom „+“-Formular oder aus dem Teilen-Menü: gleich gewählt zeigen, gelesen wird erst auf Knopfdruck. */
  async function receive() {
    const files = takeHandedOver();
    if (shared) {
      history.replaceState(null, "", "#/capture"); // Neuladen fragt nicht noch einmal nach geteilten Fotos
      files.push(...await takeShared());
      if (gone) return;
      if (!files.length) { ui.say(slot, "⚠️ " + esc(t("capture.photos.shareFailed"))); return; }
    }
    if (!files.length) return;
    await pick(files);
    if (!gone) card.scrollIntoView({ block: "start" });
  }
  kept = [];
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
    ui.lock(true);
    if (many) {
      stopBtn.style.display = ""; stopBtn.disabled = false; stopBtn.textContent = t("capture.photos.stop");
      // Bildschirm an lassen: geht das Handy in den Ruhezustand, brechen laufende Aufrufe ab.
      try { if ("wakeLock" in navigator) wake = await navigator.wakeLock.request("screen"); } catch (e) { /* egal */ }
    }
    try {
      const [staples] = await Promise.all([getStaples().catch(() => []), loadDrafts()]);
      for (const group of groups) {
        if (stopped) break;
        ui.showBusy(slot, many ? t("capture.photos.progress", { i: done + 1, n: groups.length }) : t("capture.reading"), many ? t("capture.photos.keepOpen") : "");
        try {
          const recipes = await parsePhotos({ blobs: group.map((p) => p.file), book, staples });
          read += recipes.length;
          if (!many && recipes.length === 1) single = recipes[0];
          drafts.push(...recipes);
          await saveDrafts();
          if (activeReview) activeReview.refresh();
          done++;
        } catch (e) {
          lastError = e;
          if (stopsQueue(e)) break; // Rest bleibt gewählt
          failed.push(group.map((p) => ({ ...p, failed: true })));
          done++;
        }
      }
    } finally {
      try { if (wake) wake.release(); } catch (e) { /* egal */ }
      ui.lock(false);
      stopBtn.style.display = "none";
    }
    if (gone) return;
    setPhotos(remainingPhotos(groups, done, failed));
    const msg = [];
    if (read) msg.push(single ? "✓ " + t("capture.gotRecipe") : t("capture.photos.doneN", { n: read }));
    if (lastError) msg.push(ui.errorHtml(lastError));
    if (many && photos.length) msg.push(esc(t("capture.photos.leftN", { n: photos.length })));
    ui.say(slot, msg.join("<br>"));
    // Ein Foto, ein Rezept: direkt ins Prüf-Formular. Bis zum Speichern bleibt es auch als Entwurf liegen.
    if (single) openForm(single, {
      draft: true,
      onSaving: (on) => { held[on ? "add" : "delete"](single); if (activeReview) activeReview.refresh(); },
      onStored: () => {
        const at = drafts.indexOf(single);
        if (at >= 0) drafts.splice(at, 1);
        if (activeReview) activeReview.refresh();
        return saveDrafts();
      },
    });
  };

  return () => {
    gone = true;
    stopped = true;
    if (activeReview === review) activeReview = null;
    // Kamerafotos liegen oft nicht in der Galerie. Während eines Laufs nicht: der ist noch dran.
    if (ui.isRunning()) photos.forEach((p) => URL.revokeObjectURL(p.thumb));
    else kept = photos;
  };
}
