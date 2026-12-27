// Tests: v2.16 — KI-Aufräumen. Q1 Modell-IDs an einer Stelle (Risiko R9), Q2 Prompt-Cache für den
// Assistenten, Q3 echter Token-Verbrauch pro Aktion. Ohne Netz: fetch wird pro Test ersetzt.
// Die Ansicht (Einstellungen → Verbrauch) und den echten Request-Weg prüft e2e 04.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";
import * as gate from "../src/ai/gate.js";
import { CHAT_MODELS, DEFAULT_CHAT_MODEL, TASKS, VISION_MODEL, PRICES, FALLBACK_BETA } from "../src/ai/models.js";
import { buildRequest, complete, AiError } from "../src/ai/client.js";
import { normalizeUsage, addUsage, costOf, entriesOfMonth, recordUsage, getUsageLog, clearUsage, summarizeUsage, spendOfMonth, onLimitReached, getLimit, setLimit, DEFAULT_LIMIT, MAX_ENTRIES } from "../src/ai/usage.js";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/* ---------- Q1: eine Konfiguration ---------- */

test("Q1: Erfassung + Kühlschrank auf Sonnet 5.6 mit wenig Denkaufwand; jedes Modell hat einen Preis", () => {
  assertEqual(TASKS.capture.model, "claude-sonnet-5-6");
  assertEqual(TASKS.fridge.model, "claude-sonnet-5-6");
  assertEqual(VISION_MODEL, TASKS.capture.model);
  for (const t of Object.values(TASKS)) {
    assertEqual(t.effort, "low");
    assert(t.maxTokens >= 4000, "Denken zählt ins Limit → nicht zu knapp");
  }
  assert(CHAT_MODELS.some((m) => m.id === DEFAULT_CHAT_MODEL));
  for (const id of [...CHAT_MODELS.map((m) => m.id), ...Object.values(TASKS).map((t) => t.model)]) {
    assert(PRICES[id], `Preis fehlt für ${id}`);
  }
  assertEqual(gate.MODELS, CHAT_MODELS, "gate liest die Liste aus models.js");
});

test("Q1 / R9: keine Modell-ID außerhalb von ai/models.js (ein Wechsel = eine Datei)", () => {
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".js")) files.push(p);
  });
  walk(SRC);
  const hits = files
    .filter((p) => relative(SRC, p) !== join("ai", "models.js"))
    .filter((p) => /claude-(haiku|sonnet|opus|fable)-\d/.test(readFileSync(p, "utf8")))
    .map((p) => relative(SRC, p));
  assertDeepEqual(hits, []);
});

/* ---------- Anfrage-Body (Q1 + Q2) ---------- */

test("buildRequest: Aufgabe „capture“ → Sonnet 5.6, effort low, Fallback mit Beta-Header", () => {
  const { body, beta } = buildRequest({ messages: [{ role: "user", content: "x" }], task: "capture", maxTokens: 50 });
  assertEqual(body.model, "claude-sonnet-5-6");
  assertEqual(body.max_tokens, TASKS.capture.maxTokens, "Aufgabe gewinnt gegen maxTokens des Aufrufers");
  assertDeepEqual(body.output_config, { effort: "low" });
  assertEqual(body.fallbacks, "default");
  assertEqual(beta, FALLBACK_BETA);
  assert(!("thinking" in body), "kein thinking-Feld: disabled wäre auf Sonnet 5.6 ein 400");
});

