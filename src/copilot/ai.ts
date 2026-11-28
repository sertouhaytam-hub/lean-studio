/**
 * Everything that talks to a model: a phase agent's answer, the DMAIC Lead's
 * plan and its combined report. Loaded on first use (with zod and the
 * providers), so opening the app stays quick.
 */
import type { LeadPriority, LeadStep, Project } from "../project/types";
import type { PhaseKey } from "../tools/types";
import { systemPrompt } from "./agents";
import { buildContext, type ContextScope } from "./context";
import { localFindings } from "./findings";
import { leadSystemPrompt, projectStatus, rulePlan, sanitizePlan } from "./orchestrator";
import { getProvider } from "./providers";
import { AgentReplySchema, LeadReportSchema, PlanSchema, type AgentReply } from "./schema";
import { providerFor, type AiSettings } from "./settings";

export { CopilotError } from "./providers";

/** Local models get the phase-scoped snapshot: it fits small context windows. */
export function agentScope(settings: AiSettings, requested: ContextScope): ContextScope {
  return providerFor(settings, "agent") === "local" ? "phase" : requested;
}

export interface AgentAsk {
  settings: AiSettings;
  project: Project;
  phase: PhaseKey;
  history: { role: "user" | "assistant"; text: string }[];
  message: string;
  scope?: ContextScope;
  signal?: AbortSignal;
}

export async function askAgent({ settings, project, phase, history, message, scope = "all", signal }: AgentAsk): Promise<AgentReply> {
  const provider = await getProvider(settings, "agent");
  return provider.ask({
    system: systemPrompt(phase),
    context: buildContext(project, phase, localFindings(project, phase), settings.shareRows, agentScope(settings, scope)),
    history,
    message,
    schema: AgentReplySchema,
    schemaName: "agent_reply",
    signal,
  });
}

function statusContext(project: Project, goal: string): string {
  const status = projectStatus(project).map((s) => ({
    phase: `${s.phase} (${s.name})`,
    tollgate: `${s.gatesDone} of ${s.gatesTotal} done`,
    stillOpen: s.openGates,
    savedResults: s.saved,
    openKaizenLoops: s.openLoops,
    problemsFound: s.problems,
    warnings: s.warnings,
  }));
  const charter = project.forms.charter as { problem?: string; ctq?: string; goal?: string } | undefined;
  const data = {
    project: project.name,
    charter: charter ? { problem: charter.problem ?? "", ctq: charter.ctq ?? "", goal: charter.goal ?? "" } : null,
    worksheet: project.dataset ? { name: project.dataset.name, columns: project.dataset.columns.map((c) => c.name) } : null,
    phases: status,
    openKaizenLoops: project.kaizen.filter((k) => k.status === "open").map((k) => k.detail),
    appSuggestedPlan: rulePlan(project, goal),
  };
  return `<project_status>\n${JSON.stringify(data)}\n</project_status>\n\n<goal>\n${goal.trim()}\n</goal>`;
}

/** Step 2 with a model. Falls back to the rule plan when the model's plan is unusable. */
export async function planWithModel(settings: AiSettings, project: Project, goal: string, signal?: AbortSignal): Promise<{ steps: LeadStep[]; reasoning: string }> {
  const provider = await getProvider(settings, "lead");
  const plan = await provider.ask({
    system: leadSystemPrompt(),
    context: statusContext(project, goal),
    history: [],
    message: "Plan which phase agents to ask, in order, to reach the goal.",
    schema: PlanSchema,
    schemaName: "lead_plan",
    maxTokens: 8000,
    signal,
  });
  return { steps: sanitizePlan(plan.steps, rulePlan(project, goal)), reasoning: plan.reasoning };
}

/** Step 4 with a model: one answer and the priorities across all the agents' replies. */
export async function combineWithModel(settings: AiSettings, goal: string, steps: LeadStep[], replies: (AgentReply | undefined)[], signal?: AbortSignal): Promise<{ summary: string; priorities: LeadPriority[] }> {
  const provider = await getProvider(settings, "lead");
  const answers = steps.map((s, i) => {
    const r = replies[i];
    return r
      ? { agent: s.agent, task: s.task, summary: r.summary, findings: r.findings, nextSteps: r.nextSteps, proposals: { fishboneCauses: r.fishboneCauses.length, countermeasures: r.countermeasures.map((c) => c.title), kanbanCards: r.kanbanCards.map((c) => c.card), charter: !!r.charter, sipoc: !!r.sipoc, ctqTree: r.ctqTree.length } }
      : { agent: s.agent, task: s.task, failed: true };
  });
  const report = await provider.ask({
    system: leadSystemPrompt(),
    context: `<goal>\n${goal.trim()}\n</goal>\n\n<agent_answers>\n${JSON.stringify(answers)}\n</agent_answers>`,
    history: [],
    message: "Combine the agents' answers into one reply to the goal, with priorities.",
    schema: LeadReportSchema,
    schemaName: "lead_report",
    maxTokens: 8000,
    signal,
  });
  return { summary: report.summary, priorities: report.priorities.slice(0, 5) };
}
