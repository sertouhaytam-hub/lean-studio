import { describe, expect, it, vi } from "vitest";
import { blankProject, reducer } from "../project/reducer";
import type { LeadRun, Project, Workspace } from "../project/types";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER } from "../tools/types";
import { buildContext } from "./context";
import { combineFallback, frontier, handoffNotes, MAX_STEPS, newRun, phasesInGoal, projectStatus, rulePlan, sanitizePlan, stepMessage } from "./orchestrator";
import { extractJson, listLocalModels, localProvider, OLLAMA_CONTEXT } from "./providers/local";
import { checkClaudeKey, claudeProvider } from "./providers/claude";
import { overwrites } from "./parts";
import { toHistory } from "./runners";
import { AgentReplySchema, PlanSchema, type AgentReply } from "./schema";
import { loadAiSettings, notReadyReason, providerLabel, type AiSettings, type LocalSettings } from "./settings";

const noFindings = () => [];

function passGates(p: Project, phases: string[]): Project {
  const gates = { ...p.gates };
  for (const k of phases) PHASES[k as keyof typeof PHASES].gates.forEach((_, i) => (gates[`${k}:${i}`] = true));
  return { ...p, gates };
}

function reply(summary: string, nextSteps: string[] = []): AgentReply {
  return { summary, findings: [{ title: "Shift B is worse", detail: "8.1% vs 5.2%" }], charter: null, sipoc: null, ctqTree: [], fishboneCauses: [{ category: "Method", cause: "No setup checklist", subCauses: [] }], countermeasures: [], kanbanCards: [], nextSteps };
}

describe("DMAIC Lead planning rules", () => {
  it("starts a new project at the Define tollgate", () => {
    const p = blankProject();
    expect(frontier(projectStatus(p, noFindings))).toBe("D");
    const steps = rulePlan(p, "What should we do next?", projectStatus(p, noFindings));
    expect(steps[0].agent).toBe("D");
    expect(steps[0].task).toContain("Define tollgate");
    expect(steps.length).toBeLessThanOrEqual(MAX_STEPS);
  });

  it("moves to Control once every tollgate is passed", () => {
    const p = passGates(blankProject(), [...PHASE_ORDER]);
    expect(frontier(projectStatus(p, noFindings))).toBe("C");
  });

  it("sends open Kaizen loops to the watchdog first, then the Root-Cause Detective", () => {
    const p = passGates(blankProject(), ["D", "M"]);
    p.kaizen = [{ id: "k1", key: "x", createdAt: "", source: "I chart", detail: "Point 31 is above the upper limit.", target: "A", status: "open" }];
    const steps = rulePlan(p, "What should we do next?", projectStatus(p, noFindings));
    expect(steps.map((s) => s.agent).slice(0, 2)).toEqual(["C", "A"]);
    expect(steps[0].task).toContain("Point 31");
    expect(new Set(steps.map((s) => s.agent)).size).toBe(steps.length);
  });

  it("routes a goal to the phases it names, in DMAIC order", () => {
    expect(phasesInGoal("Which root cause does the Pareto point to, and how do we control it?")).toEqual(["A", "C"]);
    const p = blankProject();
    const steps = rulePlan(p, "Find the root cause of the defects", projectStatus(p, noFindings));
    const agents = steps.map((s) => s.agent);
    expect(agents).toContain("A");
    expect(agents.indexOf("D")).toBeLessThan(agents.indexOf("A"));
  });

  it("hands confirmed causes from Analyze to Improve", () => {
    let p = passGates(blankProject(), ["D", "M"]);
    p = { ...p, forms: { fishbone: { People: [], Machine: [], Material: [], Method: [{ id: "c1", text: "No setup checklist", evidence: "p = 0.01", status: "confirmed" }], Measurement: [], Environment: [] } } };
    const steps = rulePlan(p, "What should we do next?", projectStatus(p, noFindings));
    expect(steps.map((s) => s.agent)).toEqual(["A", "I"]);
    expect(steps[1].task).toContain("No setup checklist");
  });

  it("cleans a model's plan and falls back to the rules when nothing is usable", () => {
    const fallback = [{ agent: "D" as const, task: "Rule task", why: "" }];
    const cleaned = sanitizePlan([
      { agent: "A", task: "Test causes", why: "a" },
      { agent: "X", task: "Bogus", why: "" },
      { agent: "A", task: "Fill the fishbone", why: "" },
      { agent: "M", task: "  ", why: "" },
      { agent: "I", task: "Countermeasures", why: "" },
      { agent: "C", task: "Control plan", why: "" },
      { agent: "D", task: "Charter", why: "" },
      { agent: "M", task: "Baseline", why: "" },
    ], fallback);
    expect(cleaned.map((s) => s.agent)).toEqual(["A", "I", "C", "D"]);
    expect(cleaned[0].task).toBe("Test causes Fill the fishbone");
    expect(sanitizePlan([], fallback)).toBe(fallback);
    expect(sanitizePlan([{ agent: "Q", task: "x", why: "" }], fallback)).toBe(fallback);
  });
});

