/**
 * The DMAIC Lead tab: where the project stands, a goal, the plan (editable
 * before it runs), each agent's answer with its Apply buttons, and the
 * summary. The work itself runs in the drawer's LeadRunner (runners.ts).
 */
import { Dispatch, useMemo, useState } from "react";
import type { Action } from "../project/reducer";
import type { LeadRun, LeadStep, LeadStepResult, Project } from "../project/types";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER, type PhaseKey } from "../tools/types";
import { Button, Callout } from "../components/ui";
import { dateTimeLabel } from "../lib/format";
import { AGENTS } from "./agents";
import { localFindings } from "./findings";
import { frontier, LEAD, MAX_STEPS, projectStatus, type PhaseSnapshot } from "./orchestrator";
import { FindingCard, PhaseBadge, ReplyView, type Notify } from "./parts";
import { formatElapsed, useElapsed, type LeadRunner } from "./runners";
import { claudeCost, destination, notReadyReason, providerFor, providerLabel, type AiSettings } from "./settings";

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
  notify: Notify;
  settings: AiSettings;
  runner: LeadRunner;
  onOpenSettings: () => void;
}

const STATUS_LABEL: Record<LeadStepResult["status"], string> = { waiting: "Waiting", running: "Working…", done: "Done", failed: "Failed", skipped: "Skipped" };
const STAGES = ["Goal", "Check the plan", "Agents work", "Summary"];

