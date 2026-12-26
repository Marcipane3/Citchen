// Flow 28 — Assistent: Vorgaben für die Anfrage (Schwierigkeit, Zeit, Portionen …) und Sprache der KI-Antworten.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, tab, saveKey, aiSettings, openRecipe } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key";
const lastMessage = (ai) => ai.requests.at(-1).body.messages.at(-1).content;
const system = (ai) => ai.requests.at(-1).body.system[0].text;
const pick = async (page, ...opts) => {
  await page.locator("#ai-opt-toggle").click();
  for (const o of opts) await page.locator(`[data-opt="${o}"]`).click();
};
const answer = (o) => JSON.stringify(o);

test("options go with ready-made prompts and typed questions, stay visible, and can be cleared", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await expect(page.locator("#ai-opt-panel")).toBeHidden();
  await page.locator("#ai-input").fill("half typed");
  await pick(page, "difficulty.easy", "difficulty.challenging", "time.20", "servings.2", "extras.onePot", "extras.kids");
  await expect(page.locator('[data-opt="difficulty.easy"]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#ai-opt-sum")).toHaveText("Challenging · Up to 20 min · 2 servings · One pot · Good for kids");
  await expect(page.locator("#ai-input")).toHaveValue("half typed");

  ai.reply(answer({ type: "text", text: "ok" }));
  await page.locator('[data-tool="suggest"]').click();
  await expect(page.locator(".ai-msg.ai")).toHaveText("ok");
  expect(lastMessage(ai)).toContain("OPTIONS FOR THIS MESSAGE");
  expect(lastMessage(ai)).toContain("at most 20 min");
  expect(lastMessage(ai)).not.toContain("quick and simple");
  await expect(page.locator(".ai-msg.user")).toContainText("What should I cook?");
  await expect(page.locator(".ai-opt-used")).toContainText("Challenging · Up to 20 min");
  await expect(page.locator("#ai-opt-panel")).toBeHidden();

  ai.reply(answer({ type: "text", text: "second" }));
  await page.locator("#ai-input").fill("something with feta");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai").last()).toHaveText("second");
  expect(lastMessage(ai)).toMatch(/^something with feta\n\nOPTIONS FOR THIS MESSAGE/);

  await page.locator("#ai-opt-clear").click();
  ai.reply(answer({ type: "text", text: "third" }));
  await page.locator("#ai-input").fill("and now?");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai").last()).toHaveText("third");
  expect(lastMessage(ai)).toBe("and now?");
});

test("an answer that misses an option says so on its card; fleshing out an idea keeps the options", async ({ page, ai }) => {
  const long = snapshot().recipes.find((r) => r.totalTime > 60 && r.difficulty === "einfach");
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await pick(page, "difficulty.easy", "time.40", "servings.2");
  ai.reply(answer({ type: "suggestions", intro: "", items: [{ id: long.id, name: long.name, reason: "x" }, { id: null, name: "Feta toast", reason: "y" }] }));
  await page.locator('[data-tool="suggest"]').click();
  await expect(page.locator(".ai-sug").first().locator(".ai-miss")).toHaveText(`⚠️ Not quite what you picked: takes ${long.totalTime} min.`);
  await expect(page.locator(".ai-sug").nth(1).locator(".ai-miss")).toHaveCount(0);

  await page.locator("#ai-opt-clear").click(); // die Vorgaben der Vorschläge gelten trotzdem weiter
  ai.reply(answer({ type: "recipe", intro: "", recipe: { name: "Feta toast", category: "Frühstück & Brunch", servings: "4", difficulty: "mittel", totalTime: 15, ingredients: ["100g feta"], steps: ["Toast it."] } }));
  await page.locator("[data-elaborate]").click();
  await expect(page.locator(".ai-recipe .ai-miss")).toHaveText("⚠️ Not quite what you picked: difficulty is “medium”, makes 4 servings.");
  expect(lastMessage(ai)).toContain(`"servings":"2"`);
});

test("changing an attached recipe never carries options", async ({ page, ai }) => {
  const r = snapshot().recipes[0];
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await pick(page, "diet.vegan");
  await tab(page, "cookbook");
  await (await openRecipe(page, r.name)).locator(".act-ai-change").click();
  await expect(page.locator("#ai-options")).toBeHidden();
  ai.reply(answer({ type: "text", text: "ok" }));
  await page.locator("#ai-input").fill("less salt");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai")).toHaveText("ok");
  expect(lastMessage(ai)).not.toContain("OPTIONS FOR THIS MESSAGE");
  await expect(page.locator("#ai-opt-sum")).toHaveText("Vegan");
});

test("language of the AI: chosen in the AI settings, survives a reload, reaches assistant and capture; the app stays English", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await expect(page.locator("#set-ai-lang")).toHaveValue("en");
  await page.locator("#set-ai-lang").selectOption("de");
  await expect(page.locator("#ai-lang-limit")).toBeHidden();
  await page.locator("#set-ai-lang").selectOption("da");
  await expect(page.locator("#ai-lang-status")).toHaveText("✓ The AI now writes in Dansk.");
  await expect(page.locator("#ai-lang-limit")).toBeVisible();
  await page.reload();
  await expect(page.locator("#set-ai-lang")).toHaveValue("da");
  expect(await page.locator("#instr-fixed-text").evaluate((e) => e.textContent)).toContain("in Danish");

  await tab(page, "assistant");
  await expect(page.locator("#ai-input")).toHaveAttribute("placeholder", /Ask me anything/);
  ai.reply(answer({ type: "text", text: "Hej" }));
  await page.locator("#ai-input").fill("hej");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai")).toHaveText("Hej");
  expect(system(ai)).toContain("ALWAYS answer in Danish");

  await page.goto("/app/#/capture");
  await page.locator("#cap-bulk").fill("Løgsuppe: 3 løg. Kog i 20 min.");
  await page.locator("#cap-bulk-text").click();
  await expect.poll(() => ai.requests.length).toBe(2);
  expect(JSON.stringify(ai.requests[1].body.messages)).toContain("Write everything in Danish");
  await aiSettings(page);
  await page.locator("#set-ai-lang").selectOption("en");
  await expect(page.locator("#ai-lang-status")).toContainText("English");
});

