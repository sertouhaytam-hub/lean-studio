/** Picks the model for a role: Claude (SDK loaded on first use) or the local server. */
import { notReadyReason, providerFor, type AiSettings, type Role } from "../settings";
import { localProvider } from "./local";
import { CopilotError, type LlmProvider } from "./types";

export { CopilotError } from "./types";
export type { LlmProvider, StructuredRequest } from "./types";

export async function getProvider(settings: AiSettings, role: Role): Promise<LlmProvider> {
  const reason = notReadyReason(settings, role);
  if (reason) throw new CopilotError(reason);
  if (providerFor(settings, role) === "local") return localProvider(settings.local);
  // The Anthropic SDK loads only when Claude is used, keeping the app quick to open.
  const { claudeProvider } = await import("./claude");
  return claudeProvider(settings);
}
