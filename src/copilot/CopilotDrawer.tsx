/**
 * The copilot drawer, with two tabs: the agent for the current phase (local
 * findings first, then optional model drafting) and the DMAIC Lead, which
 * coordinates all five agents.
 */
import { ChangeEvent, Dispatch, useEffect, useMemo, useRef, useState } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { phaseStyle } from "../theme/phases";
import { PHASES } from "../tools/catalog";
import type { PhaseKey } from "../tools/types";
import { Button, Callout } from "../components/ui";
import { int, num } from "../lib/format";
import { median } from "../stats/descriptive";
import { getVisual } from "../visual/registry";
import { state } from "../visual/kit";
import { AGENTS, type QuickPrompt } from "./agents";
import { destination, loadAiSettings, notReadyReason, providerFor, providerLabel, saveAiSettings, type AiSettings } from "./settings";
import { buildContext, snapshotSize } from "./context";
import { analyzeEventLog, EventLogError, sampleEventLog, type EventLogResult } from "./eventlog";
import { localFindings } from "./findings";
import { LEAD } from "./orchestrator";
import { FindingCard, ReplyView } from "./parts";
import { SettingsPanel } from "./SettingsPanel";
import { LeadPanel } from "./LeadPanel";
import { Guide, guideDismissed, rememberGuideDismissed } from "./Guide";
import { IconClose, IconGear, IconHelp } from "../components/icons";
import { formatElapsed, useAgentChat, useElapsed, useLeadRunner, type ChatRunner } from "./runners";

interface Props {
  open: boolean;
  onClose: () => void;
  project: Project;
  dispatch: Dispatch<Action>;
  notify: (text: string, tone?: "info" | "error") => void;
  /** Told when an agent starts or stops working, for the menu button. */
  onWorkingChange?: (working: boolean) => void;
}

export function copilotPhase(project: Project): PhaseKey {
  const def = project.view === "visual" ? getVisual(project.visualTool) : undefined;
  return def ? def.phase : project.phase;
}

