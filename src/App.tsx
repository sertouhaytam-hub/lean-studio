import { ChangeEvent, useEffect, useReducer, useRef, useState } from "react";
import { Dataset, datasetFromRows, rowCount } from "./data/dataset";
import { CsvError, exportCsv, importCsv } from "./data/csv";
import { sampleDataset } from "./data/sample";
import { reducer } from "./project/reducer";
import { forgetProject, parseProjectFile, rememberActive, saveProject, serializeProject } from "./project/storage";
import type { Workspace } from "./project/types";
import { downloadFile, safeFileName } from "./lib/exportReport";
import { PHASE_THEME, phaseStyle } from "./theme/phases";
import { ChartAccent } from "./components/charts/scale";
import { ProjectTabs } from "./components/ProjectTabs";
import { MenuBar, MenuItem } from "./components/MenuBar";
import { PhaseBar } from "./components/PhaseBar";
import { ToolList } from "./components/ToolList";
import { Worksheet } from "./components/Worksheet";
import { ToolPanel } from "./components/ToolPanel";
import { EvidenceRail } from "./components/EvidenceRail";
import { CalcDialog, HelpDialog } from "./components/Dialogs";
import { Button } from "./components/ui";
import { getVisual } from "./visual/registry";
import { ToolPicker } from "./visual/components/ToolPicker";
import { VisualWorkspace } from "./visual/components/VisualWorkspace";
import { CopilotDrawer, copilotPhase } from "./copilot/CopilotDrawer";
import { AGENTS } from "./copilot/agents";
import { coveringLoop, openKaizenLoop, watchSignals } from "./copilot/watchdog";

const MAX_FILE_BYTES = 50 * 1024 * 1024;

/**
 * Carries column versions over when a worksheet is replaced, so results saved
 * from the old data are flagged instead of silently matching the new data.
 */
function rebase(oldDs: Dataset | null, next: Dataset): Dataset {
  if (!oldDs) return next;
  return {
    ...next,
    columns: next.columns.map((c) => {
      const prev = oldDs.columns.find((o) => o.name === c.name);
      return prev ? { ...c, version: prev.version + 1 } : c;
    }),
  };
}

