// Tests: I3 Freunde-Link — reine Logik aus friendMerge.js (kein Netz, keine DB).
// Kernfall der Roadmap: Link → Freund fügt hinzu → Besitzer sieht es nach dem Abholen,
// und ein erneutes Abholen vor dem Quittieren (Netzabbruch) zählt nichts doppelt.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import {
  applyFriendItems, snapshotOf, isListed, inviteUrl, inviteFromHash,
  friendAuthor, friendName, trimSeen, applyFriendBatch,
} from "../src/features/shopping/friendMerge.js";
import { syncStep } from "../src/features/shopping/listMerge.js";

const NOW = "2026-10-04T12:00:00.000Z";
const own = (id, name, extra = {}) => ({ id, name, cat: "Sonstiges", icon: "🛒", qty: 1, done: false, amount: null, unit: null, updated: "2026-10-04T10:00:00.000Z", author: "local", deleted: false, ...extra });

test("I3: Freundes-Vorschlag wird neuer Artikel mit Gang, Symbol und Autor", () => {
  const { items, added } = applyFriendItems([own("a", "Brot")], [{ id: "u1", name: "Hafermilch", author: "Anna" }], { now: NOW });
  assertEqual(added, 1);
  const it = items.find((x) => x.id === "fr-u1");
  assert(it, "Freundes-Artikel fehlt");
  assertEqual(it.author, "friend:Anna");
  assertEqual(it.updated, NOW);
  assert(it.cat !== "Sonstiges" && it.icon !== "📝", "Hafermilch sollte über den Katalog einen Gang bekommen: " + it.cat);
});

test("I3: steht der Artikel schon offen drauf → Menge +1, kein Duplikat, wieder offen", () => {
  const base = [own("a", "Milch", { done: true })];
  const { items } = applyFriendItems(base, [{ id: "u1", name: "  milch " }], { now: NOW });
  assertEqual(items.length, 1);
  assertEqual(items[0].qty, 2);
  assertEqual(items[0].done, false);
  assertEqual(items[0].updated, NOW, "touch() fehlt → Partner würde die Änderung nicht übernehmen");
  assertEqual(base[0].qty, 1, "Eingabe darf nicht mutiert werden");
});

test("I3: erneutes Abholen vor fl_ack (seen) zählt nichts doppelt", () => {
  const pulled = [{ id: "u1", name: "Milch" }, { id: "u2", name: "Eier" }];
  const first = applyFriendItems([own("a", "Milch")], pulled, { now: NOW });
  const again = applyFriendItems(first.items, pulled, { now: NOW, seen: first.seen });
  assertEqual(again.added, 0);
  assertEqual(again.items.find((x) => x.name === "Milch").qty, 2);
  assertEqual(again.items.filter((x) => x.name === "Eier").length, 1);
});

test("I3 / T5: leere Namen übersprungen; gelöschter Artikel wird wiederbelebt (gleiche id, wie eine Kachel), nicht verdoppelt", () => {
  const { items, added } = applyFriendItems([own("a", "Feta", { deleted: true, qty: 4 })], [{ id: "u1", name: "   " }, { id: "u2", name: "Feta", author: "Anna" }], { now: NOW });
  assertEqual(added, 1);
  assertEqual(items.length, 1, "keine zweite Feta-Zeile neben dem Tombstone");
  const feta = items[0];
  assertEqual(feta.id, "a");
  assertEqual(feta.deleted, false);
  assertEqual(feta.qty, 1, "frisch wiederbelebt: 1, nicht die alte Menge + 1");
  assertEqual(feta.author, "friend:Anna", "zeigt „von Anna“");
});

test("I3: Freundes-Artikel erreicht den Partner über den normalen Drive-Merge", () => {
  const drive = [own("a", "Brot")];
  const { items } = applyFriendItems(drive.map((x) => ({ ...x })), [{ id: "u1", name: "Äpfel", author: "Ben" }], { now: NOW });
  const { merged, writeRemote } = syncStep(items, drive, NOW);
  assert(writeRemote, "Drive muss geschrieben werden");
  assert(merged.some((x) => x.id === "fr-u1" && x.author === "friend:Ben"));
});

test("I3: Schaufenster = nur offene Artikel, kompakt, nach Gang sortiert", () => {
  const items = [
    own("1", "Zahnpasta"),
    own("2", "Milch", { cat: "Milch & Eier", icon: "🥛", qty: 2 }),
    own("3", "Kichererbsen", { amount: 800, unit: "g", qty: 1 }),
    own("4", "Erledigt", { done: true }),
    own("5", "Weg", { deleted: true }),
  ];
  const snap = snapshotOf(items);
  assertEqual(snap.length, 3);
  assertEqual(snap[snap.length - 1].n, "Zahnpasta", "Sonstiges kommt zuletzt");
  const milk = snap.find((x) => x.n === "Milch");
  assertDeepEqual(milk, { n: "Milch", i: "🥛", c: "Milch & Eier", q: 2 });
  assertEqual(snap.find((x) => x.n.includes("Kichererbsen")).q, 1, "Mengen-Artikel: q=1, Menge steckt im Namen");
  assertEqual(JSON.stringify(snapshotOf(items)), JSON.stringify(snap), "deterministisch → kein unnötiges Veröffentlichen");
});

