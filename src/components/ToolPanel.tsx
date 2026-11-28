/**
 * The output panel: the selected tool's inputs (or form), its latest result,
 * and the Run / Save actions.
 */
import { Dispatch, KeyboardEvent, useEffect, useMemo, useState } from "react";
import type { Action } from "../project/reducer";
import { newId } from "../project/reducer";
import type { Evidence, Project, RunResult } from "../project/types";
import { changedColumns, columnVersions, describeChange } from "../project/staleness";
import { CATALOG, CatalogEntry, findEntry, PHASES } from "../tools/catalog";
import { getTool } from "../tools/registry";
import { defaultValues, inputsComplete } from "../tools/inputs";
import type { AnalysisTool, RawValues, Report } from "../tools/types";
import { getForm } from "../forms/registry";
import { StatsError } from "../stats/errors";
import { Button, Callout } from "./ui";
import { InputsForm } from "./InputsForm";
import { ReportView } from "./ReportView";

interface Props {
  project: Project;
  dispatch: Dispatch<Action>;
}

function errorMessage(e: unknown): string {
  if (e instanceof StatsError) return e.message;
  console.error(e);
  return "Something went wrong while running this tool. Check the chosen columns and try again.";
}

function makeEvidence(project: Project, entry: CatalogEntry, toolId: string, report: Report): Evidence {
  return {
    id: newId(), phase: project.phase, tool: entry.name, toolId, note: report.headline,
    savedAt: new Date().toISOString(), report, versions: columnVersions(project.dataset, report.columnsUsed),
  };
}

function AnalysisBody({ project, dispatch, entry, tool, onSaved }: Props & { entry: CatalogEntry; tool: AnalysisTool; onSaved: (msg: string, tone?: "info" | "error") => void }) {
  const stored = project.inputs[tool.id];
  const values: RawValues = useMemo(() => stored ?? defaultValues(tool.inputs, project.dataset), [stored, tool, project.dataset]);
  const result = project.results[tool.id];
  const inputsKey = JSON.stringify(values);
  const noData = tool.needsData !== false && !project.dataset;

  const run = (silent = false) => {
    let next: RunResult;
    try {
      const report = tool.run({ dataset: project.dataset, rules: project.rules }, values);
      next = { report, at: new Date().toISOString(), versions: columnVersions(project.dataset, report.columnsUsed), inputsKey };
    } catch (e) {
      if (silent) return; // An automatic first run that fails just waits for the user.
      next = { error: errorMessage(e), at: new Date().toISOString(), versions: {}, inputsKey };
    }
    dispatch({ type: "setResult", toolId: tool.id, result: next });
  };

  // Open with a result when the defaults are enough, as the design shows.
  useEffect(() => {
    if (!result && !noData && inputsComplete(tool.inputs, values)) run(true);
    // Only when a different tool or project is opened.
  }, [tool.id, project.id]);

  const changed = result?.report ? changedColumns(project.dataset, result.versions) : [];
  const inputsChanged = result && result.inputsKey !== inputsKey;
  const rulesNote = result?.report?.charts?.some((c) => c.kind === "control");

  const save = () => {
    if (!result?.report) return;
    const already = project.evidence.some((e) => e.phase === project.phase && e.tool === entry.name);
    dispatch({ type: "saveEvidence", evidence: makeEvidence(project, entry, tool.id, result.report) });
    onSaved(already ? `Replaced the earlier ${entry.name} result in ${PHASES[project.phase].name}.` : `Saved to ${PHASES[project.phase].name}.`);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      run();
    }
  };

  return (
    <div className="tool-body" onKeyDown={onKeyDown}>
      {noData && <Callout tone="warn">This tool needs worksheet data. Open a CSV file or load the sample data from the File menu.</Callout>}
      <InputsForm specs={tool.inputs} values={values} dataset={project.dataset} onChange={(v) => dispatch({ type: "setInputs", toolId: tool.id, values: v })} />
      {result?.error && <Callout tone="error">{result.error}</Callout>}
      {result?.report && (
        <div className="result" aria-live="polite">
          {changed.length > 0 && (
            <div className="stale-banner" role="status">
              <span>{describeChange(changed)} These results may be out of date.</span>
              <Button variant="warn" onClick={() => run()}>Rerun with current data</Button>
            </div>
          )}
          {inputsChanged && changed.length === 0 && <p className="muted small">The inputs changed since this ran. Choose Run again to update the result.</p>}
          {result.report.subtitle && <p className="result__subtitle">{result.report.subtitle}</p>}
          <div className={changed.length ? "is-stale" : undefined}><ReportView report={result.report} /></div>
          {rulesNote && <p className="muted small">Flags use this project's control chart rules (Control › Control chart rules).</p>}
        </div>
      )}
      <div className="actions">
        <Button variant="primary" onClick={() => run()} disabled={noData} title="Run (Ctrl+Enter)">{result?.report ? "Run again" : "Run"}</Button>
        <Button onClick={save} disabled={!result?.report || changed.length > 0}>Save to {PHASES[project.phase].name}</Button>
      </div>
    </div>
  );
}

