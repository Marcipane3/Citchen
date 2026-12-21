// Tests: KI-Fehler erscheinen in der App-Sprache (errorText.js); der Schlüssel wird nie ganz angezeigt.
import { test, assert, assertEqual } from "./runner.js";
import { aiErrorText, aiErrorHtml } from "../src/ai/errorText.js";
import { AiError, complete } from "../src/ai/client.js";
import * as gate from "../src/ai/gate.js";
import { maskKey } from "../src/features/settings/aiSettings.js";
import { DICT, LANGS, t } from "../src/i18n.js";

const KINDS = ["nokey", "offline", "auth", "ratelimit", "overloaded", "refusal", "credit"];

test("AI errors: every kind has its own text in all languages, never the German client text", () => {
  for (const { code } of LANGS) for (const k of KINDS) assert(DICT[code].errors[k], `${code}: errors.${k}`);
  for (const k of KINDS) assertEqual(aiErrorText(new AiError("deutscher Text", k)), t("errors." + k));
  assert(aiErrorText(new AiError("HTTP 500: boom", "api")).includes("HTTP 500: boom"));
});

test("AI errors: auth links to the AI settings, API details are escaped", () => {
  assert(aiErrorHtml(new AiError("x", "auth")).includes('href="#/ai-settings"'));
  assert(aiErrorHtml(new AiError("x", "credit")).includes("platform.claude.com"));
  assert(!aiErrorHtml(new AiError("<img src=x>", "api")).includes("<img"));
});

test("AI errors: an empty Anthropic account is reported as missing credit, not as a generic 400", async () => {
  const realFetch = globalThis.fetch, before = gate.getKey();
  gate.setKey("sk-ant-test");
  globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "Your credit balance is too low to access the Anthropic API." } }) });
  try {
    let kind = "";
    try { await complete({ messages: [{ role: "user", content: "x" }] }); } catch (e) { kind = e.kind; }
    assertEqual(kind, "credit");
  } finally { globalThis.fetch = realFetch; gate.setKey(before); }
});

test("AI settings: the stored key is masked", () => {
  assertEqual(maskKey("sk-ant-api03-abcdefghijkl-WXYZ"), "sk-ant-…WXYZ");
  assertEqual(maskKey("short"), "…");
});