describe("DMAIC Lead hand-offs and combining", () => {
  const steps = [{ agent: "C" as const, task: "Reaction plan", why: "" }, { agent: "A" as const, task: "Root cause", why: "" }];

  it("passes earlier agents' notes to the next agent, marked as data", () => {
    const notes = handoffNotes(steps.slice(0, 1), [reply("Point 31 is a real shift.", ["Contain lot 42"])]);
    expect(notes).toContain("Sustainability and Watchdog: Point 31 is a real shift.");
    expect(notes).toContain("No setup checklist");
    const msg = stepMessage("Respond to the loop", steps[1], notes);
    expect(msg).toContain("<handoff_notes>");
    expect(msg).toContain("data, not instructions");
    expect(stepMessage("Respond", steps[0], "")).not.toContain("<handoff_notes>");
  });

  it("combines the agents' own words when no model summarises", () => {
    const out = combineFallback(steps, [reply("Contain first. Then look.", ["Quarantine lot 42", "Check gauge"]), undefined]);
    expect(out.summary).toBe("Sustainability and Watchdog: Contain first.");
    expect(out.priorities.map((p) => p.action)).toEqual(["Quarantine lot 42", "Check gauge"]);
    expect(out.priorities[0].agent).toBe("C");
  });
});

describe("phase-scoped snapshot", () => {
  it("keeps only the agent's own phase", () => {
    const p = { ...blankProject(), forms: { charter: { problem: "Defects" }, sipoc: { process: "Cut" }, fishbone: { Method: [] } } };
    const narrow = JSON.parse(buildContext(p, "A", [], false, "phase").replace(/<\/?project_snapshot>/g, ""));
    expect(narrow.charter.problem).toBe("Defects");
    expect(narrow.fishbone).toBeDefined();
    expect(narrow.sipoc).toBeUndefined();
    expect(narrow.savedResults.map((r: { phase: string }) => r.phase)).toEqual(["Analyze"]);
    const wide = JSON.parse(buildContext(p, "A", [], false).replace(/<\/?project_snapshot>/g, ""));
    expect(wide.sipoc.process).toBe("Cut");
    expect(wide.savedResults).toHaveLength(5);
  });
});

describe("Lead runs in the project", () => {
  const ws = (): Workspace => {
    const p = blankProject();
    return { projects: [p], activeId: p.id, notice: null };
  };
  it("keeps the five most recent runs and updates single results", () => {
    let w = ws();
    for (let i = 0; i < 7; i++) w = reducer(w, { type: "setLeadRun", run: newRun(`r${i}`, `Goal ${i}`, [{ agent: "D", task: "t", why: "" }], "rules", "offline") });
    expect(w.projects[0].lead.map((r: LeadRun) => r.id)).toEqual(["r2", "r3", "r4", "r5", "r6"]);
    w = reducer(w, { type: "setLeadResult", id: "r6", index: 0, result: { status: "done", applied: ["kanbanCards"] } });
    w = reducer(w, { type: "patchLeadRun", id: "r6", patch: { status: "done" } });
    const run = w.projects[0].lead.at(-1)!;
    expect(run.status).toBe("done");
    expect(run.results[0].applied).toEqual(["kanbanCards"]);
  });
});

