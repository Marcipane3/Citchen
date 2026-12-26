// windows.js — welche App-Fenster gerade offen sind (#282: Tab und installierte App, oder zwei Tabs). Jedes Fenster
// hält einen Web Lock mit seiner Kennung; der Browser gibt ihn frei, sobald es geschlossen oder neu geladen wird.
// Ohne Web Locks (alte Browser) gilt kein anderes Fenster als offen.

const PREFIX = "citchen-window-";

/** Zufällige Kennung. `randomUUID` fehlt in Safari vor 15.4 und ohne HTTPS; beim Start darf das nicht werfen. */
export const newId = () => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const WINDOW_ID = newId();

/** Einmal beim Start. */
export function holdWindow() {
  try { navigator.locks.request(PREFIX + WINDOW_ID, () => new Promise(() => {})).catch(() => {}); } catch (e) { /* kein Web Locks */ }
}

/** Kennungen der ANDEREN offenen Fenster. */
export async function otherWindows() {
  try {
    const { held } = await navigator.locks.query();
    return new Set(held.filter((l) => l.name.startsWith(PREFIX)).map((l) => l.name.slice(PREFIX.length)).filter((id) => id !== WINDOW_ID));
  } catch (e) { return new Set(); }
}

/** fn läuft, während kein anderes Fenster dasselbe `name` ausführt. */
export function exclusive(name, fn) {
  return globalThis.navigator?.locks ? navigator.locks.request("citchen-" + name, fn) : fn();
}