export function App({ initial }: { initial: Workspace }) {
  const [ws, dispatch] = useReducer(reducer, initial);
  const [query, setQuery] = useState("");
  const [calcOpen, setCalcOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotWorking, setCopilotWorking] = useState(false);
  const csvInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const project = ws.projects.find((p) => p.id === ws.activeId) ?? ws.projects[0];
  const visualMode = project.view === "visual";
  const openVisual = visualMode ? getVisual(project.visualTool) : undefined;
  const themePhase = copilotPhase(project);

  const notify = (text: string, tone: "info" | "error" = "info") => dispatch({ type: "notice", text, tone });

  const save = () => {
    const outcome = saveProject(project, ws.projects.map((p) => p.id), ws.activeId);
    if (outcome.ok) {
      dispatch({ type: "markSaved", id: project.id, at: outcome.at });
      dispatch({ type: "clearNotice" });
    } else notify(outcome.message, "error");
  };

  const replaceData = (next: Dataset, message: string) => {
    if (project.dataset && project.evidence.length > 0 && !confirm(`Replace the worksheet in "${project.name}"? Saved results that use changed columns will be marked Needs rerun.`)) return;
    dispatch({ type: "setDataset", dataset: rebase(project.dataset, next) });
    notify(message);
  };

  const onCsvChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      notify("Excel workbooks cannot be opened directly. In Excel choose File › Save As › CSV, then open that file here.", "error");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      notify(`${file.name} is larger than 50 MB. Split it or remove unused columns, then open it again.`, "error");
      return;
    }
    try {
      const { dataset, warnings } = importCsv(file.name, await file.text());
      replaceData(dataset, [`Opened ${file.name}: ${rowCount(dataset).toLocaleString()} rows, ${dataset.columns.length} columns.`, ...warnings].join(" "));
    } catch (err) {
      notify(err instanceof CsvError ? err.message : `${file.name} could not be read as a CSV file.`, "error");
    }
  };

  const onProjectChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const p = parseProjectFile(await file.text());
      dispatch({ type: "addProject", project: p });
      notify(`Imported "${p.name}". Save it to keep it in this browser.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "That file could not be imported.", "error");
    }
  };

  const deleteProject = () => {
    if (!confirm(`Delete "${project.name}"? It is removed from this browser and cannot be recovered unless you exported it.`)) return;
    forgetProject(project.id, ws.projects.filter((p) => p.id !== project.id).map((p) => p.id), ws.activeId);
    dispatch({ type: "deleteProject", id: project.id });
  };

  const ds = project.dataset;
  const menus: { label: string; items: MenuItem[] }[] = [
    {
      label: "File",
      items: [
        { label: "New project", onSelect: () => dispatch({ type: "newProject" }) },
        { label: "Open data file (CSV)…", onSelect: () => csvInput.current?.click() },
        { label: "Load sample data", onSelect: () => replaceData(sampleDataset(), "Loaded the sample data: 36 months of inspection, store and sales results.") },
        "separator",
        { label: "Save project", shortcut: "Ctrl+S", onSelect: save },
        { label: "Export project file", onSelect: () => downloadFile(`${safeFileName(project.name)}.leanstudio.json`, serializeProject(project, new Date().toISOString()), "application/json") },
        { label: "Import project file…", onSelect: () => projectInput.current?.click() },
        "separator",
        { label: "Delete this project…", onSelect: deleteProject },
      ],
    },
    {
      label: "Data",
      items: [
        { label: "New column from two columns…", disabled: !ds, onSelect: () => setCalcOpen(true) },
        { label: "Add an empty row", disabled: !ds, onSelect: () => ds && dispatch({ type: "setDataset", dataset: { ...ds, columns: ds.columns.map((c) => ({ ...c, values: [...c.values, null] })) } }) },
        { label: "Create an empty worksheet", onSelect: () => replaceData(datasetFromRows("Worksheet", ["C1", "C2", "C3"], Array.from({ length: 20 }, () => [null, null, null])), "Created an empty worksheet. Click a cell to type, and a column name to rename it.") },
        "separator",
        { label: "Export worksheet as CSV", disabled: !ds, onSelect: () => ds && downloadFile(`${safeFileName(ds.name)}.csv`, exportCsv(ds), "text/csv") },
      ],
    },
    {
      label: "Help",
      items: [
        { label: "Using Lean Studio", onSelect: () => setHelpOpen(true) },
        { label: "Search all tools", shortcut: "Ctrl+K", onSelect: () => searchRef.current?.focus() },
      ],
    },
  ];

  // Ctrl+S saves, Ctrl+K searches.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Warn before closing the tab with unsaved work.
  const anyDirty = ws.projects.some((p) => p.dirty);
  useEffect(() => {
    if (!anyDirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [anyDirty]);

  useEffect(() => rememberActive(ws.activeId), [ws.activeId]);

  useEffect(() => {
    if (ws.notice?.tone !== "info") return;
    const t = setTimeout(() => dispatch({ type: "clearNotice" }), 7000);
    return () => clearTimeout(t);
  }, [ws.notice]);

  // The Control copilot's watchdog: a newly flagged point on a watched chart opens a Kaizen loop.
  // It waits until edits pause, so half-typed values never trigger it.
  const latest = useRef(project);
  latest.current = project;
  useEffect(() => {
    if (!project.watchdogAuto) return;
    const timer = setTimeout(() => {
      const p = latest.current;
      const fresh = watchSignals(p).filter((sig) => !coveringLoop(p, sig));
      if (fresh.length === 0) return;
      fresh.forEach((sig) => openKaizenLoop(p, dispatch, sig));
      notify(`Watchdog: ${fresh[0].source} shows a new signal. A Kaizen loop back to Analyze is open and a card is on the Kanban board.`, "error");
    }, 1500);
    return () => clearTimeout(timer);
  }, [project.id, project.visuals.spc, project.rules, project.evidence, project.watchdogAuto]);

  const showPicker = visualMode && (!openVisual || query.trim() !== "");

  return (
    <div className="app" style={phaseStyle(themePhase)}>
      <ProjectTabs workspace={ws} dispatch={dispatch} onSave={save} />
      <MenuBar
        menus={menus}
        query={query}
        onQuery={setQuery}
        searchRef={searchRef}
        view={project.view}
        onView={(view) => dispatch({ type: "setView", view })}
        copilotOpen={copilotOpen}
        copilotLabel={`${AGENTS[themePhase].name}`}
        copilotWorking={copilotWorking}
        onCopilot={() => setCopilotOpen((o) => !o)}
      />
      <PhaseBar project={project} dispatch={dispatch} />
      <ChartAccent.Provider value={PHASE_THEME[themePhase].color}>
        {visualMode ? (
          <main className={`vmain${copilotOpen ? " vmain--drawer" : ""}`}>
            {showPicker || !openVisual ? (
              <ToolPicker project={project} dispatch={(a) => { dispatch(a); if (a.type === "openVisual") setQuery(""); }} query={query} />
            ) : (
              <VisualWorkspace key={openVisual.id} project={project} dispatch={dispatch} def={openVisual} notify={notify} />
            )}
          </main>
        ) : (
          <div className={`workarea${copilotOpen ? " workarea--drawer" : ""}`}>
            <ToolList project={project} query={query} dispatch={dispatch} onPicked={() => setQuery("")} />
            <main className="main">
              {ds ? (
                <Worksheet dataset={ds} onChange={(next) => dispatch({ type: "setDataset", dataset: next })} />
              ) : (
                <section className="panel empty-project">
                  <h2 className="empty-project__title">This project has no data yet</h2>
                  <p className="muted">Open a CSV file to fill the worksheet, then start in Define with the project charter. Name the project in its tab and save it.</p>
                  <div className="row-actions">
                    <Button variant="primary" onClick={() => csvInput.current?.click()}>Open data file</Button>
                    <Button onClick={() => replaceData(sampleDataset(), "Loaded the sample data.")}>Load sample data</Button>
                    <Button onClick={() => dispatch({ type: "selectTool", phase: "D", name: "Project charter" })}>Start the project charter</Button>
                  </div>
                </section>
              )}
              <ToolPanel project={project} dispatch={dispatch} />
            </main>
            <EvidenceRail project={project} dispatch={dispatch} />
          </div>
        )}
      </ChartAccent.Provider>

      <CopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)} project={project} dispatch={dispatch} notify={notify} onWorkingChange={setCopilotWorking} />

      {ws.notice && (
        <div className={`toast toast--${ws.notice.tone}`} role={ws.notice.tone === "error" ? "alert" : "status"}>
          <span>{ws.notice.text}</span>
          <button type="button" className="toast__close" aria-label="Dismiss" onClick={() => dispatch({ type: "clearNotice" })}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
      )}

      <input ref={csvInput} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={onCsvChosen} />
      <input ref={projectInput} type="file" accept=".json,application/json" hidden onChange={onProjectChosen} />
      <CalcDialog open={calcOpen} dataset={ds} onClose={() => setCalcOpen(false)} onApply={(next, message) => {
        dispatch({ type: "setDataset", dataset: next });
        setCalcOpen(false);
        notify(message);
      }} />
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