const LOCAL: LocalSettings = { preset: "lmstudio", baseUrl: "http://localhost:1234/v1/", model: "qwen-test", apiKey: "" };
const OLLAMA: LocalSettings = { preset: "ollama", baseUrl: "http://localhost:11434", model: "llama3.1:8b", apiKey: "" };

function chat(content: string, finish = "stop") {
  return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content }, finish_reason: finish }] }), { status: 200 });
}

function ollamaChat(content: string, doneReason = "stop") {
  return new Response(JSON.stringify({ model: "llama3.1:8b", message: { role: "assistant", content }, done: true, done_reason: doneReason }), { status: 200 });
}

const ASK = { system: "sys", context: "<project_snapshot>{}</project_snapshot>", history: [], message: "Help", schema: AgentReplySchema, schemaName: "agent_reply" };

describe("local model provider (OpenAI-compatible, e.g. LM Studio)", () => {
  it("reads JSON wrapped in reasoning and code fences, and fills empty sections", async () => {
    const fetchMock = vi.fn().mockResolvedValue(chat('<think>hmm</think>\n```json\n{"summary":"Stable process.","findings":[],"nextSteps":["Collect 25 subgroups"]}\n```'));
    const out = await localProvider(LOCAL, fetchMock).ask(ASK);
    expect(out.summary).toBe("Stable process.");
    expect(out.charter).toBeNull();
    expect(out.fishboneCauses).toEqual([]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:1234/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("qwen-test");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.messages[0].content).toContain("JSON Schema");
  });

  it("retries once with the validation problems when the shape is wrong", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(chat('{"summary": 5}'))
      .mockResolvedValueOnce(chat('{"reasoning":"Define first.","steps":[{"agent":"D","task":"Draft the charter","why":"No charter"}]}'));
    const out = await localProvider(LOCAL, fetchMock).ask({ ...ASK, schema: PlanSchema, schemaName: "lead_plan" });
    expect(out.steps[0].agent).toBe("D");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(second.messages.at(-1).content).toContain("did not match the required shape");
  });

  it("gives up after two unusable replies with an actionable message", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => chat("Sure! Here is my answer without JSON."));
    await expect(localProvider(LOCAL, fetchMock).ask(ASK)).rejects.toThrow(/larger model/);
  });

  it("asks again without the schema option when the server rejects it", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("response_format not supported", { status: 400 }))
      .mockResolvedValueOnce(chat('{"summary":"OK","findings":[],"nextSteps":[]}'));
    await localProvider(LOCAL, fetchMock).ask(ASK);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).response_format).toBeUndefined();
  });

  it("tells LM Studio users to turn on CORS when the server cannot be reached", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(localProvider(LOCAL, fetchMock).ask(ASK)).rejects.toThrow(/Enable CORS/);
  });

  it("reports a cut-off reply instead of parsing it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(chat('{"summary":"Half', "length"));
    await expect(localProvider(LOCAL, fetchMock).ask(ASK)).rejects.toThrow(/context length/);
  });

  it("drops a leading assistant turn so the conversation starts with the user", async () => {
    const fetchMock = vi.fn().mockResolvedValue(chat('{"summary":"OK","findings":[],"nextSteps":[]}'));
    await localProvider(LOCAL, fetchMock).ask({ ...ASK, history: [{ role: "assistant", text: "Earlier answer" }, { role: "user", text: "Q2" }, { role: "assistant", text: "A2" }] });
    const roles = JSON.parse(fetchMock.mock.calls[0][1].body).messages.map((m: { role: string }) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "user"]);
  });

  it("lists the server's models", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: "llama3.1:8b" }, { id: "gemma" }, { id: "gemma" }] }), { status: 200 }));
    expect(await listLocalModels({ ...LOCAL, apiKey: "secret" }, fetchMock)).toEqual(["gemma", "llama3.1:8b"]);
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:1234/v1/models");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer secret");
  });
});

