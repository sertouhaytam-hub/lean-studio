/**
 * A model running on this computer. Project data stays here.
 *
 * Two ways in:
 * - Ollama, through its own API (/api/chat). That API lets the app set the
 *   context window; through Ollama's OpenAI-style address the default window
 *   can be small enough that the start of the prompt (the instructions) is
 *   silently dropped.
 * - LM Studio, llama.cpp, vLLM and others, through the OpenAI-compatible
 *   /v1/chat/completions.
 *
 * Local models are less reliable at structured output than Claude, so every
 * reply is cleaned (code fences, <think> blocks), checked against the same
 * schema, and retried once with the validation problems if it does not fit.
 */
import { z } from "zod/v4";
import type { LocalSettings } from "../settings";
import { CopilotError, type LlmProvider, type StructuredRequest } from "./types";

type Fetch = typeof fetch;

const TIMEOUT_MS = 300_000;
/** Context window asked of Ollama: room for the instructions, the snapshot and the reply. */
export const OLLAMA_CONTEXT = 8192;

function base(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

const isOllama = (s: LocalSettings) => s.preset === "ollama";
/** Ollama's own API sits at the server root, even if the address was entered with /v1. */
const ollamaRoot = (s: LocalSettings) => base(s.baseUrl).replace(/\/v1$/i, "");

function headers(s: LocalSettings): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (s.apiKey.trim()) h.Authorization = `Bearer ${s.apiKey.trim()}`;
  return h;
}

function origin(): string {
  return typeof location !== "undefined" ? location.origin : "this page's address";
}

function unreachable(s: LocalSettings): CopilotError {
  const where = base(s.baseUrl);
  if (isOllama(s)) {
    return new CopilotError(`Could not reach Ollama at ${where}. Check that Ollama is running (its icon is in the taskbar). If it is, it is blocking this page: set the OLLAMA_ORIGINS environment variable to ${origin()}, then quit Ollama and start it again. The model settings show the exact command.`);
  }
  if (s.preset === "lmstudio") {
    return new CopilotError(`Could not reach LM Studio at ${where}. In LM Studio, open the Developer tab, start the server and turn on "Enable CORS".`);
  }
  return new CopilotError(`Could not reach ${where}. Check that the server is running and allows requests from ${origin()} (CORS).`);
}

/** The user's stop button, plus a time limit. */
function withTimeout(signal?: AbortSignal): { signal: AbortSignal; timedOut: () => boolean; done: () => void } {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  return {
    signal: ctrl.signal,
    timedOut: () => timedOut,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

/** Index of the brace that closes the object opening at `start`, skipping braces inside strings. */
function closingBrace(t: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return -1;
}

/** Pulls the first JSON object out of a reply that may include reasoning, code fences or chatter. */
export function extractJson(text: string): unknown {
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  for (let start = t.indexOf("{"); start >= 0; start = t.indexOf("{", start + 1)) {
    const end = closingBrace(t, start);
    if (end < 0) break;
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      // Not valid JSON from here; try the next opening brace.
    }
  }
  throw new SyntaxError("No JSON object in the reply.");
}

/**
 * Small models often leave out empty sections. Fill top-level fields the
 * schema allows to be empty (lists, nullable objects) before checking.
 */
export function fillEmptySections(value: unknown, jsonSchema: Record<string, unknown>): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const props = (jsonSchema.properties ?? {}) as Record<string, Record<string, unknown>>;
  const out = { ...(value as Record<string, unknown>) };
  for (const [key, prop] of Object.entries(props)) {
    if (key in out) continue;
    if (prop.type === "array") out[key] = [];
    else if (Array.isArray(prop.anyOf) && prop.anyOf.some((p) => (p as { type?: string }).type === "null")) out[key] = null;
  }
  return out;
}

function issuesText(error: z.ZodError): string {
  return error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(top level)"}: ${i.message}`).join("; ");
}

type Message = { role: string; content: string };

/** The two request shapes: Ollama's own API, or the OpenAI-compatible one. */
interface Wire {
  url: string;
  body(messages: Message[], schema: Record<string, unknown>, name: string, strictFormat: boolean, maxTokens?: number): Record<string, unknown>;
  read(data: unknown): { text: string; cutOff: boolean };
}

function wireFor(s: LocalSettings): Wire {
  const model = s.model.trim();
  if (isOllama(s)) {
    return {
      url: `${ollamaRoot(s)}/api/chat`,
      body: (messages, schema, _name, strictFormat, maxTokens) => ({
        model,
        messages,
        stream: false,
        // A JSON schema constrains the output; older Ollama versions only know "json".
        format: strictFormat ? schema : "json",
        options: { temperature: 0.2, num_ctx: OLLAMA_CONTEXT, ...(maxTokens ? { num_predict: maxTokens } : {}) },
      }),
      read: (data) => {
        const d = data as { message?: { content?: unknown }; done_reason?: string } | null;
        return { text: typeof d?.message?.content === "string" ? d.message.content : "", cutOff: d?.done_reason === "length" };
      },
    };
  }
  return {
    url: `${base(s.baseUrl)}/chat/completions`,
    body: (messages, schema, name, strictFormat, maxTokens) => ({
      model,
      messages,
      temperature: 0.2,
      stream: false,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
      ...(strictFormat ? { response_format: { type: "json_schema", json_schema: { name, strict: true, schema } } } : {}),
    }),
    read: (data) => {
      const choice = (data as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] } | null)?.choices?.[0];
      const c = choice?.message?.content;
      const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (p as { text?: string })?.text ?? "").join("") : "";
      return { text, cutOff: choice?.finish_reason === "length" };
    },
  };
}

