/**
 * Claude, called straight from this browser to Anthropic's API with the
 * user's own key. Replies come back as structured outputs matching the
 * request's schema. This module (and the SDK) loads only on first use.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AiSettings } from "../settings";
import { CopilotError, type LlmProvider, type StructuredRequest } from "./types";

/** Models that accept server-side fallbacks when a request is declined. */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

function explain(e: unknown, model: string): Error {
  if (e instanceof Anthropic.APIUserAbortError) return new CopilotError("Stopped.");
  if (e instanceof Anthropic.AuthenticationError) return new CopilotError("The API key was not accepted. Check that you copied the whole key (it starts with sk-ant-) in the model settings.");
  if (e instanceof Anthropic.PermissionDeniedError) return new CopilotError(`This API key is not allowed to use ${model}. Choose another model in the model settings.`);
  if (e instanceof Anthropic.NotFoundError) return new CopilotError(`The model ${model} is not available to this API key. Choose another model in the model settings.`);
  if (e instanceof Anthropic.RateLimitError) return new CopilotError("Too many requests for this API key right now. Wait a minute and try again.");
  if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) return new CopilotError("Your Anthropic account has no credit left. Add credit at console.anthropic.com (Billing), then try again.");
  if (e instanceof Anthropic.BadRequestError) return new CopilotError(`Anthropic's API rejected the request: ${e.message}`);
  if (e instanceof Anthropic.InternalServerError) return new CopilotError("Anthropic's API had a temporary problem. Try again in a moment.");
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new CopilotError("The request took too long. Try again, or lower the effort in the model settings.");
  if (e instanceof Anthropic.APIConnectionError) return new CopilotError("Could not reach Anthropic's API. Check the internet connection, or whether a firewall blocks api.anthropic.com.");
  if (e instanceof Anthropic.APIError) return new CopilotError(`Anthropic's API returned an error (${e.status ?? "unknown"}): ${e.message}`);
  return e instanceof Error ? e : new CopilotError(String(e));
}

type Fetch = typeof fetch;

function client(settings: AiSettings, fetchImpl?: Fetch): Anthropic {
  return new Anthropic({ apiKey: settings.apiKey.trim(), dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 240_000, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
}

/** Checks the key with the free models list, so a beginner knows it works before asking anything. */
export async function checkClaudeKey(settings: AiSettings, fetchImpl?: Fetch): Promise<string> {
  if (!settings.apiKey.trim()) throw new CopilotError("Paste your Anthropic API key first.");
  try {
    await client(settings, fetchImpl).models.list({ limit: 1 });
    return "The key works. You can ask the agents now.";
  } catch (e) {
    throw explain(e, settings.model);
  }
}

export function claudeProvider(settings: AiSettings, fetchImpl?: Fetch): LlmProvider {
  return {
    async ask<T>({ system, context, history, message, schema, maxTokens, signal }: StructuredRequest<T>): Promise<T> {
      if (!settings.apiKey.trim()) throw new CopilotError("Add an Anthropic API key in the model settings first.");
      const api = client(settings, fetchImpl);
      // The conversation must start with a user turn.
      const past = history.slice(-6);
      while (past.length && past[0].role !== "user") past.shift();
      const messages: Anthropic.Beta.BetaMessageParam[] = [
        ...past.map((t) => ({ role: t.role, content: t.text })),
        { role: "user", content: `${context}\n\n${message}` },
      ];
      // `create` rather than `parse`: parse() reads the JSON before the stop reason can be
      // checked, so a declined or cut-off reply would surface as a JSON error.
      const { parse: parseOutput, ...format } = zodOutputFormat(schema);
      const base = {
        model: settings.model,
        max_tokens: maxTokens ?? 16000,
        // The system prompt is identical for every request of the same kind, so it is cached.
        system: [{ type: "text" as const, text: system, cache_control: { type: "ephemeral" as const } }],
        messages,
        thinking: { type: "adaptive" as const },
        output_config: { effort: settings.effort, format },
      };
      const withFallback = FALLBACK_MODELS.has(settings.model);
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await api.beta.messages.create(
          withFallback ? { ...base, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : base,
          { signal },
        );
      } catch (e) {
        // If an account or proxy rejects the fallback option, retry once without it.
        if (withFallback && e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message)) {
          try {
            response = await api.beta.messages.create(base, { signal });
          } catch (e2) {
            throw explain(e2, settings.model);
          }
        } else throw explain(e, settings.model);
      }
      if (response.stop_reason === "refusal") {
        const category = response.stop_details?.category;
        throw new CopilotError(`Claude declined this request${category ? ` (${category})` : ""}. Rephrase it, or ask about a different part of the project.`);
      }
      if (response.stop_reason === "max_tokens") throw new CopilotError("The reply was cut off because it was too long. Ask for less at once, or lower the effort in the model settings.");
      const text = response.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("");
      try {
        return parseOutput(text) as T;
      } catch {
        throw new CopilotError("Claude's reply was not in the expected format. Try again.");
      }
    },
  };
}
