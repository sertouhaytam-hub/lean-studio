/** Split view for one visual tool: data and settings on the left, the live visual on the right. */
import { Dispatch, useMemo, useRef, useState } from "react";
import type { Action } from "../../project/reducer";
import { newId } from "../../project/reducer";
import type { Project } from "../../project/types";
import { PHASE_THEME, phaseStyle } from "../../theme/phases";
import { PHASES } from "../../tools/catalog";
import { ChartAccent } from "../../components/charts/scale";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { Button, Callout } from "../../components/ui";
import { IconArrowLeft } from "../../components/icons";
import { safeFileName } from "../../lib/exportReport";
import { svgMarkup } from "../export";
import { visualState, writeVisual } from "../registry";
import type { Metric, VisualDef, VisualState } from "../types";
import { ParamsEditor, TableEditor } from "./Editors";
import { VisualCanvas } from "./VisualCanvas";

function safely<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (e) {
    console.error(e);
    return fallback;
  }
}

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
  def: VisualDef;
  notify: (text: string, tone?: "info" | "error") => void;
}

export function VisualWorkspace({ project, dispatch, def, notify }: Props) {
  const theme = PHASE_THEME[def.phase];
  const st = visualState(def, project);
  const setState = (next: VisualState) => writeVisual(def, next, dispatch);
  const svgRef = useRef<SVGSVGElement>(null);
  const [saving, setSaving] = useState(false);
  const ctx = { rules: project.rules };
  const metrics: Metric[] = safely(() => def.metrics?.(st, ctx) ?? [], []);
  const problems: string[] = safely(() => def.problems?.(st, ctx) ?? [], []);
  const resetKey = useMemo(() => JSON.stringify(st), [st]);
  const Extra = def.Extra;
  const phaseName = PHASES[def.phase].name;

  const save = async () => {
    const svg = svgRef.current;
    if (!svg) return;
    setSaving(true);
    try {
      const markup = await svgMarkup(svg, def.size(st), def.name, false);
      const already = project.evidence.some((e) => e.phase === def.phase && e.toolId === `visual:${def.id}`);
      dispatch({
        type: "saveEvidence",
        evidence: {
          id: newId(), phase: def.phase, tool: def.name, toolId: `visual:${def.id}`,
          note: metrics.slice(0, 2).map((m) => `${m.label}: ${m.value}`).join("; ") || def.short,
          savedAt: new Date().toISOString(), versions: {},
          report: { headline: metrics[0] ? `${metrics[0].label}: ${metrics[0].value}` : def.name, stats: metrics.map((m) => ({ label: m.label, value: m.value, tone: m.tone })), figures: [{ title: def.name, svg: markup }], columnsUsed: [] },
        },
      });
      notify(already ? `Replaced the earlier ${def.name} in ${phaseName}.` : `Saved the ${def.name} to ${phaseName}.`);
    } catch (e) {
      notify(e instanceof Error ? `Could not save: ${e.message}` : "Could not save the visual.", "error");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    if (confirm(`Replace the data in ${def.name} with the sample data? Your entries in this tool will be lost.`)) setState(def.sample());
  };

  return (
    <div className="vwork" style={phaseStyle(def.phase)}>
      <button type="button" className="link-btn vwork__back" onClick={() => dispatch({ type: "openVisual", id: null })}>
        <IconArrowLeft size={14} />
        All {phaseName} tools
      </button>
      <div className="vwork__head">
        <div className="vwork__intro">
          <div className="vwork__titles">
            <span className="vbadge" style={{ background: theme.color }} aria-hidden="true">{def.phase}</span>
            <h1 className="vwork__title">{def.name}</h1>
          </div>
          <p className="vwork__short">{def.short}</p>
        </div>
        <span className="spacer" />
        <Button variant="ghost" onClick={reset}>Reset to sample</Button>
        <Button variant="primary" onClick={save} disabled={saving}>{saving ? "Saving…" : `Save to ${phaseName}`}</Button>
      </div>
      <div className="vwork__split">
        <aside className="vwork__data" aria-label="Data and settings">
          {Extra && <Extra state={st} setState={setState} project={project} dispatch={dispatch} theme={theme} />}
          {def.params.length > 0 && (
            <section className="vsettings" aria-label="Settings">
              <h3 className="vtable__title">Settings</h3>
              <ParamsEditor defs={def.params} state={st} setState={setState} />
            </section>
          )}
          {def.tables.filter((t) => !t.hidden).map((t) => <TableEditor key={t.key} def={t} state={st} setState={setState} toolName={def.name} />)}
        </aside>
        <section className="vwork__view" aria-label={`${def.name} visual`}>
          <ChartAccent.Provider value={theme.color}>
            <ErrorBoundary resetKey={resetKey} fallback={(msg) => <Callout tone="error">{`This visual could not be drawn from the current data (${msg}). Check the table, or use Reset to sample.`}</Callout>}>
              <VisualCanvas def={def} state={st} setState={setState} theme={theme} svgRef={svgRef} fileName={safeFileName(`${project.name} ${def.name}`)} onError={(m) => notify(m, "error")} rules={project.rules} />
            </ErrorBoundary>
          </ChartAccent.Provider>
          {problems.length > 0 && (
            <ul className="vproblems" role="alert">
              {problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          {metrics.length > 0 && (
            <dl className="vmetrics">
              {metrics.map((m) => (
                <div key={m.label} className={`vmetric${m.tone ? ` vmetric--${m.tone}` : ""}`}>
                  <dt>
                    {m.tone && <span className="vmetric__dot" aria-hidden="true" />}
                    {m.label}
                  </dt>
                  <dd>
                    {m.value}
                    {m.tone && <span className="sr-only">{m.tone === "good" ? " (good)" : m.tone === "warn" ? " (warning)" : " (problem)"}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {def.hint && <p className="muted small vwork__hint">{def.hint}</p>}
        </section>
      </div>
    </div>
  );
}
