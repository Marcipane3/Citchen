// unfinished.js — angefangene Rezept-Formulare (#281). Lädt die App neu, während eines offen ist (Foto geteilt,
// Handy beendet sie im Hintergrund), wäre das Getippte weg. Das Formular legt seinen Stand hier ab, sobald die App in
// den Hintergrund geht, und nimmt ihn beim Schließen zurück. Die Erfassung bietet Übriggebliebenes zum Weitermachen an.
// Eintrag: { id, owner (Fenster), editId?, from?, opened, fields, picks } — editId: bearbeitetes Rezept · from: Entwurf als JSON · opened: Stand beim Öffnen.

import { WINDOW_ID, otherWindows } from "../../data/windows.js";

const FORMS_KEY = "kochv2_forms";
const MAX = 5;

export function listUnfinished() {
  try {
    const list = JSON.parse(localStorage.getItem(FORMS_KEY) || "[]");
    return (Array.isArray(list) ? list : []).filter((x) => x && x.id && x.fields && x.opened);
  } catch (e) { return []; }
}

function write(list) {
  try {
    if (list.length) localStorage.setItem(FORMS_KEY, JSON.stringify(list.slice(-MAX)));
    else localStorage.removeItem(FORMS_KEY);
  } catch (e) { /* privater Modus, voll: dann ohne Sicherung */ }
}

export const putUnfinished = (entry) => write([...listUnfinished().filter((x) => x.id !== entry.id), { ...entry, owner: WINDOW_ID }]);

/** Übriggebliebene: ohne die Formulare, die in einem anderen Fenster gerade offen sind (#282). */
export async function listAbandoned() {
  const others = await otherWindows();
  return listUnfinished().filter((x) => !others.has(x.owner));
}

export function dropUnfinished(id) {
  const list = listUnfinished();
  if (list.some((x) => x.id === id)) write(list.filter((x) => x.id !== id));
}
