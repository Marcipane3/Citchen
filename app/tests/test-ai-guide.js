// Tests: Ernährungsziel mit echten Zahlen im Prompt, Anteil am Tag, Koch-Profil kopieren und zurückholen, Anleitung.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { buildSystemPrompt, buildCollectionContext, goalBlock, profileBlock, DEFAULT_PROFILE, START_PROFILE, OLD_DEFAULT_PROFILE, DEFAULT_INSTRUCTIONS, TEMPLATE_VARIABLES } from "../src/ai/prompts.js";
import { profileForAi, instructionsForAi, parseProfileText, PROFILE_LABELS } from "../src/ai/shareText.js";
import { buildBulkPrompt } from "../src/features/capture/parse.js";
import { nutritionChips } from "../src/features/cookbook/filter.js";
import { goalShare, MACRO_LIMITS } from "../src/data/nutritionGoal.js";
import { getProfile, setProfile, resetProfile, startNewProfile } from "../src/data/settings.js";
import * as db from "../src/data/db.js";
import { DICT } from "../src/i18n.js";
import "./fake-idb.js";

const RX = [{ id: "a", name: "Dal", category: "Suppen & Eintöpfe" }, { id: "b", name: "Bread", category: "Brot & Gebäck" }, { id: "c", name: "Rolls", category: "Kuchen & Süßes" }];
const est = (o = {}) => ({ perServing: { kcal: 519.6, protein: 18.4, carbs: 60, fat: 20.2 }, per: "serving", approx: false, none: false, ...o });
const nutritionOf = (r) => ({ a: est(), b: est({ none: true, perServing: null }), c: est({ per: "piece" }) })[r.id];
const GOAL = { preset: "highProtein", dailyKcal: 2100, dailyProtein: 120 };

test("goal: recipe lines carry kcal and macros; a recipe without an estimate gets no numbers", () => {
  const [a, b, c] = buildCollectionContext(RX, nutritionOf).split("\n");
  assertEqual(a, "a|Dal|Suppen & Eintöpfe|520kcal P18 C60 F20");
  assertEqual(b, "b|Bread|Brot & Gebäck");
  assert(c.endsWith("|520kcal P18 C60 F20 per piece"), c);
});

test("goal: numbers only go into the prompt when a goal is set", () => {
  const args = { recipes: RX, staples: [], nutritionOf };
  assertEqual(buildSystemPrompt(args), buildSystemPrompt({ recipes: RX, staples: [] }), "no goal: same prompt as before");
  const sys = buildSystemPrompt({ ...args, goal: GOAL });
  assert(sys.includes("520kcal P18 C60 F20") && sys.includes("do not invent one"), sys);
  assert(!buildSystemPrompt({ recipes: RX, staples: [], goal: GOAL }).includes("At the end of a line"), "no explanation without numbers");
});

test("goal: the block says what a day means for one meal, and uses the limits of the cookbook filters", () => {
  const b = goalBlock(GOAL);
  assert(b.includes("about 700 kcal for one main meal") && b.includes("about 40 g for one main meal"), b);
  assert(b.includes(`from ${MACRO_LIMITS.proteinMin} g per serving`), b);
  const at = (o) => nutritionChips(est({ perServing: { kcal: 900, protein: 1, carbs: 90, fat: 1, ...o } })).join();
  assertEqual(at({ protein: MACRO_LIMITS.proteinMin }), "__protein");
  assertEqual(at({ kcal: MACRO_LIMITS.kcalBelow }), "");
  assertEqual(at({ carbs: MACRO_LIMITS.carbsMax }), "__lowcarb");
});

test("goal: AI ideas follow the goal, reading a text does not know it", () => {
  assert(buildBulkPrompt({ generate: true, profile: DEFAULT_PROFILE, goal: GOAL }).includes("NUTRITION GOAL"));
  assert(!buildBulkPrompt({ generate: true, profile: DEFAULT_PROFILE }).includes("NUTRITION GOAL"));
  assert(!buildBulkPrompt({ generate: false, profile: DEFAULT_PROFILE, goal: GOAL }).includes("NUTRITION GOAL"));
});

test("goalShare: percent of the day, only for the targets that are set", () => {
  assertDeepEqual(goalShare(est(), GOAL), { kcal: 25, protein: 15 });
  assertDeepEqual(goalShare(est(), { dailyKcal: 2000 }), { kcal: 26, protein: null });
  assertEqual(goalShare(est(), { preset: "keto" }), null);
  assertEqual(goalShare(est({ none: true, perServing: null }), GOAL), null);
  assertEqual(goalShare(null, GOAL), null);
});

test("profileBlock: cleared fields are left out instead of leaving empty sentences", () => {
  const none = Object.fromEntries(Object.keys(DEFAULT_PROFILE).map((k) => [k, ""]));
  assertEqual(profileBlock(none), "COOKING PROFILE:\n- Do not assume special equipment.\n");
  const b = profileBlock({ ...DEFAULT_PROFILE, weekend: "", diet: "" });
  assert(b.includes("- Weekdays: Quick, 20–30 min.\n") && !/Weekend|\. \./.test(b), b);
  assert(!buildSystemPrompt({ recipes: [], staples: [], profile: none }).includes("Spices only"));
});

