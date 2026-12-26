// Tests: Foto-Entwürfe bei zwei offenen Fenstern (#282). Zwei Stores auf demselben gespeicherten Stand.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { createDraftStore } from "../src/features/capture/draftStore.js";

const r = (name, more = {}) => ({ name, ingredients: ["1 Zwiebel"], steps: ["Kochen."], ...more });
function disk(value) {
  const d = { value, fail: false, gate: null };
  d.update = async (key, fn, fallback) => {
    if (d.gate) await d.gate;
    if (d.fail) throw new Error("quota");
    d.value = structuredClone(fn(d.value === undefined ? fallback : structuredClone(d.value)));
    return structuredClone(d.value);
  };
  d.names = () => (d.value || []).map((x) => x.name);
  return d;
}
const names = (s) => s.list.map((x) => x.name);
async function twoWindows(d) {
  const a = createDraftStore({ update: d.update }), b = createDraftStore({ update: d.update });
  await a.sync(); await b.sync();
  return [a, b];
}

test("#282 drafts: both windows read a page, neither draft is lost", async () => {
  const d = disk();
  const [a, b] = await twoWindows(d);
  a.list.push(r("A")); await a.sync();
  b.list.push(r("B")); await b.sync();
  assertDeepEqual(d.names(), ["A", "B"]);
  await a.sync();
  assertDeepEqual(names(a), ["A", "B"]);
});

test("#282 drafts: saved in one window, it does not come back from the other", async () => {
  const d = disk([r("X"), r("Y")]); // Stand bis v3.0-a2: ohne Kennung
  const [a, b] = await twoWindows(d);
  a.list.splice(0, 1); await a.sync();
  b.list.push(r("Z")); await b.sync();
  assertDeepEqual(d.names(), ["Y", "Z"]);
  assertDeepEqual(names(b), ["Y", "Z"]);
});

test("#282 drafts: an edit reaches the other window; an edit of a draft saved elsewhere is not a new draft", async () => {
  const d = disk([r("X"), r("Y")]);
  const [a, b] = await twoWindows(d);
  a.list[0] = { ...a.list[0], name: "X2" }; await a.sync(); // so ändert review.js
  const same = b.list[0];
  await b.sync();
  assertDeepEqual(names(b), ["X2", "Y"]);
  assert(b.list[0] === same, "dasselbe Objekt: Haken und offene Formulare hängen daran");
  b.list.splice(1, 1); await b.sync();
  a.list[1] = { ...a.list[1], name: "Y2" }; await a.sync();
  assertDeepEqual(d.names(), ["X2"]);
  assertDeepEqual(names(a), ["X2"]);
});

test("#282 drafts: a change made while saving is neither undone nor lost", async () => {
  const d = disk([r("X"), r("Y")]);
  const s = createDraftStore({ update: d.update });
  await s.sync();
  let go; d.gate = new Promise((ok) => { go = ok; });
  s.list.push(r("Z"));
  const first = s.sync();
  await Promise.resolve();
  s.list.splice(0, 1); s.list.push(r("W"));
  const second = s.sync();
  go(); await first; await second;
  assertDeepEqual(names(s), ["Y", "Z", "W"]);
  assertDeepEqual(d.names(), ["Y", "Z", "W"]);
});

test("#282 drafts: a full phone keeps the list on screen and stores it later; the id never reaches a recipe", async () => {
  const d = disk();
  const s = createDraftStore({ update: d.update });
  await s.sync();
  d.fail = true; s.list.push(r("A")); await s.sync();
  assertDeepEqual(names(s), ["A"]);
  d.fail = false; await s.sync();
  assertDeepEqual(d.names(), ["A"]);
  assertDeepEqual(Object.keys(s.list[0]), ["name", "ingredients", "steps"]);
  const again = createDraftStore({ update: d.update });
  await again.sync();
  assert(!("_draft" in again.list[0]) && !JSON.stringify(again.list).includes("_draft"));
});

test("#282 drafts: the others are told only about real changes", async () => {
  const d = disk([{ ...r("X"), _draft: "x" }]);
  let told = 0, remote = 0;
  const s = createDraftStore({ update: d.update, tell: () => told++, onRemote: () => remote++ });
  await s.sync(); await s.sync();
  assertEqual(told, 0); assertEqual(remote, 1);
  s.list.splice(0); await s.sync();
  assertEqual(told, 1); assertEqual(remote, 1);
});

test("#291 drafts: sync says whether the drafts are on the device; the next one tries again", async () => {
  const d = disk();
  const s = createDraftStore({ update: d.update });
  assertEqual(await s.sync(), true);
  d.fail = true; s.list.push(r("A"));
  assertEqual(await s.sync(), false);
  d.fail = false;
  assertEqual(await s.sync(), true);
  assertDeepEqual(d.names(), ["A"]);
});
