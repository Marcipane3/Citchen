// Tests (#176, Review Runde 1): Herkunfts-Markierung `recipesMinted` — Verdrahtung in store/sync gegen
// ein IndexedDB-Double (test-ai.js installiert es beim Import; Node hat kein IndexedDB).
import { test, assert, assertDeepEqual } from "./runner.js";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { kvGet, kvSet } from "../src/data/db.js";
import { markMinted, dropConfirmedMinted } from "../src/data/sync.js";
import { addRecipe, setRecipes, setSaveChangeForTest } from "../src/store.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIELDS = { name: "Neu #176", category: "Pasta & Nudeln" };

async function withFakeDisk(fn) {
  setRecipes([], null);
  setSaveChangeForTest(async (change) => ({ meta: {}, recipes: change([]) }));
  try { await fn(); } finally { setSaveChangeForTest(null); }
}

test("#176 addRecipe marks the new id as minted", async () => {
  await kvSet("recipesMinted", []);
  await withFakeDisk(async () => {
    const r = await addRecipe(FIELDS);
    assertDeepEqual(await kvGet("recipesMinted", []), [r.id], "id in recipesMinted");
  });
});

test("#176 setBase drops minted ids present in base and keeps the rest", async () => {
  await kvSet("recipesMinted", []);
  await markMinted(["rA", "rB"]);
  await dropConfirmedMinted([{ id: "rA" }]);
  assertDeepEqual(await kvGet("recipesMinted", []), ["rB"]);
});

test("#176 addRecipe with setSaveChangeForTest and no IndexedDB still persists", () => {
  const code = `
    import { addRecipe, setRecipes, setSaveChangeForTest } from ${JSON.stringify("file://" + join(here, "..", "src", "store.js"))};
    let stored = null;
    setRecipes([], null);
    setSaveChangeForTest(async (c) => { stored = c([]); return { meta: {}, recipes: stored }; });
    const r = await addRecipe(${JSON.stringify(FIELDS)});
    if (!stored || stored[0].id !== r.id) { console.error("not persisted"); process.exit(1); }
  `;
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
  assert(res.status === 0, "addRecipe ohne IndexedDB: " + res.stderr);
});
