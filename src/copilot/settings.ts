/**
 * Copilot settings: which model answers (Claude or a local model), the
 * Claude options, the local server, and data sharing. Kept apart from the
 * clients so the Anthropic SDK only loads when someone asks Claude.
 */

/**
 * Claude models with a rough cost per question. Estimates assume about 6,000
 * tokens in and 3,000 out (a typical snapshot plus reasoning) at Anthropic's
 * listed prices: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50
 * per million tokens. Larger projects and higher effort cost more.
 */
export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (default, most capable)", cost: "roughly $0.05 to $0.15 per question" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (faster)", cost: "roughly $0.02 to $0.08 per question" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, lowest cost)", cost: "well under $0.01 per question" },
] as const;

export type Effort = "low" | "medium" | "high";

/** Where answers come from. "none" means the app's own checks only. */
export type ProviderKind = "none" | "claude" | "local";

/** Who is asking: a phase agent, or the DMAIC Lead that coordinates them. */
export type Role = "agent" | "lead";

export const LOCAL_PRESETS = {
  // Ollama is called through its own API, which lets the app set a large enough context window.
  ollama: { label: "Ollama", baseUrl: "http://localhost:11434" },
  lmstudio: { label: "LM Studio", baseUrl: "http://localhost:1234/v1" },
  custom: { label: "Other (OpenAI-compatible server)", baseUrl: "http://localhost:8080/v1" },
} as const;

export type LocalPreset = keyof typeof LOCAL_PRESETS;

export interface LocalSettings {
  preset: LocalPreset;
  /** Server address: Ollama's own (http://localhost:11434), or an OpenAI-compatible one ending in /v1. */
  baseUrl: string;
  model: string;
  /** Only some servers (vLLM, LiteLLM) need one. */
  apiKey: string;
}

export interface AiSettings {
  /** Model used by the five phase agents. */
  agents: ProviderKind;
  /** Model used by the DMAIC Lead to plan and combine. */
  lead: ProviderKind;
  apiKey: string;
  remember: boolean;
  model: string;
  effort: Effort;
  local: LocalSettings;
  /** Send the first ten worksheet rows as well as column summaries. */
  shareRows: boolean;
}

const KEY = "leanstats.v1.ai";
let sessionKeys = { claude: "", local: "" };

const kind = (v: unknown): ProviderKind | null => (v === "local" || v === "claude" || v === "none" ? v : null);

function loadLocal(stored: Partial<LocalSettings> | undefined, remember: boolean): LocalSettings {
  const preset: LocalPreset = stored?.preset && stored.preset in LOCAL_PRESETS ? stored.preset : "ollama";
  return {
    preset,
    baseUrl: typeof stored?.baseUrl === "string" && stored.baseUrl.trim() ? stored.baseUrl : LOCAL_PRESETS[preset].baseUrl,
    model: typeof stored?.model === "string" ? stored.model : "",
    apiKey: remember && stored?.apiKey ? stored.apiKey : sessionKeys.local,
  };
}

export function loadAiSettings(): AiSettings {
  let stored: Partial<AiSettings> = {};
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    stored = {};
  }
  const remember = stored.remember === true;
  const apiKey = remember && stored.apiKey ? stored.apiKey : sessionKeys.claude;
  // Settings saved before the provider choice existed meant Claude when a key was kept.
  const fallback: ProviderKind = stored.apiKey ? "claude" : "none";
  return {
    agents: kind(stored.agents) ?? fallback,
    lead: kind(stored.lead) ?? fallback,
    apiKey,
    remember,
    model: MODELS.some((m) => m.id === stored.model) ? stored.model! : MODELS[0].id,
    effort: stored.effort === "low" || stored.effort === "medium" ? stored.effort : "high",
    local: loadLocal(stored.local, remember),
    shareRows: stored.shareRows !== false,
  };
}

/** Keys are kept only in memory unless the user asks to remember them on this computer. */
export function saveAiSettings(s: AiSettings): void {
  sessionKeys = { claude: s.apiKey, local: s.local.apiKey };
  const toStore = { ...s, apiKey: s.remember ? s.apiKey : "", local: { ...s.local, apiKey: s.remember ? s.local.apiKey : "" } };
  try {
    localStorage.setItem(KEY, JSON.stringify(toStore));
  } catch {
    // Storage blocked: settings last for this session only.
  }
}

export function providerFor(settings: AiSettings, role: Role): ProviderKind {
  return role === "lead" ? settings.lead : settings.agents;
}

/** Why the model for this role cannot be used yet, or null when it is ready. */
export function notReadyReason(settings: AiSettings, role: Role): string | null {
  const kind = providerFor(settings, role);
  if (kind === "none") return "No model is set up. Choose Claude or a model on this computer in the model settings.";
  if (kind === "claude") {
    return settings.apiKey.trim() ? null : "Add an Anthropic API key in the model settings.";
  }
  if (!settings.local.baseUrl.trim()) return "Add the address of your local model server in the model settings.";
  if (!settings.local.model.trim()) return "Choose a local model in the model settings.";
  return null;
}

/** A short name for who answers, e.g. "Claude Opus 5.5" or "llama3.1 (Ollama)". */
export function providerLabel(settings: AiSettings, role: Role): string {
  const kind = providerFor(settings, role);
  if (kind === "none") return "no model";
  if (kind === "claude") {
    return (MODELS.find((m) => m.id === settings.model)?.label ?? settings.model).replace(/\s*\(.*\)$/, "");
  }
  return `${settings.local.model || "local model"} (${LOCAL_PRESETS[settings.local.preset].label.replace(/\s*\(.*\)$/, "")})`;
}

/** Where a request for this role is sent, for the privacy note. */
export function destination(settings: AiSettings, role: Role): string {
  const kind = providerFor(settings, role);
  if (kind === "none") return "nowhere (no model is set up)";
  return kind === "claude" ? "Anthropic" : `your local server at ${settings.local.baseUrl}`;
}

/** The cost note for the chosen Claude model. */
export function claudeCost(settings: AiSettings): string {
  return MODELS.find((m) => m.id === settings.model)?.cost ?? "";
}
