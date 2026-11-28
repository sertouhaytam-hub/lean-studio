/**
 * Shape of every copilot reply. The model fills it through structured outputs, so
 * the app can show each suggestion with its own Apply button. Sections that do
 * not fit the request come back empty (or null).
 */
import { z } from "zod/v4";

export const SIX_M_LABELS = ["Man (people)", "Machine", "Material", "Method", "Measurement", "Mother Nature (environment)"] as const;
const LEVEL = z.enum(["High", "Medium", "Low"]);

export const AgentReplySchema = z.object({
  summary: z.string().describe("Two to five plain sentences answering the request. No markdown."),
  findings: z.array(z.object({
    title: z.string().describe("Short finding, under 10 words."),
    detail: z.string().describe("One or two sentences, citing numbers from the project data."),
  })).describe("Key observations grounded in the data provided."),
  charter: z.object({
    problem: z.string(),
    ctq: z.string(),
    businessCase: z.string(),
    goal: z.string(),
    inScope: z.string(),
    outOfScope: z.string(),
  }).nullable().describe("Project charter draft, only when asked to draft or improve the charter. Use [PLACEHOLDER] for facts you do not have."),
  sipoc: z.object({
    suppliers: z.array(z.string()),
    inputs: z.array(z.string()),
    process: z.array(z.string()).describe("4 to 7 high-level steps in order."),
    outputs: z.array(z.string()),
    customers: z.array(z.string()),
  }).nullable(),
  ctqTree: z.array(z.object({
    need: z.string().describe("Voice of the customer, in their words."),
    driver: z.string(),
    ctq: z.string().describe("A measurable characteristic."),
    spec: z.string().describe("Target or spec limit, or [YOUR TARGET]."),
  })),
  fishboneCauses: z.array(z.object({
    category: z.enum(SIX_M_LABELS),
    cause: z.string(),
    subCauses: z.array(z.string()),
  })),
  countermeasures: z.array(z.object({
    title: z.string(),
    addresses: z.string().describe("The root cause or problem it addresses."),
    impact: LEVEL,
    effort: LEVEL,
  })),
  kanbanCards: z.array(z.object({
    card: z.string(),
    priority: LEVEL,
    owner: z.string().describe("Role or name if known, else empty."),
  })),
  nextSteps: z.array(z.string()).describe("Up to four concrete next actions."),
});

export type AgentReply = z.infer<typeof AgentReplySchema>;

const AGENT_KEY = z.enum(["D", "M", "A", "I", "C"]);

/** The DMAIC Lead's plan: which phase agents to ask, in order. */
export const PlanSchema = z.object({
  reasoning: z.string().describe("One or two sentences on why this plan fits the goal and the project's state."),
  steps: z.array(z.object({
    agent: AGENT_KEY.describe("D = Define, M = Measure, A = Analyze, I = Improve, C = Control."),
    task: z.string().describe("The concrete request for that agent, in one to three sentences."),
    why: z.string().describe("Why this agent is needed, in under 15 words."),
  })).describe("One to four steps, in the order they should run. Later agents see what earlier ones found."),
});

export type LeadPlan = z.infer<typeof PlanSchema>;

/** The DMAIC Lead's combined answer after the agents have replied. */
export const LeadReportSchema = z.object({
  summary: z.string().describe("Three to five plain sentences answering the goal, drawing on all the agents' replies."),
  priorities: z.array(z.object({
    action: z.string().describe("One concrete action."),
    agent: AGENT_KEY.describe("The phase agent whose reply this action comes from."),
    why: z.string().describe("Why it matters, in under 20 words."),
  })).describe("Up to five actions, most important first. Resolve conflicts between agents here."),
});

export type LeadReport = z.infer<typeof LeadReportSchema>;