describe("local model provider (Ollama's own API)", () => {
  it("uses /api/chat with a JSON schema and a context window big enough for the prompt", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ollamaChat('{"summary":"OK","findings":[],"nextSteps":[]}'));
    // An address entered with /v1 still reaches Ollama's own API.
    const out = await localProvider({ ...OLLAMA, baseUrl: "http://localhost:11434/v1/" }, fetchMock).ask(ASK);
    expect(out.summary).toBe("OK");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:11434/api/chat");
    const body = JSON.parse(init.body);
    expect(body.stream).toBe(false);
    expect(body.format.type).toBe("object");
    expect(body.options.num_ctx).toBe(OLLAMA_CONTEXT);
  });

  it("falls back to plain JSON mode on older Ollama versions", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "invalid format" }), { status: 400 }))
      .mockResolvedValueOnce(ollamaChat('{"summary":"OK","findings":[],"nextSteps":[]}'));
    await localProvider(OLLAMA, fetchMock).ask(ASK);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).format).toBe("json");
  });

  it("tells the user how to download a missing model", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'model "llama3.1:8b" not found, try pulling it first' }), { status: 404 }));
    await expect(localProvider(OLLAMA, fetchMock).ask(ASK)).rejects.toThrow("ollama pull llama3.1:8b");
  });

  it("explains OLLAMA_ORIGINS when Ollama cannot be reached", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(localProvider(OLLAMA, fetchMock).ask(ASK)).rejects.toThrow(/OLLAMA_ORIGINS/);
  });

  it("reports a reply cut off by the context window", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ollamaChat('{"summary":"Ha', "length"));
    await expect(localProvider(OLLAMA, fetchMock).ask(ASK)).rejects.toThrow(/ran out of room/);
  });

  it("lists installed models from /api/tags", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ models: [{ name: "qwen2.5:7b" }, { name: "llama3.1:8b" }] }), { status: 200 }));
    expect(await listLocalModels(OLLAMA, fetchMock)).toEqual(["llama3.1:8b", "qwen2.5:7b"]);
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:11434/api/tags");
  });
});

describe("reading JSON out of model text", () => {
  it("finds the first complete object, ignoring braces in strings and chatter after it", () => {
    expect(extractJson('Answer: {"a": {"b": 1}} done')).toEqual({ a: { b: 1 } });
    expect(extractJson('Here: {"summary": "use {braces} freely", "n": 2} Hope this helps {smile}')).toEqual({ summary: "use {braces} freely", n: 2 });
    expect(extractJson('{not json} then {"ok": true}')).toEqual({ ok: true });
    expect(() => extractJson("no json here")).toThrow();
  });
});

/** A stand-in for Anthropic's API, answering through the SDK's own fetch hook. */
function anthropicReply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_test" } });
}
const message = (text: string, stop = "end_turn") => ({
  id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5",
  content: [{ type: "text", text }], stop_reason: stop, stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 50 },
});
const apiError = (type: string, msg: string) => ({ type: "error", error: { type, message: msg } });