function EventLogPanel({ dispatch, notify }: { dispatch: Dispatch<Action>; notify: Props["notify"] }) {
  const [result, setResult] = useState<EventLogResult | null>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const run = (text: string, name: string) => {
    try {
      setResult(analyzeEventLog(text));
      setSource(name);
      setError("");
    } catch (e) {
      setError(e instanceof EventLogError ? e.message : `${name} could not be read as an event log.`);
    }
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) run(await f.text(), f.name);
  };
  const toFlowchart = () => {
    if (!result) return;
    const rows = [
      { step: "1", label: "Case starts", type: "Start", next: "2", no: "" },
      ...result.steps.map((st, i) => ({ step: String(i + 2), label: st.step, type: "Process", next: String(i + 3), no: "" })),
      { step: String(result.steps.length + 2), label: "Case complete", type: "End", next: "", no: "" },
    ];
    dispatch({ type: "setVisualState", id: "flowchart", state: state({ steps: rows }) });
    notify("Sent the step sequence to the process flowchart.");
  };
  const toVsm = () => {
    if (!result) return;
    const perMinute = result.casesPerDay / 1440;
    const steps = result.steps.map((st) => ({ process: st.step, ct: Math.round(st.processMin * 60), co: 0, uptime: 100, operators: 1, inventory: Math.round(perMinute * st.waitMin) }));
    dispatch({ type: "setVisualState", id: "vsm", state: state({ steps }, { supplier: "Customer orders", customer: "Customer", demand: Math.round(result.casesPerDay), available: 27600, fg: 0 }) });
    notify("Sent step times to the value stream map. Inventory in front of each step is estimated from waiting time (Little's law).");
  };
  const toHistogram = () => {
    if (!result) return;
    dispatch({ type: "setVisualState", id: "histogram", state: state({ values: result.leadHours.map((v) => ({ value: Math.round(v * 100) / 100 })) }, { measure: "Case lead time (hours)", bin: null, lsl: null, usl: null, normal: false }) });
    notify("Sent case lead times to the histogram.");
  };
  const bottleneck = result?.longestWait;
  return (
    <section className="copilot__section" aria-labelledby="ev-title">
      <h3 id="ev-title" className="copilot__h">Workflow timestamps</h3>
      <p className="muted small">Upload an event log with case, step, start and end columns. The copilot works out step times, waiting and lead time.</p>
      <div className="row-actions">
        <Button small onClick={() => file.current?.click()}>Upload an event log</Button>
        <Button small variant="ghost" onClick={() => run(sampleEventLog(), "the sample log")}>Try the sample log</Button>
        <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={onFile} />
      </div>
      {error && <Callout tone="error">{error}</Callout>}
      {result && (
        <div className="evlog">
          <p className="small">{`${int(result.cases)} cases from ${source}, about ${num(result.casesPerDay, 3)} a day. Median lead time ${num(median(result.leadHours), 3)} h.${result.skipped ? ` ${result.skipped} rows were skipped (missing or invalid times).` : ""}`}</p>
          <table className="table evlog__table">
            <thead><tr><th scope="col">Step</th><th scope="col">Wait before (min)</th><th scope="col">Work (min)</th></tr></thead>
            <tbody>
              {result.steps.map((st) => (
                <tr key={st.step} className={st === bottleneck ? "is-top" : undefined}>
                  <th scope="row">{st.step}</th><td>{num(st.waitMin, 3)}</td><td>{num(st.processMin, 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {bottleneck && <p className="small"><b>{`Bottleneck: work waits longest before ${bottleneck.step} (${num(bottleneck.waitMin, 3)} min on average).`}</b></p>}
          <div className="row-actions">
            <Button small onClick={toFlowchart}>Send to the flowchart</Button>
            <Button small onClick={toVsm}>Send to the value stream map</Button>
            <Button small onClick={toHistogram}>Send lead times to the histogram</Button>
          </div>
        </div>
      )}
    </section>
  );
}

function KaizenPanel({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  return (
    <section className="copilot__section" aria-labelledby="kz-title">
      <h3 id="kz-title" className="copilot__h">Kaizen loops</h3>
      <label className="check">
        <input type="checkbox" checked={project.watchdogAuto} onChange={(e) => dispatch({ type: "setWatchdogAuto", on: e.target.checked })} />
        <span>Open a Kaizen loop back to Analyze automatically when a watched chart shows a new signal</span>
      </label>
      {project.kaizen.length === 0 ? (
        <p className="muted small">No loops yet.</p>
      ) : (
        <ul className="kaizen-list">
          {[...project.kaizen].reverse().map((k) => (
            <li key={k.id} className={`kaizen kaizen--${k.status}`}>
              <span className="finding__title">{k.status === "open" ? "Open" : "Closed"}: {k.source}</span>
              <span className="finding__detail">{k.detail}</span>
              <div className="finding__actions">
                {k.status === "open" && <Button small onClick={() => { dispatch({ type: "openVisual", id: "fishbone", phase: "A" }); }}>Investigate in Analyze</Button>}
                <Button small variant="ghost" onClick={() => dispatch({ type: "setKaizenStatus", id: k.id, status: k.status === "open" ? "closed" : "open" })}>{k.status === "open" ? "Close the loop" : "Reopen"}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Tab = "agent" | "lead";

/** The current phase's agent: findings, phase extras and the conversation. */
function AgentPanel({ project, dispatch, notify, phase, settings, chat, onOpenSettings }: Omit<Props, "open" | "onClose" | "onWorkingChange"> & { phase: PhaseKey; settings: AiSettings; chat: ChatRunner; onOpenSettings: () => void }) {
  const agent = AGENTS[phase];
  const findings = useMemo(() => localFindings(project, phase), [project, phase]);
  const [text, setText] = useState("");
  const [needs, setNeeds] = useState<QuickPrompt | null>(null);
  const turns = project.copilot[phase] ?? [];
  const logEnd = useRef<HTMLDivElement>(null);
  const busyHere = chat.busy?.phase === phase && chat.busy.projectId === project.id;
  const busyElsewhere = !!chat.busy && !busyHere;
  const error = chat.error?.phase === phase && chat.error.projectId === project.id ? chat.error.text : "";
  const elapsed = useElapsed(busyHere ? chat.busy?.startedAt : undefined);

  useEffect(() => setNeeds(null), [phase]);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup function.
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest" });
  }, [turns.length]);

  const ask = async (prompt: string) => {
    if (await chat.ask(settings, project, phase, prompt)) {
      setText("");
      setNeeds(null);
    }
  };

  const quick = (q: QuickPrompt) => {
    if (q.needsText) {
      setNeeds(q);
      setText("");
      return;
    }
    void ask(q.prompt);
  };

  const markApplied = (turnId: string, key: string) =>
    dispatch({ type: "setCopilot", projectId: project.id, phase, turns: turns.map((t) => (t.id === turnId ? { ...t, applied: [...(t.applied ?? []), key] } : t)) });

  const ready = notReadyReason(settings, "agent") === null;
  const local = providerFor(settings, "agent") === "local";
  const contextPreview = ready ? buildContext(project, phase, findings, settings.shareRows, local ? "phase" : "all") : "";

  return (
    <>
      <p className="copilot__mission">{agent.mission}</p>

      <section className="copilot__section" aria-labelledby="cp-findings">
        <h3 id="cp-findings" className="copilot__h">What your data shows</h3>
        <p className="small muted">The app's own checks on this phase. No model needed.</p>
        {findings.length === 0 ? (
          <p className="muted small">Nothing to check yet in {PHASES[phase].name}. Fill in this phase's tools or load worksheet data.</p>
        ) : (
          <ul className="findings">{findings.map((f) => <FindingCard key={f.id} f={f} project={project} dispatch={dispatch} notify={notify} />)}</ul>
        )}
      </section>

      {phase === "M" && <EventLogPanel dispatch={dispatch} notify={notify} />}
      {phase === "C" && <KaizenPanel project={project} dispatch={dispatch} />}

      <section className="copilot__section" aria-labelledby="cp-ask">
        <div className="copilot__row">
          <h3 id="cp-ask" className="copilot__h">Ask the agent</h3>
          <span className="spacer" />
          {ready && <span className="small muted">{`Answers by ${providerLabel(settings, "agent")}`}</span>}
        </div>
        {!ready && (
          <div className="copilot__setup">
            <p className="small">To get written answers and drafts you can apply, connect a model: Claude (online, paid per question) or a free model on this computer. It takes a few minutes.</p>
            <Button variant="primary" small onClick={onOpenSettings}>Set up a model</Button>
          </div>
        )}
        {ready && (
          <>
            <p className="small muted">Try one of these, or ask your own question below.</p>
            <div className="row-actions">
              {agent.quick.map((q) => <Button key={q.label} small disabled={!!chat.busy} onClick={() => quick(q)}>{q.label}</Button>)}
            </div>
            {turns.length > 0 && (
              <div className="chat" aria-live="polite">
                {turns.map((t) => (
                  <div key={t.id} className={`chat__turn chat__turn--${t.role}`}>
                    {t.role === "user" ? <p className="chat__user">{t.text}</p> : t.reply ? <ReplyView reply={t.reply} applied={t.applied} project={project} dispatch={dispatch} notify={notify} onApplied={(k) => markApplied(t.id, k)} /> : <p>{t.text}</p>}
                  </div>
                ))}
                <div ref={logEnd} />
              </div>
            )}
            {busyHere && <p className="copilot__busy" role="status">{`The ${agent.name} is working. ${formatElapsed(elapsed)} so far. ${local ? "Models on this computer can take a few minutes." : "Thorough answers can take a minute."} You can close this panel; the answer will wait here.`}</p>}
            {busyElsewhere && <p className="small muted">Another agent is answering. You can ask once it is done.</p>}
            {error && (
              <div className="callout callout--error" role="alert">
                <span>{error}</span>
                <div className="row-actions">
                  <button type="button" className="link-btn" onClick={onOpenSettings}>Open the model settings</button>
                  <button type="button" className="link-btn" onClick={chat.clearError}>Dismiss</button>
                </div>
              </div>
            )}
            <form className="copilot__form" onSubmit={(e) => { e.preventDefault(); void ask(needs ? `${needs.prompt}\n\nNotes from the team:\n${text}` : text); }}>
              <label className="field__label" htmlFor="cp-text">{needs ? needs.needsText : `Ask the ${agent.name.toLowerCase()}`}</label>
              <textarea id="cp-text" className="input" rows={needs ? 6 : 3} value={text} onChange={(e) => setText(e.target.value)} placeholder={needs ? "" : "e.g. Which cause should we test first?"}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
              <div className="row-actions">
                {busyHere ? <Button variant="warn" small onClick={chat.stop}>Stop</Button> : <Button variant="primary" small type="submit" disabled={!text.trim() || !!chat.busy}>{needs ? needs.label : "Send"}</Button>}
                {needs && !busyHere && <Button small variant="ghost" onClick={() => setNeeds(null)}>Cancel</Button>}
                {turns.length > 0 && !busyHere && <Button small variant="ghost" onClick={() => dispatch({ type: "setCopilot", projectId: project.id, phase, turns: [] })}>Clear the conversation</Button>}
                {!needs && <span className="small muted">Ctrl + Enter sends.</span>}
              </div>
              <details className="copilot__privacy">
                <summary>{`What is sent to ${destination(settings, "agent")} (${snapshotSize(contextPreview)})`}</summary>
                <p className="small muted">{`Your message, this conversation, and a snapshot of the project: the charter, column summaries${settings.shareRows ? " and the first 10 worksheet rows" : ""}, ${local ? "this phase's saved results and visual tools" : "saved results, the visual tools you have filled in"}, and the findings above. Nothing is sent until you press Send or a suggestion button.`}</p>
              </details>
            </form>
          </>
        )}
      </section>
    </>
  );
}

export function CopilotDrawer({ open, onClose, project, dispatch, notify, onWorkingChange }: Props) {
  const phase = copilotPhase(project);
  const agent = AGENTS[phase];
  const openRef = useRef(open);
  openRef.current = open;
  // The runners live here, above the early return, so closing the drawer never cancels a request.
  const chat = useAgentChat(dispatch, notify, openRef);
  const lead = useLeadRunner(dispatch, notify, openRef);
  const working = !!chat.busy || !!lead.busy;
  const [tab, setTab] = useState<Tab>("agent");
  const [settings, setSettings] = useState<AiSettings>(loadAiSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [showGuide, setShowGuide] = useState(() => !guideDismissed());

  useEffect(() => onWorkingChange?.(working), [working, onWorkingChange]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isLead = tab === "lead";
  const openSettings = () => setShowSettings(true);
  const closeGuide = () => {
    rememberGuideDismissed();
    setShowGuide(false);
  };
  const tabBtn = (id: Tab, label: string, busy: boolean) => (
    <button type="button" role="tab" id={`cp-tab-${id}`} aria-selected={tab === id} aria-controls={`cp-panel-${id}`} tabIndex={tab === id ? 0 : -1} className={`copilot__tab${tab === id ? " is-on" : ""}`} onClick={() => setTab(id)}>
      {label}
      {busy && <span className="copilot__tab-dot" title="Working" aria-label="working" />}
    </button>
  );
  // Arrow keys move between the tabs, as in any tab list.
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const nextTab: Tab = tab === "agent" ? "lead" : "agent";
    setTab(nextTab);
    document.getElementById(`cp-tab-${nextTab}`)?.focus();
  };

  return (
    <aside id="copilot-drawer" className="copilot" aria-label={isLead ? LEAD.name : `${PHASES[phase].name} agent`} style={phaseStyle(phase)}>
      <header className={`copilot__head${isLead ? " copilot__head--lead" : ""}`}>
        <span className="copilot__avatar" aria-hidden="true">{isLead ? "L" : phase}</span>
        <div className="copilot__who">
          <span className="copilot__name">{isLead ? LEAD.name : agent.name}</span>
          <span className="copilot__role">{isLead ? "Coordinates all five phase agents" : `AI agent for ${PHASES[phase].name}`}</span>
        </div>
        <button type="button" className="copilot__close" aria-label="How the agents work" title="How the agents work" aria-pressed={showGuide} onClick={() => setShowGuide((v) => !v)}>
          <IconHelp />
        </button>
        <button type="button" className="copilot__close" aria-label="Model settings" title="Model settings" aria-expanded={showSettings} onClick={() => setShowSettings((v) => !v)}>
          <IconGear />
        </button>
        <button type="button" className="copilot__close" aria-label="Close the AI agents" title={working ? "Close (the agents keep working)" : "Close"} onClick={onClose}>
          <IconClose />
        </button>
      </header>
      <div className="copilot__tabs" role="tablist" aria-label="AI agents" onKeyDown={onTabKey}>
        {tabBtn("agent", `${PHASES[phase].name} agent`, !!chat.busy)}
        {tabBtn("lead", LEAD.name, !!lead.busy)}
      </div>
      <div className="copilot__body">
        {showGuide && (
          <Guide modelReady={notReadyReason(settings, "agent") === null} onSetup={() => { openSettings(); closeGuide(); }} onLead={() => { setTab("lead"); closeGuide(); }} onClose={closeGuide} />
        )}
        {showSettings && (
          <SettingsPanel settings={settings} onCancel={() => setShowSettings(false)} onSave={(next) => {
            saveAiSettings(next);
            setSettings(next);
            setShowSettings(false);
            const reason = notReadyReason(next, "agent");
            notify(reason && next.agents !== "none" ? `Settings saved, but the agents are not ready yet: ${reason}` : "Model settings saved.", reason && next.agents !== "none" ? "error" : "info");
          }} />
        )}
        {/* Both panels stay mounted while the drawer is open, so switching tabs keeps typed text. */}
        <div id="cp-panel-agent" role="tabpanel" aria-labelledby="cp-tab-agent" className="copilot__panel" hidden={isLead}>
          <AgentPanel project={project} dispatch={dispatch} notify={notify} phase={phase} settings={settings} chat={chat} onOpenSettings={openSettings} />
        </div>
        <div id="cp-panel-lead" role="tabpanel" aria-labelledby="cp-tab-lead" className="copilot__panel" hidden={!isLead}>
          <LeadPanel project={project} dispatch={dispatch} notify={notify} settings={settings} runner={lead} onOpenSettings={openSettings} />
        </div>
      </div>
    </aside>
  );
}