function Stepper({ stage }: { stage: number }) {
  return (
    <ol className="lead-stepper" aria-label="DMAIC Lead steps">
      {STAGES.map((label, i) => (
        <li key={label} className={i === stage ? "is-on" : i < stage ? "is-done" : undefined} aria-current={i === stage ? "step" : undefined}>
          <span className="lead-stepper__n" aria-hidden="true">{i + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}

function StatusTable({ status, next }: { status: PhaseSnapshot[]; next: PhaseKey }) {
  return (
    <>
      <table className="table lead-status">
        <caption className="sr-only">Where each phase stands</caption>
        <thead><tr><th scope="col">Phase</th><th scope="col">Tollgate</th><th scope="col">Issues</th></tr></thead>
        <tbody>
          {status.map((s) => (
            <tr key={s.phase} className={s.phase === next ? "is-next" : undefined}>
              <th scope="row"><span className="lead-status__phase"><PhaseBadge phase={s.phase} />{s.name}{s.phase === next && <span className="lead-status__next">next</span>}</span></th>
              <td>{`${s.gatesDone} of ${s.gatesTotal}`}</td>
              <td>
                {s.problems.length + s.warnings.length + s.openLoops === 0 ? <span className="muted">None</span> : (
                  <span className="lead-status__issues" title={[...s.problems, ...s.warnings].join("\n")}>
                    {s.openLoops > 0 && <span className="pill pill--bad">{`${s.openLoops} Kaizen loop${s.openLoops === 1 ? "" : "s"}`}</span>}
                    {s.problems.length > 0 && <span className="pill pill--bad">{`${s.problems.length} problem${s.problems.length === 1 ? "" : "s"}`}</span>}
                    {s.warnings.length > 0 && <span className="pill pill--warn">{`${s.warnings.length} warning${s.warnings.length === 1 ? "" : "s"}`}</span>}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">A <b>tollgate</b> is the checklist that closes a phase. A <b>Kaizen loop</b> is a control chart signal the watchdog sent back for analysis.</p>
    </>
  );
}

function PlanEditor({ run, onChange }: { run: LeadRun; onChange: (steps: LeadStep[]) => void }) {
  const unused = PHASE_ORDER.filter((p) => !run.steps.some((s) => s.agent === p));
  const update = (i: number, patch: Partial<LeadStep>) => onChange(run.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: number) => {
    const steps = [...run.steps];
    const [s] = steps.splice(i, 1);
    steps.splice(i + by, 0, s);
    onChange(steps);
  };
  return (
    <ol className="lead-plan">
      {run.steps.map((s, i) => (
        <li key={s.agent} className="lead-step">
          <div className="lead-step__head">
            <span className="lead-step__n">{i + 1}</span>
            <PhaseBadge phase={s.agent} />
            <span className="lead-step__who">{AGENTS[s.agent].name}</span>
            <span className="spacer" />
            <button type="button" className="icon-btn" aria-label={`Move ${AGENTS[s.agent].name} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="icon-btn" aria-label={`Move ${AGENTS[s.agent].name} down`} title="Move down" disabled={i === run.steps.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="icon-btn" aria-label={`Remove ${AGENTS[s.agent].name} from the plan`} title="Remove from the plan" disabled={run.steps.length === 1} onClick={() => onChange(run.steps.filter((_, j) => j !== i))}>×</button>
          </div>
          {s.why && <span className="lead-step__why">{s.why}</span>}
          <label className="lead-step__label" htmlFor={`task-${s.agent}`}>What this agent is asked</label>
          <textarea id={`task-${s.agent}`} className="input" rows={3} value={s.task} onChange={(e) => update(i, { task: e.target.value })} />
        </li>
      ))}
      {unused.length > 0 && run.steps.length < MAX_STEPS && (
        <li className="lead-plan__add">
          <label className="field__label" htmlFor="lead-add">Add another agent (optional)</label>
          <select id="lead-add" className="input" value="" onChange={(e) => {
            const p = e.target.value as PhaseKey;
            if (p) onChange([...run.steps, { agent: p, task: `Help with: ${run.goal}`, why: "Added by you" }]);
          }}>
            <option value="">Choose an agent…</option>
            {unused.map((p) => <option key={p} value={p}>{`${AGENTS[p].name} (${PHASES[p].name})`}</option>)}
          </select>
        </li>
      )}
    </ol>
  );
}

/** One agent's answer. Open by default so the Apply buttons are in sight; the user can fold it. */
function StepResult({ run, index, project, dispatch, notify }: { run: LeadRun; index: number; project: Project; dispatch: Dispatch<Action>; notify: Notify }) {
  const s = run.steps[index];
  const r = run.results[index] ?? { status: "waiting" as const };
  const [open, setOpen] = useState(true);
  const findings = run.mode === "offline" && r.status === "done" ? localFindings(project, s.agent) : [];
  const setApplied = (key: string) => dispatch({ type: "setLeadResult", id: run.id, index, result: { ...r, applied: [...(r.applied ?? []), key] } });
  const hasBody = r.status !== "waiting" && r.status !== "skipped";
  return (
    <details className={`lead-result lead-result--${r.status}`} open={hasBody && open} onToggle={(e) => hasBody && setOpen(e.currentTarget.open)}>
      <summary>
        <span className="lead-step__n">{index + 1}</span>
        <PhaseBadge phase={s.agent} />
        <span className="lead-step__who">{AGENTS[s.agent].name}</span>
        <span className="spacer" />
        <span className={`lead-chip lead-chip--${r.status}`}>{STATUS_LABEL[r.status]}</span>
      </summary>
      <div className="lead-result__body">
        <p className="small muted"><b>Asked:</b> {s.task}</p>
        {r.status === "running" && <p className="small">Working on it…</p>}
        {r.error && <Callout tone="error">{r.error}</Callout>}
        {r.reply && <ReplyView reply={r.reply} applied={r.applied} project={project} dispatch={dispatch} notify={notify} onApplied={setApplied} />}
        {run.mode === "offline" && r.status === "done" && (
          findings.length
            ? <ul className="findings">{findings.map((f) => <FindingCard key={f.id} f={f} project={project} dispatch={dispatch} notify={notify} />)}</ul>
            : <p className="small muted">Nothing to check yet in this phase.</p>
        )}
      </div>
    </details>
  );
}

function Progress({ runner, run }: { runner: LeadRunner; run: LeadRun }) {
  const busy = runner.busy;
  const total = useElapsed(busy?.startedAt);
  if (!busy || busy.runId !== run.id) return null;
  const who = busy.step !== undefined ? `Agent ${busy.step + 1} of ${run.steps.length}: the ${AGENTS[run.steps[busy.step].agent].name} is working.` : "The DMAIC Lead is writing the summary.";
  return (
    <div className="lead-progress" role="status">
      <span className="lead-progress__dot" aria-hidden="true" />
      <span>{`${who} ${formatElapsed(total)} so far.`}</span>
      <span className="spacer" />
      <Button small variant="warn" onClick={runner.stop}>Stop</Button>
    </div>
  );
}

export function LeadPanel({ project, dispatch, notify, settings, runner, onOpenSettings }: Props) {
  const [goal, setGoal] = useState("");
  const [viewId, setViewId] = useState<string | null>(null);
  const runs = project.lead;
  const latest = runs[runs.length - 1];
  const shown = runs.find((r) => r.id === viewId) ?? latest;
  const leadReady = notReadyReason(settings, "lead") === null;
  const agentsReady = notReadyReason(settings, "agent") === null;
  const status = useMemo(() => projectStatus(project), [project]);
  const next = frontier(status);
  const allPassed = status.every((s) => s.gatesDone === s.gatesTotal);
  const loops = project.kaizen.filter((k) => k.status === "open").length;
  const busy = runner.busy && runner.busy.projectId === project.id ? runner.busy : null;
  const otherProjectBusy = !!runner.busy && !busy;
  const planningElapsed = useElapsed(busy?.kind === "planning" ? busy.startedAt : undefined);

  const plan = (g: string) => {
    setViewId(null);
    void runner.makePlan(settings, project, g);
  };

  const quickGoals = [
    loops > 0 ? `Respond to the ${loops} open Kaizen loop${loops === 1 ? "" : "s"}` : null,
    "What should we do next?",
    allPassed ? "Check that the gain is holding" : `Get ready for the ${PHASES[next].name} tollgate`,
  ].filter((g): g is string => !!g);

  const planned = shown && shown.status === "planned" ? shown : null;
  const stage = busy?.kind === "planning" ? 0 : planned ? 1 : shown?.status === "running" ? 2 : shown ? 3 : 0;
  const claudeCalls = (providerFor(settings, "lead") === "claude" ? 1 : 0) + (providerFor(settings, "agent") === "claude" ? planned?.steps.length ?? 0 : 0);

  return (
    <div className="lead">
      <p className="copilot__mission">{LEAD.mission}</p>
      <Stepper stage={stage} />

      <section className="copilot__section" aria-labelledby="lead-status">
        <h3 id="lead-status" className="copilot__h">Where the project stands</h3>
        <StatusTable status={status} next={next} />
      </section>

      <section className="copilot__section" aria-labelledby="lead-goal">
        <h3 id="lead-goal" className="copilot__h">1. What do you want to achieve?</h3>
        <p className="small muted">{`Plans: ${leadReady ? providerLabel(settings, "lead") : "the app's own rules"}. Answers: ${agentsReady ? providerLabel(settings, "agent") : "the app's own checks"}.`}</p>
        {(!leadReady || !agentsReady) && (
          <div className="copilot__setup">
            <p className="small">{agentsReady
              ? "The Lead plans with simple rules because no model is set up for it. The agents will still answer with your model."
              : "This works without a model: the Lead plans with simple rules, and each agent reports the app's own checks. Set up a model to get written answers and drafts you can apply."}</p>
            <Button small onClick={onOpenSettings}>Set up a model</Button>
          </div>
        )}
        <div className="row-actions">
          {quickGoals.map((g) => <Button key={g} small disabled={!!runner.busy} onClick={() => { setGoal(g); plan(g); }}>{g}</Button>)}
        </div>
        <form className="copilot__form" onSubmit={(e) => { e.preventDefault(); plan(goal); }}>
          <label className="field__label" htmlFor="lead-text">Or describe the goal in your own words</label>
          <textarea id="lead-text" className="input" rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Find out why defects rose in March and what to do about it"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <div className="row-actions">
            {busy?.kind === "planning"
              ? <Button variant="warn" small onClick={runner.stop}>Stop</Button>
              : <Button variant="primary" small type="submit" disabled={!goal.trim() || !!runner.busy}>Make a plan</Button>}
            <span className="small muted">Nothing runs until you check the plan.</span>
          </div>
        </form>
        {busy?.kind === "planning" && <p className="copilot__busy" role="status">{`The DMAIC Lead is choosing which agents to ask. ${formatElapsed(planningElapsed)} so far.`}</p>}
        {otherProjectBusy && <p className="small muted">The Lead is busy in another project. Switch back to it to follow or stop the run.</p>}
        {runner.error && <Callout tone="error">{runner.error}</Callout>}
      </section>

      {planned && (
        <section className="copilot__section" aria-labelledby="lead-plan">
          <h3 id="lead-plan" className="copilot__h">2. Check the plan</h3>
          <p className="small"><b>Goal:</b> {planned.goal}</p>
          {planned.note && <p className="small muted">{planned.note}</p>}
          <p className="small muted">The agents run in this order, and each one sees what the ones before it found. You can change any task, reorder the agents, or remove one.</p>
          <PlanEditor run={planned} onChange={(steps) => dispatch({ type: "setLeadRun", run: { ...planned, steps, results: steps.map(() => ({ status: "waiting" })) } })} />
          {agentsReady && claudeCalls > 0 && <p className="small muted">{`This asks Claude up to ${claudeCalls} question${claudeCalls === 1 ? "" : "s"}, ${claudeCost(settings)} each.`}</p>}
          <div className="row-actions">
            <Button variant="primary" small disabled={!!runner.busy || planned.steps.some((s) => !s.task.trim())} onClick={() => void runner.runPlan(settings, project, planned)}>
              {agentsReady ? `Run the plan (${planned.steps.length} agent${planned.steps.length === 1 ? "" : "s"})` : "Run an offline briefing"}
            </Button>
            <Button small variant="ghost" disabled={!!runner.busy} onClick={() => { dispatch({ type: "removeLeadRun", id: planned.id }); setViewId(null); }}>Discard the plan</Button>
          </div>
          <details className="copilot__privacy">
            <summary>What is sent, and where</summary>
            <p className="small muted">{agentsReady
              ? `Each agent sends its task, the notes of the agents before it, and its own phase of the project (the charter, column summaries${settings.shareRows ? " and the first 10 worksheet rows" : ""}, that phase's results and visual tools) to ${destination(settings, "agent")}.${leadReady ? ` To plan, the Lead sent the goal and each phase's status (tollgates, problem titles, the charter's problem, CTQ and goal, and column names) to ${destination(settings, "lead")}; to sum up, it sends the agents' answers there too.` : ""}`
              : "Nothing leaves this computer: an offline briefing uses only the app's own checks."}</p>
          </details>
        </section>
      )}

      {shown && shown.status !== "planned" && (
        <section className="copilot__section" aria-labelledby="lead-run">
          <h3 id="lead-run" className="copilot__h">{shown.status === "running" ? "3. The agents are working" : "4. Summary"}</h3>
          <p className="small"><b>Goal:</b> {shown.goal}</p>
          <p className="small muted">{`${dateTimeLabel(shown.at)} · ${shown.status === "stopped" ? "stopped before the end; finished answers are kept" : shown.mode === "offline" ? "offline briefing from the app's checks" : shown.status === "running" ? "the agents are answering" : "answered by the agents"}`}</p>
          <Progress runner={runner} run={shown} />
          {shown.report && (
            <div className="lead-report">
              <span className="lead-report__by">{`${LEAD.name} · summary by ${shown.report.by}`}</span>
              <p>{shown.report.summary}</p>
              {shown.report.priorities.length > 0 && (
                <>
                  <p className="small"><b>Do these first</b></p>
                  <ol className="lead-priorities">
                    {shown.report.priorities.map((p, i) => (
                      <li key={i}><PhaseBadge phase={p.agent} /><span><b>{p.action}</b>{p.why ? ` ${p.why}` : ""}</span></li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
          {shown.mode === "model" && shown.status !== "running" && <p className="small muted">Each agent's full answer is below, with buttons to add its suggestions to your project.</p>}
          <ol className="lead-results">
            {shown.steps.map((s, i) => <li key={s.agent}><StepResult run={shown} index={i} project={project} dispatch={dispatch} notify={notify} /></li>)}
          </ol>
        </section>
      )}

      {runs.length > 1 && (
        <details className="copilot__privacy">
          <summary>{`Earlier runs (${runs.length - 1})`}</summary>
          <ul className="lead-history">
            {[...runs].reverse().map((r) => (
              <li key={r.id}>
                <button type="button" className="link-btn" aria-current={r.id === shown?.id ? "true" : undefined} onClick={() => setViewId(r.id)}>{r.goal}</button>
                <span className="small muted">{` ${dateTimeLabel(r.at)}`}</span>
              </li>
            ))}
          </ul>
          <Button small variant="ghost" disabled={!!runner.busy} onClick={() => { dispatch({ type: "clearLead" }); setViewId(null); }}>Clear all runs</Button>
        </details>
      )}
    </div>
  );
}