test("#79: buildRequest Haiku 5.5 (Standard) → effort medium, Token-Boden 8000, KEIN fallback/Beta", () => {
  gate.setModel(DEFAULT_CHAT_MODEL);
  const { body, beta } = buildRequest({ system: "S", messages: [], maxTokens: 4000 });
  assertEqual(body.model, "claude-haiku-5-5");
  assertEqual(body.max_tokens, 8000, "Denken zählt ins Limit → 4000 vom Aufrufer wird auf den Boden angehoben");
  assertEqual(body.system, "S", "ohne cacheSystem bleibt der System-Prompt ein String");
  assertDeepEqual(body.output_config, { effort: "medium" });
  assert(!("fallbacks" in body), "Haiku 5.5 hat keinen serverseitigen Fallback");
  assertEqual(beta, "");
  assert(!("thinking" in body) && !("temperature" in body), "nichts, was auf Haiku 5.5 ein 400 wäre");
  assertEqual(buildRequest({ messages: [] }).body.model, DEFAULT_CHAT_MODEL);
});

test("#79: buildRequest Sonnet 5.6 → effort medium, Token-Boden 8000, fallback + Beta-Header", () => {
  gate.setModel("claude-sonnet-5-6");
  try {
    const { body, beta } = buildRequest({ system: "S", messages: [], maxTokens: 4096 });
    assertEqual(body.model, "claude-sonnet-5-6");
    assertEqual(body.max_tokens, 8000);
    assertDeepEqual(body.output_config, { effort: "medium" });
    assertEqual(body.fallbacks, "default");
    assertEqual(beta, FALLBACK_BETA);
    assertEqual(buildRequest({ messages: [], maxTokens: 12000 }).body.max_tokens, 12000, "größeres Limit des Aufrufers bleibt");
  } finally { gate.setModel(DEFAULT_CHAT_MODEL); }
});

test("#79: jedes Textmodell hat effort und einen Token-Boden ≥ 8000 in models.js", () => {
  for (const m of CHAT_MODELS) {
    assertEqual(m.effort, "medium", m.id);
    assert(m.maxTokens >= 8000, `${m.id}: maxTokens ${m.maxTokens}`);
  }
});

test("Q2: cacheSystem → System-Prompt als EIN Block mit cache_control (ephemeral)", () => {
  const { body } = buildRequest({ system: "Profil + Vorrat + Kochbuch", messages: [], cacheSystem: true });
  assertDeepEqual(body.system, [{ type: "text", text: "Profil + Vorrat + Kochbuch", cache_control: { type: "ephemeral" } }]);
  assertEqual(buildRequest({ messages: [], cacheSystem: true }).body.system, undefined, "ohne System-Prompt nichts zu cachen");
});

test("buildRequest: unbekannte Aufgabe ist ein Programmierfehler", () => {
  let err = null;
  try { buildRequest({ messages: [], task: "gibtsnicht" }); } catch (e) { err = e; }
  assert(err && /gibtsnicht/.test(err.message));
});

/* ---------- Q3: Verbrauch ---------- */

test("Q3: normalizeUsage — fehlende Felder = 0, Cache + web_fetch werden mitgezählt", () => {
  assertDeepEqual(normalizeUsage(null), { in: 0, out: 0, cr: 0, cw: 0, wf: 0 });
  assertDeepEqual(normalizeUsage({ input_tokens: 12, output_tokens: 3 }), { in: 12, out: 3, cr: 0, cw: 0, wf: 0 });
  assertDeepEqual(
    normalizeUsage({ input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 4000, cache_creation_input_tokens: 0, server_tool_use: { web_fetch_requests: 2 } }),
    { in: 5, out: 7, cr: 4000, cw: 0, wf: 2 });
  assertDeepEqual(normalizeUsage({ input_tokens: -3, output_tokens: "9" }), { in: 0, out: 0, cr: 0, cw: 0, wf: 0 }, "Unsinn → 0");
  assertDeepEqual(addUsage({ in: 1, out: 2, cr: 3, cw: 4, wf: 5 }, { in: 10, out: 20, cr: 30, cw: 40, wf: 50 }), { in: 11, out: 22, cr: 33, cw: 44, wf: 55 });
});