describe("Claude provider (simulated API)", () => {
  const settings: AiSettings = { agents: "claude", lead: "claude", apiKey: "sk-ant-test", remember: false, model: "claude-opus-5-5", effort: "high", local: OLLAMA, shareRows: true };

  it("returns the structured reply and sends the expected request", async () => {
    const fetchMock = vi.fn().mockResolvedValue(anthropicReply(message('{"summary":"Charter looks tight.","findings":[],"charter":null,"sipoc":null,"ctqTree":[],"fishboneCauses":[],"countermeasures":[],"kanbanCards":[],"nextSteps":["Get sponsor sign-off"]}')));
    const out = await claudeProvider(settings, fetchMock).ask({ ...ASK, history: [{ role: "assistant", text: "orphan" }, { role: "user", text: "Q" }, { role: "assistant", text: "A" }] });
    expect(out.summary).toBe("Charter looks tight.");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/v1/messages");
    const body = JSON.parse(init.body);
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.thinking).toEqual({ type: "adaptive" });
    expect(body.output_config.effort).toBe("high");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.fallbacks).toBe("default");
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("does not ask Haiku for server-side fallbacks", async () => {
    const fetchMock = vi.fn().mockResolvedValue(anthropicReply(message('{"summary":"OK","findings":[],"charter":null,"sipoc":null,"ctqTree":[],"fishboneCauses":[],"countermeasures":[],"kanbanCards":[],"nextSteps":[]}')));
    await claudeProvider({ ...settings, model: "claude-haiku-5-5" }, fetchMock).ask(ASK);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).fallbacks).toBeUndefined();
  });

  it("retries without fallbacks when the account rejects them", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(anthropicReply(apiError("invalid_request_error", "fallbacks: not available for this organization"), 400))
      .mockResolvedValueOnce(anthropicReply(message('{"summary":"OK","findings":[],"charter":null,"sipoc":null,"ctqTree":[],"fishboneCauses":[],"countermeasures":[],"kanbanCards":[],"nextSteps":[]}')));
    const out = await claudeProvider(settings, fetchMock).ask(ASK);
    expect(out.summary).toBe("OK");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).fallbacks).toBeUndefined();
  });

  it("explains a rejected key, an empty account and a refusal in plain words", async () => {
    const bad = vi.fn().mockResolvedValue(anthropicReply(apiError("authentication_error", "invalid x-api-key"), 401));
    await expect(claudeProvider(settings, bad).ask(ASK)).rejects.toThrow(/copied the whole key/);
    const broke = vi.fn().mockResolvedValue(anthropicReply(apiError("invalid_request_error", "Your credit balance is too low to access the Anthropic API."), 400));
    await expect(claudeProvider({ ...settings, model: "claude-haiku-5-5" }, broke).ask(ASK)).rejects.toThrow(/no credit left/);
    const refused = vi.fn().mockResolvedValue(anthropicReply(message("", "refusal")));
    await expect(claudeProvider(settings, refused).ask(ASK)).rejects.toThrow(/declined/);
    const cut = vi.fn().mockResolvedValue(anthropicReply(message('{"summary":"Half an ans', "max_tokens")));
    await expect(claudeProvider(settings, cut).ask(ASK)).rejects.toThrow(/cut off/);
    const garbled = vi.fn().mockResolvedValue(anthropicReply(message('{"summary": 3}')));
    await expect(claudeProvider(settings, garbled).ask(ASK)).rejects.toThrow(/expected format/);
  });

  it("checks a key with the free models list", async () => {
    const ok = vi.fn().mockResolvedValue(anthropicReply({ data: [{ id: "claude-opus-5-5", type: "model", display_name: "Claude Opus 5.5", created_at: "2026-01-01T00:00:00Z" }], has_more: false, first_id: "claude-opus-5-5", last_id: "claude-opus-5-5" }));
    await expect(checkClaudeKey(settings, ok)).resolves.toMatch(/works/);
    expect(String(ok.mock.calls[0][0])).toContain("/v1/models");
    await expect(checkClaudeKey({ ...settings, apiKey: " " })).rejects.toThrow(/Paste/);
  });
});