export function localProvider(settings: LocalSettings, fetchImpl: Fetch = fetch): LlmProvider {
  const wire = wireFor(settings);

  async function post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const t = withTimeout(signal);
    try {
      return await fetchImpl(wire.url, { method: "POST", headers: headers(settings), body: JSON.stringify(body), signal: t.signal });
    } catch (e) {
      if (t.timedOut()) throw new CopilotError("The local model took longer than 5 minutes. Try a smaller model, or ask for less at once.");
      if (signal?.aborted || (e as Error)?.name === "AbortError") throw new CopilotError("Stopped.");
      throw unreachable(settings);
    } finally {
      t.done();
    }
  }

  async function failure(res: Response): Promise<CopilotError> {
    const raw = (await res.text().catch(() => "")).slice(0, 300);
    // Servers answer {"error": "..."} (Ollama) or {"error": {"message": "..."}} (OpenAI style), or plain text.
    let text = raw;
    try {
      const err = (JSON.parse(raw) as { error?: unknown }).error;
      if (typeof err === "string") text = err;
      else if (err && typeof err === "object" && typeof (err as { message?: unknown }).message === "string") text = (err as { message: string }).message;
    } catch {
      // Plain-text error body.
    }
    const model = settings.model.trim();
    if (res.status === 401 || res.status === 403) return new CopilotError("The local server refused the request. Check its API key in the model settings.");
    if (res.status === 404) {
      return isOllama(settings)
        ? new CopilotError(`Ollama does not have the model "${model}". Download it first: ollama pull ${model}`)
        : new CopilotError(`The local server could not find the model "${model}", or the address is wrong (${text || "not found"}). Press Test connection in the model settings.`);
    }
    return new CopilotError(`The local server returned an error (${res.status})${text ? `: ${text}` : "."}`);
  }

  return {
    async ask<T>({ system, context, history, message, schema, schemaName, maxTokens, signal }: StructuredRequest<T>): Promise<T> {
      if (!settings.model.trim()) throw new CopilotError("Choose a local model in the model settings first.");
      const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
      const past = history.slice(-4);
      while (past.length && past[0].role !== "user") past.shift();
      const messages: Message[] = [
        {
          role: "system",
          content: `${system}\n\nReply with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
        },
        ...past.map((t) => ({ role: t.role, content: t.text })),
        { role: "user", content: `${context}\n\n${message}` },
      ];
      // Most servers can hold the output to the schema; if one rejects that, ask without it.
      let strictFormat = true;
      let lastProblem = "";
      for (let attempt = 0; attempt < 2; attempt++) {
        let res = await post(wire.body(messages, jsonSchema, schemaName, strictFormat, maxTokens), signal);
        if (!res.ok && res.status === 400 && strictFormat) {
          strictFormat = false;
          res = await post(wire.body(messages, jsonSchema, schemaName, strictFormat, maxTokens), signal);
        }
        if (!res.ok) throw await failure(res);
        const { text, cutOff } = wire.read(await res.json().catch(() => null));
        if (cutOff) {
          throw new CopilotError(
            isOllama(settings)
              ? "The local model ran out of room before finishing. Ask for less at once, or choose a smaller model."
              : "The local model ran out of room before finishing. Raise the model's context length in your server settings (8192 or more), or ask for less at once.",
          );
        }
        let parsed: unknown;
        try {
          parsed = fillEmptySections(extractJson(text), jsonSchema);
        } catch {
          lastProblem = "the reply was not a JSON object";
          messages.push({ role: "assistant", content: text.slice(0, 4000) }, { role: "user", content: "That reply was not a single JSON object. Reply again with only the JSON object that matches the schema." });
          continue;
        }
        const checked = schema.safeParse(parsed);
        if (checked.success) return checked.data;
        lastProblem = issuesText(checked.error);
        messages.push({ role: "assistant", content: text.slice(0, 4000) }, { role: "user", content: `That reply did not match the required shape: ${lastProblem}. Reply again with only the corrected JSON object.` });
      }
      throw new CopilotError(`The local model's answer was not in the expected format, twice (${lastProblem}). Try a larger model, or one that supports structured (JSON) output.`);
    },
  };
}

/** The models the server offers, for the settings list and the connection test. */
export async function listLocalModels(settings: LocalSettings, fetchImpl: Fetch = fetch, signal?: AbortSignal): Promise<string[]> {
  if (!settings.baseUrl.trim()) throw new CopilotError("Enter the server address first.");
  const ollama = isOllama(settings);
  const url = ollama ? `${ollamaRoot(settings)}/api/tags` : `${base(settings.baseUrl)}/models`;
  const t = withTimeout(signal);
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: headers(settings), signal: t.signal });
  } catch {
    throw unreachable(settings);
  } finally {
    t.done();
  }
  if (res.status === 401 || res.status === 403) throw new CopilotError("The local server refused the request. Check its API key.");
  if (!res.ok) {
    throw new CopilotError(ollama
      ? `Ollama answered with an error (${res.status}). Check the address: it is usually http://localhost:11434.`
      : `The server answered with an error (${res.status}). Check that the address ends in /v1, for example http://localhost:1234/v1.`);
  }
  const data = (await res.json().catch(() => null)) as { data?: { id?: string }[]; models?: { name?: string; model?: string }[] } | null;
  const ids = ollama
    ? (data?.models ?? []).map((m) => m.name ?? m.model)
    : (data?.data ?? []).map((m) => m.id);
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))].sort((a, b) => a.localeCompare(b));
}
