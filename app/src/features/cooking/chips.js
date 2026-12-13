// BH-20 (#184): Chips in der Kopfleiste werden abgeglichen statt neu gebaut.
// Gleiche Schlüssel behalten ihr <button>-Element (nur Text/Klasse wird aktualisiert),
// damit ein Tap zwischen zwei Ticks nicht verloren geht.
// items: [{ key, ... }] in Anzeigereihenfolge · create(item) → Element mit dataset.chip = key
// update(el, item) setzt Text/Klasse. Berührt nur box.children, insertBefore, appendChild, remove.
export function reconcileChips(box, items, create, update) {
  const have = new Map(Array.from(box.children).map((el) => [String(el.dataset.chip), el]));
  const want = new Set(items.map((it) => String(it.key)));
  have.forEach((el, k) => { if (!want.has(k)) el.remove(); });
  let prev = null;
  items.forEach((it) => {
    let el = have.get(String(it.key));
    if (el) update(el, it); else el = create(it);
    const at = prev ? prev.nextSibling : box.children[0] || null;
    if (el !== at) box.insertBefore(el, at);
    prev = el;
  });
}