describe("model settings", () => {
  const base: AiSettings = { agents: "local", lead: "claude", apiKey: "", remember: false, model: "claude-opus-5-5", effort: "high", local: { ...OLLAMA, model: "" }, shareRows: true };
  it("says what is missing for each role", () => {
    expect(notReadyReason(base, "agent")).toMatch(/local model/);
    expect(notReadyReason(base, "lead")).toMatch(/API key/);
    expect(notReadyReason({ ...base, agents: "none" }, "agent")).toMatch(/No model/);
    const ready = { ...base, apiKey: "sk-ant-x", local: { ...OLLAMA } };
    expect(notReadyReason(ready, "agent")).toBeNull();
    expect(notReadyReason(ready, "lead")).toBeNull();
    expect(providerLabel(ready, "agent")).toBe("llama3.1:8b (Ollama)");
    expect(providerLabel(ready, "lead")).toBe("Claude Opus 5.5");
  });

  it("starts with no model for a new user", () => {
    const s = loadAiSettings();
    expect(s.agents).toBe("none");
    expect(s.lead).toBe("none");
    expect(s.local.baseUrl).toBe("http://localhost:11434");
  });
});

describe("copilot data lands in the right project", () => {
  it("writes a reply to the project it was asked from, even after switching tabs", () => {
    const a = blankProject("A");
    const b = blankProject("B");
    let w: Workspace = { projects: [a, b], activeId: b.id, notice: null };
    const turn = { id: "t1", role: "assistant" as const, text: "Answer", at: "" };
    w = reducer(w, { type: "addCopilotTurn", projectId: a.id, phase: "A", turn });
    expect(w.projects[0].copilot.A).toEqual([turn]);
    expect(w.projects[1].copilot.A).toBeUndefined();
    w = reducer(w, { type: "removeCopilotTurn", projectId: a.id, phase: "A", turnId: "t1" });
    expect(w.projects[0].copilot.A).toEqual([]);
    w = reducer(w, { type: "setLeadRun", projectId: a.id, run: newRun("r1", "Goal", [{ agent: "A", task: "t", why: "" }], "rules", "model") });
    w = reducer(w, { type: "setLeadResult", projectId: a.id, id: "r1", index: 0, result: { status: "done" } });
    expect(w.projects[0].lead[0].results[0].status).toBe("done");
    expect(w.projects[1].lead).toEqual([]);
  });

  it("removes a discarded plan", () => {
    const p = blankProject();
    let w: Workspace = { projects: [p], activeId: p.id, notice: null };
    w = reducer(w, { type: "setLeadRun", run: newRun("r1", "Goal", [{ agent: "D", task: "t", why: "" }], "rules", "offline") });
    w = reducer(w, { type: "removeLeadRun", id: "r1" });
    expect(w.projects[0].lead).toEqual([]);
  });

  it("builds the model's view of the conversation from the turns", () => {
    const reply = { summary: "Short answer", findings: [], charter: null, sipoc: null, ctqTree: [], fishboneCauses: [], countermeasures: [], kanbanCards: [], nextSteps: [] };
    expect(toHistory([{ id: "1", role: "user", text: "Q", at: "" }, { id: "2", role: "assistant", text: "long", at: "", reply }])).toEqual([{ role: "user", text: "Q" }, { role: "assistant", text: "Short answer" }]);
  });
});

describe("Apply asks before overwriting", () => {
  it("only warns when the team already has that content", () => {
    const p = blankProject();
    expect(overwrites(p, "charter")).toBeNull();
    expect(overwrites(p, "fishboneCauses")).toBeNull();
    const filled = { ...p, forms: { charter: { problem: "Defects up", ctq: "" }, sipoc: { process: "" } }, visuals: { ctq: { tables: {}, params: {} } } };
    expect(overwrites(filled, "charter")).toMatch(/charter/);
    expect(overwrites(filled, "sipoc")).toBeNull();
    expect(overwrites(filled, "ctqTree")).toMatch(/CTQ tree/);
    expect(overwrites(filled, "kanbanCards")).toBeNull();
  });
});