test("Verbrauch: Modell mit Datumsstempel („…-20251001“, so meldet es die API) bekommt den Preis des Namens ohne Stempel", () => {
  const u = { in: 1e6, out: 1e6, cr: 1e6, cw: 1e6, wf: 0 };
  assertEqual(costOf("claude-haiku-4-5-20251001", u), costOf("claude-haiku-4-5", u));
  assert(costOf("claude-haiku-4-5-20251001", u) > 0, "nicht mehr 0 $");
  assertEqual(costOf("gpt-9000-20251001", u), null, "unbekannt bleibt unbekannt");
  // Marcels echtes Protokoll (27.10.–8.11.2026, 5 Aufrufe): vorher 5 × „ohne Preis“, 0 $
  const s = summarizeUsage([
    { t: "2026-10-27T16:03:37.073Z", a: "assistant", m: "claude-haiku-4-5-20251001", in: 32, out: 280, cr: 0, cw: 6356, wf: 0 },
    { t: "2026-10-27T16:04:08.626Z", a: "assistant", m: "claude-haiku-4-5-20251001", in: 368, out: 848, cr: 6356, cw: 0, wf: 0 },
  ]);
  assertEqual(s.total.unpriced, 0);
  assert(Math.abs(s.total.cost - (400 * 1 + 1128 * 5 + 6356 * 1.25 + 6356 * 0.1) / 1e6) < 1e-12);
});

test("#79: Haiku 5.5 hat einen Preis; alte Haiku-4.5-Einträge im Protokoll behalten ihren", () => {
  const u = { in: 25000, out: 25000, cr: 25000, cw: 25000, wf: 0 }; // zusammen 75K Eingabe → normaler Preis
  // Haiku 5.5: $0.10 rein + $0.50 raus + $0.125 Cache schreiben + $0.01 Cache lesen
  assert(Math.abs(costOf("claude-haiku-5-5", u) - 0.735 * 0.025) < 1e-12, String(costOf("claude-haiku-5-5", u)));
  const s = summarizeUsage([
    { t: "2026-11-20T10:00:00Z", a: "assistant", m: "claude-haiku-5-5", in: 1000, out: 500, cr: 0, cw: 0, wf: 0 },
    { t: "2026-10-27T16:03:37.073Z", a: "assistant", m: "claude-haiku-4-5-20251001", in: 1000, out: 500, cr: 0, cw: 0, wf: 0 },
  ]);
  assertEqual(s.total.unpriced, 0, "beide Generationen bepreist");
  assert(Math.abs(s.total.cost - ((1000 * 0.1 + 500 * 0.5) + (1000 * 1 + 500 * 5)) / 1e6) < 1e-12);
});

test("Q3: costOf — Listenpreis inkl. Cache-Schreiben/-Lesen; unbekanntes Modell → null", () => {
  // Haiku 4.5: 1 Mio rein ($1) + 1 Mio raus ($5) + 1 Mio Cache gelesen ($0.10) + 1 Mio geschrieben ($1.25)
  const c = costOf("claude-haiku-4-5", { in: 1e6, out: 1e6, cr: 1e6, cw: 1e6, wf: 0 });
  assert(Math.abs(c - 7.35) < 1e-9, String(c));
  assert(Math.abs(costOf("claude-sonnet-5-5", { in: 2500, out: 800, cr: 0, cw: 0, wf: 0 }) - 0.013) < 1e-9);
  assertEqual(costOf("gpt-9000", { in: 1, out: 1, cr: 0, cw: 0, wf: 0 }), null);
});