function FormBody({ project, dispatch, entry, formId, onSaved }: Props & { entry: CatalogEntry; formId: string; onSaved: (msg: string, tone?: "info" | "error") => void }) {
  const form = getForm(formId);
  if (!form) return <Callout tone="error">This form is missing from the build.</Callout>;
  const value = project.forms[formId] ?? form.initial(project);
  const save = () => {
    try {
      const report = form.summarize(value, project);
      const already = project.evidence.some((e) => e.phase === project.phase && e.tool === entry.name);
      dispatch({ type: "saveEvidence", evidence: makeEvidence(project, entry, formId, report) });
      onSaved(already ? `Replaced the earlier ${entry.name} in ${PHASES[project.phase].name}.` : `Saved to ${PHASES[project.phase].name}.`);
    } catch (e) {
      onSaved(errorMessage(e), "error");
    }
  };
  const Component = form.Component;
  return (
    <div className="tool-body">
      <Component value={value} onChange={(v) => dispatch({ type: "setForm", formId, value: v })} project={project} dispatch={dispatch} />
      {form.savable !== false && (
        <div className="actions">
          <Button variant="primary" onClick={save}>Save to {PHASES[project.phase].name}</Button>
          <span className="muted small">Your entries are kept as you type; saving adds a snapshot to the phase evidence.</span>
        </div>
      )}
    </div>
  );
}

export function ToolPanel({ project, dispatch }: Props) {
  const phase = project.phase;
  const found = findEntry(phase, project.selected[phase]) ?? { entry: CATALOG[phase][0].entries[0], group: CATALOG[phase][0].name };
  const { entry, group } = found;
  const tool = entry.tool ? getTool(entry.tool) : undefined;
  const [flash, setFlash] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  useEffect(() => setFlash(null), [entry.name, phase, project.id]);
  useEffect(() => {
    if (flash?.tone !== "info") return;
    const t = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(t);
  }, [flash]);

  const onSaved = (text: string, tone: "info" | "error" = "info") => setFlash({ text, tone });

  return (
    <section aria-labelledby="tool-title" className="panel output">
      <div className="output__head">
        <span className="output__crumb"><span className="phase-dot" aria-hidden="true" />{PHASES[phase].name} <span aria-hidden="true">/</span> {group}</span>
        <h1 id="tool-title" className="output__title">{entry.name}</h1>
        <p className="output__desc">{entry.desc}</p>
      </div>
      {!tool && entry.visual && (
        <div className="form-stack">
          <Callout tone="info">This tool is built as an interactive visual, with sample data you can replace with your own.</Callout>
          <div><Button variant="primary" onClick={() => dispatch({ type: "openVisual", id: entry.visual!, phase })}>Open the {entry.name} visual</Button></div>
        </div>
      )}
      {!tool && !entry.visual && (
        <Callout tone="info">This tool is planned but not built yet. It will ask for: {entry.planned}. Search finds the tools that are ready now.</Callout>
      )}
      {tool?.kind === "analysis" && <AnalysisBody key={`${project.id}-${tool.id}`} project={project} dispatch={dispatch} entry={entry} tool={tool} onSaved={onSaved} />}
      {tool?.kind === "form" && <FormBody key={`${project.id}-${tool.id}`} project={project} dispatch={dispatch} entry={entry} formId={tool.id} onSaved={onSaved} />}
      {flash && <p className={`flash flash--${flash.tone}`} role={flash.tone === "error" ? "alert" : "status"}>{flash.text}</p>}
    </section>
  );
}