test("copy profile: round trip gives the same fields, cleared ones stay cleared", () => {
  assertDeepEqual(Object.keys(PROFILE_LABELS), Object.keys(DEFAULT_PROFILE));
  const p = { ...DEFAULT_PROFILE, shopping: "", notes: "No mushrooms.\nOne: child eats along" };
  assertDeepEqual(parseProfileText(profileForAi(p)), { ...p, notes: "No mushrooms. One: child eats along" });
});

test("paste profile: chat around it, markdown, bullets, wrapped lines and missing fields", () => {
  const reply = "Great, here it is!\n\n- **Diet:** Vegan\n- **Equipment**: Oven,\n  one pan\n2. servings : 2\n**Notes:**\n- no nuts\n- no coriander\n\nDo you want me to change anything else?";
  assertDeepEqual(parseProfileText(reply), { diet: "Vegan", equipment: "Oven, one pan", servings: "2", notes: "no nuts, no coriander" });
});

test("paste profile: the last code block counts, not the talk before it", () => {
  const reply = "Diet: I changed this line.\n```\nDiet: old\n```\nBetter:\n```text\nDiet: Vegetarian\nWeekend: (empty)\nServings:\n```\nNotes: enjoy";
  assertDeepEqual(parseProfileText(reply), { diet: "Vegetarian", weekend: "" });
});

test("paste profile: nothing recognised → {}; long text stays complete", () => {
  for (const s of ["", null, undefined, "Hello there", "```\nx\n```", "Cuisine: Thai"]) assertDeepEqual(parseProfileText(s), {});
  assertEqual(parseProfileText("Diet: " + "x".repeat(5000)).diet.length, 5000);
});

test("paste profile: a list of changes under the profile does not overwrite it", () => {
  assertDeepEqual(parseProfileText("Diet: Vegan\nServings: 2\n\nWhat I changed:\n- Diet: more concrete\n- Servings: fewer"), { diet: "Vegan", servings: "2" });
});

test("paste profile: labels of the form, headings, bold lines, marked-up (empty), one block per field", () => {
  assertDeepEqual(parseProfileText("Weekend: Relaxed\nShopping access: Lidl\nKitchen equipment: Oven\nExtra notes (optional): x"), { weekend: "Relaxed", shopping: "Lidl", equipment: "Oven", notes: "x" });
  assertDeepEqual(parseProfileText("### Diet: Vegan\n**Servings: 2**\nWeekend: *(empty)*"), { diet: "Vegan", servings: "2", weekend: "" });
  assertDeepEqual(parseProfileText("```\nDiet: Vegan\n```\nand\n```\nServings: 2\n```"), { diet: "Vegan", servings: "2" });
  assert(parseProfileText("Diet: Vegan\nAllergies: peanuts\nServings: 2").diet.includes("peanuts"), "an unknown line is kept, never dropped silently");
});

test("copy instructions: text and all variables are in it", () => {
  const s = instructionsForAi(DEFAULT_INSTRUCTIONS);
  assert(s.includes(DEFAULT_INSTRUCTIONS));
  for (const v of TEMPLATE_VARIABLES) assert(s.split("3. Do not")[0].includes(`{${v}}`), v);
});

test("copy texts leave out the nutrition goal", () => {
  assert(!/goal|kcal|calorie/i.test(profileForAi(DEFAULT_PROFILE)));
});

test("guide: the button it names is the button in the recipe", () => {
  assert(DICT.aiSet.guide.sees.join(" ").includes(DICT.detail.changeWithAssistant.replace(/^\W+/, "")));
});

test("start profile: neutral after a first start, earlier values without the note; own text always wins", async () => {
  await db.kvDel("cookProfile"); await db.kvDel("cookProfileStart");
  assertDeepEqual(await getProfile(), DEFAULT_PROFILE);
  await startNewProfile();
  assertDeepEqual(await getProfile(), START_PROFILE);
  assertDeepEqual(Object.keys(START_PROFILE), Object.keys(DEFAULT_PROFILE));
  await setProfile({ ...START_PROFILE, diet: "Vegan" });
  assertEqual((await getProfile()).diet, "Vegan");
  assertDeepEqual(await resetProfile(), START_PROFILE);
  assert(!/Danish|vegetarian/i.test(profileBlock(START_PROFILE)));
  await setProfile({ ...START_PROFILE, level: OLD_DEFAULT_PROFILE.level });
  assertEqual((await getProfile()).level, DEFAULT_PROFILE.level, "an old German value stays the same value in English");
  await db.kvDel("cookProfile"); await db.kvDel("cookProfileStart");
});

test("start profile: a device with recipes, a known cookbook or a profile is not new", async () => {
  const neutral = async () => { await startNewProfile(); const v = await db.kvGet("cookProfileStart", null); await db.kvDel("cookProfileStart"); return v === "neutral"; };
  await db.kvDel("collection");
  await db.put("recipes", { id: "sp1", name: "x" });
  assertEqual(await neutral(), false, "recipes");
  await db.del("recipes", "sp1");
  await db.kvSet("collection", { version: 3 });
  assertEqual(await neutral(), false, "emptied cookbook");
  await db.kvDel("collection");
  await setProfile({ diet: "Vegan" });
  assertEqual(await neutral(), false, "profile");
  await db.kvDel("cookProfile");
  assertEqual(await neutral(), true, "nothing there: new");
});