test("Q3: summarizeUsage — pro Aktion, meiste Aufrufe zuerst; Ø-Eingabe zählt den Cache-Anteil mit", () => {
  const log = [
    { t: "2026-10-26T10:00:00Z", a: "assistant", m: "claude-haiku-4-5", in: 5000, out: 400, cr: 0, cw: 0, wf: 0 },
    { t: "2026-10-26T10:01:00Z", a: "assistant", m: "claude-haiku-4-5", in: 100, out: 600, cr: 4900, cw: 0, wf: 0 },
    { t: "2026-10-26T10:02:00Z", a: "capture.url", m: "claude-sonnet-5-6", in: 15000, out: 800, cr: 0, cw: 0, wf: 1 },
    { t: "2026-10-26T10:03:00Z", a: "other", m: "unbekannt", in: 10, out: 10 },
  ];
  const s = summarizeUsage(log);
  assertDeepEqual(s.rows.map((r) => r.action), ["assistant", "capture.url", "other"]);
  const a = s.rows[0];
  assertEqual(a.calls, 2);
  assertEqual(a.avgIn, 5000, "(5000 + 100 + 4900) / 2");
  assertEqual(a.avgOut, 500);
  assertEqual(a.cr, 4900);
  assertEqual(s.rows[2].unpriced, 1);
  assertEqual(s.rows[2].cost, 0);
  assertEqual(s.total.calls, 4);
  assertEqual(s.total.wf, 1);
  assertEqual(s.since, "2026-10-26T10:00:00Z");
  assertDeepEqual(summarizeUsage([]).total.calls, 0);
});

test("Q3: Protokoll — nur Zahlen, älteste fallen nach MAX_ENTRIES raus, Zurücksetzen leert", () => {
  clearUsage();
  const e = recordUsage({ action: "planner", model: "claude-haiku-4-5", usage: { in: 1, out: 2, cr: 0, cw: 0, wf: 0 }, now: "2026-10-26T00:00:00Z" });
  assertDeepEqual(e, { t: "2026-10-26T00:00:00Z", a: "planner", m: "claude-haiku-4-5", in: 1, out: 2, cr: 0, cw: 0, wf: 0 });
  for (let i = 0; i < MAX_ENTRIES + 5; i++) recordUsage({ action: "assistant", model: "claude-haiku-4-5", usage: normalizeUsage({ input_tokens: i }) });
  const log = getUsageLog();
  assertEqual(log.length, MAX_ENTRIES);
  assertEqual(log[0].a, "assistant", "der erste (planner) ist rausgefallen");
  assertEqual(log[log.length - 1].in, MAX_ENTRIES + 4);
  clearUsage();
  assertDeepEqual(getUsageLog(), []);
});

/* ---------- complete(): Runden summieren, protokollieren, Ablehnung ---------- */

async function withFetch(responses, fn) {
  const prev = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const data = responses.shift();
    return { ok: true, status: 200, json: async () => data };
  };
  gate.setKey("sk-ant-test-usage");
  clearUsage();
  try { return await fn(sent); } finally { globalThis.fetch = prev; gate.clearKey(); clearUsage(); }
}

test("Q3: complete — Verbrauch aller pause_turn-Runden wird summiert und EINMAL mit Aktion protokolliert", async () => {
  await withFetch([
    { model: "claude-sonnet-5-6", stop_reason: "pause_turn", content: [{ type: "thinking", thinking: "" }, { type: "server_tool_use", id: "s1", name: "web_fetch", input: {} }], usage: { input_tokens: 3000, output_tokens: 100, server_tool_use: { web_fetch_requests: 1 } } },
    { model: "claude-sonnet-5-6", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"name":"X"}' }], usage: { input_tokens: 9000, output_tokens: 700 } },
  ], async (sent) => {
    const res = await complete({ messages: [{ role: "user", content: "URL" }], task: "capture", action: "capture.url" });
    assertEqual(res.text, '{"name":"X"}', "Text nach Block-Typ gelesen, leere thinking-Blöcke ignoriert");
    assertDeepEqual(res.usage, { in: 12000, out: 800, cr: 0, cw: 0, wf: 1 });
    assertEqual(sent.length, 2);
    assertEqual(sent[0].headers["anthropic-beta"], FALLBACK_BETA);
    assertEqual(sent[1].body.messages.length, 2, "Runde 2 schickt die Assistenten-Blöcke unverändert zurück");
    assertEqual(sent[1].body.messages[1].content[0].type, "thinking");
    const log = getUsageLog();
    assertEqual(log.length, 1);
    assertEqual(log[0].a, "capture.url");
    assertEqual(log[0].m, "claude-sonnet-5-6");
    assertEqual(log[0].in, 12000);
  });
});