test("a failed question leaves nothing behind; options picked after the ideas count when fleshing one out", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await pick(page, "diet.vegan");
  ai.reply({ status: 400, error: "broken" });
  await page.locator("#ai-input").fill("dinner?");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai")).toHaveCount(1);
  await page.locator("#ai-opt-clear").click();
  ai.reply(answer({ type: "suggestions", intro: "", items: [{ id: null, name: "Feta toast", reason: "y" }] }));
  await page.locator("#ai-input").fill("lunch?");
  await page.locator("#ai-send").click();
  await expect(page.locator("[data-elaborate]")).toBeVisible();
  expect(ai.requests.at(-1).body.messages).toHaveLength(1);
  expect(lastMessage(ai)).toBe("lunch?");

  await pick(page, "servings.2");
  ai.reply(answer({ type: "text", text: "done" }));
  await page.locator("[data-elaborate]").click();
  await expect(page.locator(".ai-msg.ai").last()).toHaveText("done");
  expect(lastMessage(ai)).toContain(`"servings":"2"`);
});

test("while typing, one tap on Options opens them", async ({ device, ai }) => {
  const { page } = await device({ touch: true });
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await page.locator("#ai-input").tap();
  await page.locator("#ai-input").fill("feta");
  await expect(page.locator("body")).toHaveClass(/typing/);
  const box = await page.locator("#ai-opt-toggle").boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("#ai-opt-panel")).toBeVisible();
  await expect(page.locator("#ai-input")).toHaveValue("feta");
});

test("leftovers and inventing ask inside the app and show the picked options; cancelling sends nothing", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");
  await pick(page, "difficulty.easy");
  await page.locator('[data-tool="leftover"]').click();
  await expect(page.locator(".overlay.dlg .dlg-note")).toHaveText("With your options: Easy");
  await page.locator(".dlg-cancel").click();
  await expect(page.locator(".overlay.dlg")).toHaveCount(0);
  expect(ai.requests).toHaveLength(0);

  for (const [tool, text, sent] of [["leftover", "feta", "Use up leftovers: I have feta."], ["generate", "a bowl", "Invent a new recipe for my cookbook: a bowl."]]) {
    ai.reply(answer({ type: "text", text: `done ${tool}` }));
    await page.locator(`[data-tool="${tool}"]`).click();
    await page.locator(".dlg-input").fill(text);
    await page.locator(".dlg-ok").click();
    await expect(page.locator(".ai-msg.ai").last()).toHaveText(`done ${tool}`);
    expect(lastMessage(ai)).toContain(sent);
    expect(lastMessage(ai)).toContain('"difficulty":"einfach"');
  }
});
