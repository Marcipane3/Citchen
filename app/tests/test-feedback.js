// Tests: Feedback-Formular (US-24) — reine Logik, Datenschutzseite nennt, was gesendet wird.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { KINDS, FEEDBACK_MAIL, newDraft, deviceLine, feedbackArgs, mailtoUrl, errorKey } from "../src/features/feedback/logic.js";
import { DICT } from "../src/i18n.js";

const UA = {
  android: "Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
};

test("US-24: device line names system and browser, never the whole user agent", () => {
  assertEqual(deviceLine(UA.android, true), "Android 16 · Chrome 143 · installed");
  assertEqual(deviceLine(UA.samsung), "Android 15 · Samsung Internet 29 · in the browser");
  assertEqual(deviceLine(UA.iphone, true), "iOS 18 · Safari 18 · installed");
  assertEqual(deviceLine(UA.edge), "Windows · Edge 143 · in the browser");
  assertEqual(deviceLine("something else"), "in the browser");
});

test("US-24: what goes to the server is trimmed, an empty contact is null", () => {
  const d = { ...newDraft("id-1"), kind: "idea", message: "  Dark plates \n", contact: "  " };
  assertDeepEqual(feedbackArgs(d, "build", "dev"), { p_id: "id-1", p_kind: "idea", p_message: "Dark plates", p_contact: null, p_app: "build", p_device: "dev" });
});

test("US-24: the e-mail fallback carries text, app and device unharmed", () => {
  const url = new URL(mailtoUrl({ ...newDraft("x"), message: "Salt & pepper?\n100 % ü" }, "I have an idea", "build 1", "Android 16"));
  assertEqual(url.protocol + url.pathname, "mailto:" + FEEDBACK_MAIL);
  assert(!url.search.includes("+"), "Leerzeichen als %20, nicht als +");
  assertEqual(url.searchParams.get("subject"), "Citchen feedback: I have an idea");
  assertEqual(url.searchParams.get("body"), "Salt & pepper?\n100 % ü\n\nbuild 1\nAndroid 16");
});

test("US-24: every kind and every error has a text", () => {
  for (const k of KINDS) assert(DICT.feedback.kind[k], k);
  for (const c of ["offline", "rate", "full", "http_500", undefined]) assert(DICT.feedback.err[errorKey(c)], String(c));
  assertEqual(errorKey("rate"), "rate");
  assertEqual(errorKey("Could not find the function public.fb_send"), "failed");
});

test("US-24: the privacy policy has the section the form links to, with the same address", () => {
  const html = readFileSync(new URL("../../privacy/index.html", import.meta.url), "utf8");
  assert(html.includes('id="feedback"') && html.includes("mailto:" + FEEDBACK_MAIL));
  assertDeepEqual([...html.matchAll(/<h2>(\d+)\./g)].map((m) => +m[1]), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});