test("Q3: complete — bei Fallback zählt das antwortende Modell; ohne action → „other“", async () => {
  await withFetch([
    { model: "claude-sonnet-5", stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: { input_tokens: 10, output_tokens: 5 } },
  ], async () => {
    await complete({ messages: [{ role: "user", content: "x" }], task: "fridge" });
    const [e] = getUsageLog();
    assertEqual(e.m, "claude-sonnet-5");
    assertEqual(e.a, "other");
  });
});

test("complete: Ablehnung (stop_reason refusal) → AiError „refusal“, Verbrauch trotzdem protokolliert", async () => {
  await withFetch([
    { model: "claude-sonnet-5-6", stop_reason: "refusal", stop_details: { type: "refusal", category: "general_harms" }, content: [], usage: { input_tokens: 50, output_tokens: 0 } },
  ], async () => {
    let err = null;
    try { await complete({ messages: [{ role: "user", content: "x" }], task: "capture", action: "capture.photo" }); } catch (e) { err = e; }
    assert(err instanceof AiError, "AiError erwartet");
    assertEqual(err.kind, "refusal");
    assertEqual(getUsageLog()[0].a, "capture.photo");
  });
});

test("#79: Ablehnung auf Haiku 5.5 (Chat, ohne Fallback) → AiError „refusal“, kein Absturz", async () => {
  await withFetch([
    { model: "claude-haiku-5-5", stop_reason: "refusal", content: [], usage: { input_tokens: 50, output_tokens: 0 } },
  ], async (sent) => {
    let err = null;
    try { await complete({ system: "SYS", messages: [{ role: "user", content: "x" }], cacheSystem: true, action: "assistant" }); } catch (e) { err = e; }
    assert(err instanceof AiError, "AiError erwartet");
    assertEqual(err.kind, "refusal");
    assert(!("fallbacks" in sent[0].body));
    assertEqual(getUsageLog()[0].m, "claude-haiku-5-5");
  });
});

test("Q2: complete — Assistent sendet den System-Prompt mit cache_control, Cache-Lesen landet im Protokoll", async () => {
  await withFetch([
    { model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "{}" }], usage: { input_tokens: 40, output_tokens: 20, cache_read_input_tokens: 4800 } },
  ], async (sent) => {
    await complete({ system: "SYS", messages: [{ role: "user", content: "Hallo" }], cacheSystem: true, action: "assistant" });
    assertEqual(sent[0].body.system[0].cache_control.type, "ephemeral");
    assert(!sent[0].headers["anthropic-beta"], "Haiku 5.5: kein Beta-Header");
    assertEqual(getUsageLog()[0].cr, 4800);
  });
});

test("Sonnet 5.6 und 5.5: gleicher Preis, Cache-Lesen für $0.10", () => {
  const u = { in: 1e6, out: 1e6, cr: 1e6, cw: 1e6, wf: 0 };
  assert(Math.abs(costOf("claude-sonnet-5-6", u) - 14.6) < 1e-9, String(costOf("claude-sonnet-5-6", u)));
  assert(Math.abs(costOf("claude-sonnet-5-5", u) - 14.6) < 1e-9);
});

test("Kosten diesen Monat: nur Einträge aus dem laufenden Kalendermonat", () => {
  const log = [{ t: "2026-11-30T12:00:00", a: "x" }, { t: "2026-12-01T12:00:00", a: "x" }, { t: "2026-12-21T12:00:00", a: "x" }, { t: "2025-12-05T12:00:00", a: "x" }, { t: "kaputt", a: "x" }];
  assertEqual(entriesOfMonth(log, new Date("2026-12-21T18:00:00")).length, 2);
  assertEqual(entriesOfMonth(null).length, 0);
});