test("#198: friends see English units, the stored row keeps its own", () => {
  const items = [own("1", "soy sauce", { amount: 3, unit: "EL" })];
  assertEqual(snapshotOf(items)[0].n, "3 tbsp soy sauce");
  assertEqual(items[0].unit, "EL");
});

test("I3: isListed erkennt offene Artikel (auch mit Menge) und Vorschläge", () => {
  const snap = [{ n: "500ml Milch" }, { n: "Brot" }];
  assert(isListed("milch", snap));
  assert(isListed(" Brot ", snap));
  assert(!isListed("Mil", snap));
  assert(isListed("Eier", [], [{ name: "eier" }]));
  assert(!isListed("", snap));
});

test("I3: Einladungslink trägt das Token im #-Teil und lässt sich wieder lesen", () => {
  const url = inviteUrl("https://marcipane3.github.io/Citchen/v2/", "29039ea7d02793687df74994b15c652b");
  assertEqual(url, "https://marcipane3.github.io/Citchen/v2/add.html#k=29039ea7d02793687df74994b15c652b");
  assertEqual(inviteFromHash(new URL(url).hash), "29039ea7d02793687df74994b15c652b");
  assertEqual(inviteFromHash("#k=<script>"), null);
  assertEqual(inviteFromHash(""), null);
});

test("I3: author-Kodierung + seen-Begrenzung", () => {
  assertEqual(friendAuthor(" Anna "), "friend:Anna");
  assertEqual(friendAuthor(""), "friend");
  assertEqual(friendName("friend:Anna"), "Anna");
  assertEqual(friendName("friend"), "");
  assertEqual(friendName("local"), null);
  assertEqual(friendName(undefined), null);
  const seen = Array.from({ length: 350 }, (_, i) => "s" + i);
  const tr = trimSeen(seen);
  assertEqual(tr.length, 300);
  assertEqual(tr[299], "s349", "die neuesten bleiben");
});

/* ---------- DG-12 (v2.15b): Liste + „schon übernommen“ in EINEM Datensatz ---------- */

test("DG-12: Vorschläge und ihre ids landen im selben Datensatz — erneutes Abholen zählt nichts doppelt", () => {
  const row = { items: [own("a", "Hafermilch")] };
  const pulled = [{ id: "u1", name: "Hafermilch", author: "Anna" }, { id: "u2", name: "Brot" }];
  const first = applyFriendBatch(row, pulled, { now: NOW });
  assertEqual(first.added, 2);
  assertEqual(first.row.items.find((x) => x.id === "a").qty, 2, "+1 auf die vorhandene Zeile");
  assert(first.row.friendSeen.includes("u1") && first.row.friendSeen.includes("u2"), "ids im selben Datensatz");
  // Absturz vor fl_ack → derselbe Abruf kommt nochmal: nichts ändert sich.
  const again = applyFriendBatch(first.row, pulled, { now: NOW });
  assertEqual(again.added, 0);
  assertEqual(again.row.items.find((x) => x.id === "a").qty, 2, "nicht doppelt gezählt (früher: 3)");
  assertEqual(again.fresh.length, 0);
});

test("DG-12: Umstieg — ohne friendSeen gilt das alte kv-`seen`; leere Namen sind nicht „neu“", () => {
  const row = { items: [] };
  const out = applyFriendBatch(row, [{ id: "old", name: "Milch" }, { id: "u3", name: "  " }, { id: "u4", name: "Eier" }], { now: NOW, seenFallback: ["old"] });
  assertEqual(out.added, 1, "nur Eier");
  assertDeepEqual(out.fresh.map((x) => x.id), ["u4"]);
  assert(out.row.friendSeen.includes("old") && out.row.friendSeen.includes("u3"), "alte + übersprungene ids bleiben gemerkt");
});

test("DG-12: friendSeen bleibt begrenzt (trimSeen, 300)", () => {
  const seen = Array.from({ length: 300 }, (_, i) => "s" + i);
  const out = applyFriendBatch({ items: [], friendSeen: seen }, [{ id: "neu", name: "Brot" }], { now: NOW });
  assertEqual(out.row.friendSeen.length, 300);
  assertEqual(out.row.friendSeen.at(-1), "neu");
});
