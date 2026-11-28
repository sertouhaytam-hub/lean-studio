/**
 * One interface for every model the copilots can use. Each request asks for a
 * reply in a fixed shape (a zod schema), and every provider returns that shape
 * already checked, so the rest of the app never handles raw model text.
 */
import type { z } from "zod/v4";

export interface StructuredRequest<T> {
  system: string;
  /** The project snapshot, sent with the message. */
  context: string;
  history: { role: "user" | "assistant"; text: string }[];
  message: string;
  schema: z.ZodType<T>;
  /** A short name for the reply shape, e.g. "agent_reply". */
  schemaName: string;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface LlmProvider {
  ask<T>(req: StructuredRequest<T>): Promise<T>;
}

/** An error with a message the user can act on. */
export class CopilotError extends Error {}