/* ---------- US-12: Monatsausgaben und Warnbetrag ---------- */

const NOW = "2026-12-21T12:00:00";
const dollars = (n) => ({ in: n * 5e5, out: 0, cr: 0, cw: 0, wf: 0 }); // Sonnet 5.6: $2 pro 1 Mio. Eingabe
const spend = (n, now = NOW) => recordUsage({ action: "assistant", model: "claude-sonnet-5-6", usage: dollars(n), now });

test("US-12: Haiku 5.5 über 100K Eingabe-Tokens (inkl. Cache) kostet den höheren Preis für die ganze Anfrage", () => {
  const at = (u) => costOf("claude-haiku-5-5", { in: 0, out: 0, cr: 0, cw: 0, wf: 0, ...u });
  assert(Math.abs(at({ in: 100000, out: 1000 }) - 0.0105) < 1e-12, "genau 100K: normaler Preis");
  assert(Math.abs(at({ in: 1000, cr: 100000, out: 1000 }) - (1000 * 0.5 + 100000 * 0.05 + 1000 * 2.5) / 1e6) < 1e-12);
});

test("US-12: Warnbetrag — Standard 5, leer/0 = keine Warnung, Unsinn wird nicht gespeichert", () => {
  assertEqual(getLimit(), DEFAULT_LIMIT);
  assertEqual(DEFAULT_LIMIT, 5);
  for (const bad of ["-1", "abc", "1e9", "0.004"]) assertEqual(setLimit(bad), false, bad);
  assertEqual(getLimit(), 5);
  assert(setLimit("2.5"));
  assertEqual(getLimit(), 2.5);
  assert(setLimit(""));
  assertEqual(getLimit(), 0);
  setLimit(DEFAULT_LIMIT);
});

test("US-12: der Hinweis kommt genau bei dem Aufruf, der den Warnbetrag erreicht; neuer Monat zählt neu", () => {
  clearUsage();
  const seen = [];
  onLimitReached((s) => seen.push(s.cost));
  try {
    spend(20, "2026-11-30T12:00:00");
    assertEqual(seen.length, 1, "November");
    spend(3);
    assertEqual(seen.length, 1, "Dezember beginnt bei 0");
    spend(2);
    assertDeepEqual(seen, [20, 5]);
    spend(1);
    assertEqual(seen.length, 2, "nicht bei jedem weiteren Aufruf");
    const s = spendOfMonth(getUsageLog(), new Date(NOW));
    assertDeepEqual(s, { cost: 6, calls: 3, limit: 5, over: true });
    setLimit("");
    assertEqual(spendOfMonth(getUsageLog(), new Date(NOW)).over, false);
    spend(100);
    assertEqual(seen.length, 2, "ohne Warnbetrag kein Hinweis");
  } finally { onLimitReached(null); setLimit(DEFAULT_LIMIT); clearUsage(); }
});

test("US-12: 600 Aufrufe in einem Monat zählen alle mit", () => {
  clearUsage();
  for (let i = 0; i < 600; i++) spend(0.01);
  assertEqual(spendOfMonth(getUsageLog(), new Date(NOW)).calls, 600);
  clearUsage();
});

test("US-12: bricht eine spätere Runde ab, ist die bezahlte erste Runde trotzdem protokolliert", async () => {
  await withFetch([
    { model: "claude-sonnet-5-6", stop_reason: "pause_turn", content: [], usage: { input_tokens: 3000, output_tokens: 100 } },
  ], async () => {
    const ok = globalThis.fetch;
    let n = 0;
    globalThis.fetch = (...a) => (n++ ? Promise.reject(new Error("offline")) : ok(...a));
    let err = null;
    try { await complete({ messages: [{ role: "user", content: "URL" }], task: "capture", action: "capture.url" }); } catch (e) { err = e; }
    assertEqual(err && err.kind, "offline");
    assertEqual(getUsageLog().length, 1);
    assertEqual(getUsageLog()[0].in, 3000);
  });
});
