// Tests: BH-20 (#184) — Timer-Chips werden abgeglichen, nicht bei jedem Tick neu gebaut.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { reconcileChips } from "../src/features/cooking/chips.js";

// Minimaler DOM-Ersatz: nur children / insertBefore / remove / nextSibling.
function box() {
  const b = { children: [] };
  b.insertBefore = (el, ref) => {
    const i = b.children.indexOf(el); if (i >= 0) b.children.splice(i, 1);
    const j = ref ? b.children.indexOf(ref) : -1;
    if (j >= 0) b.children.splice(j, 0, el); else b.children.push(el);
    el.parent = b;
    Object.defineProperty(el, "nextSibling", { configurable: true, get: () => b.children[b.children.indexOf(el) + 1] || null });
  };
  return b;
}
const make = (b) => (it) => {
  const el = { dataset: { chip: it.key }, text: "" };
  el.remove = () => { const i = b.children.indexOf(el); if (i >= 0) b.children.splice(i, 1); };
  el.text = "t" + it.n;
  return el;
};
const upd = (el, it) => { el.text = "t" + it.n; };
const keys = (b) => b.children.map((e) => e.dataset.chip);

test("BH-20: chip buttons are reused while only the countdown changes", () => {
  const b = box(), mk = make(b);
  reconcileChips(b, [{ key: 2, n: 59 }, { key: 4, n: 30 }], mk, upd);
  const [a, c] = b.children;
  reconcileChips(b, [{ key: 2, n: 58 }, { key: 4, n: 29 }], mk, upd);
  assert(b.children[0] === a && b.children[1] === c, "same elements");
  assertEqual(a.text, "t58");
  assertEqual(c.text, "t29");
});

test("BH-20: adding a timer keeps existing chip elements", () => {
  const b = box(), mk = make(b);
  reconcileChips(b, [{ key: 2, n: 1 }, { key: 6, n: 1 }], mk, upd);
  const [a, c] = b.children;
  reconcileChips(b, [{ key: 2, n: 1 }, { key: 4, n: 1 }, { key: 6, n: 1 }], mk, upd);
  assertDeepEqual(keys(b), [2, 4, 6]);
  assert(b.children[0] === a && b.children[2] === c, "old elements kept");
});

test("BH-20: dismissing a timer removes only that chip", () => {
  const b = box(), mk = make(b);
  reconcileChips(b, [{ key: 1, n: 1 }, { key: 3, n: 1 }, { key: 5, n: 1 }], mk, upd);
  const [a, , c] = b.children;
  reconcileChips(b, [{ key: 1, n: 1 }, { key: 5, n: 1 }], mk, upd);
  assertDeepEqual(keys(b), [1, 5]);
  assert(b.children[0] === a && b.children[1] === c, "others kept");
});
