import type { Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Workspace } from "../project/types";
import { dateTimeLabel, timeLabel } from "../lib/format";
import logoUrl from "../assets/brand/lean-studio-logo.png";
import { IconCheck, IconPlus } from "./icons";

interface Props {
  workspace: Workspace;
  dispatch: Dispatch<Action>;
  onSave: () => void;
}

/** The app bar: the Lean Studio logo, one tab per open project, and the save state. */
export function ProjectTabs({ workspace, dispatch, onSave }: Props) {
  const active = workspace.projects.find((p) => p.id === workspace.activeId)!;
  const saveNote = active.dirty
    ? "Unsaved changes"
    : active.savedAt
      ? `Saved ${isToday(active.savedAt) ? `at ${timeLabel(new Date(active.savedAt))}` : dateTimeLabel(active.savedAt)}`
      : "All changes saved";
  return (
    <header className="appbar">
      <span className="brand">
        <img className="brand__logo" src={logoUrl} alt="Lean Studio" width={147} height={24} />
      </span>
      <div role="tablist" aria-label="Open projects" className="tabs">
        {workspace.projects.map((p) =>
          p.id === active.id ? (
            <div key={p.id} role="tab" aria-selected="true" className="tab tab--active">
              <label className="tab__label">
                <span className="sr-only">Project name</span>
                <input
                  className="tab__input"
                  value={p.name}
                  style={{ width: `${Math.max(14, p.name.length + 2)}ch` }}
                  onChange={(e) => dispatch({ type: "renameProject", name: e.target.value })}
                  onBlur={(e) => !e.target.value.trim() && dispatch({ type: "renameProject", name: "Untitled project" })}
                />
              </label>
              {p.dirty && <span className="unsaved-dot" role="img" aria-label="Unsaved changes" />}
            </div>
          ) : (
            <button key={p.id} type="button" role="tab" aria-selected="false" className="tab" onClick={() => dispatch({ type: "selectProject", id: p.id })}>
              {p.name}
              {p.dirty && <span className="unsaved-dot" role="img" aria-label="Unsaved changes" />}
            </button>
          ),
        )}
      </div>
      <button type="button" className="tab-add" aria-label="New project" title="New project" onClick={() => dispatch({ type: "newProject" })}>
        <IconPlus />
      </button>
      <span className="spacer" />
      <span className={`save-note${active.dirty ? " save-note--dirty" : ""}`} aria-live="polite">
        {!active.dirty && <IconCheck size={14} />}
        {saveNote}
      </span>
      <button type="button" className={`save-btn${active.dirty ? " save-btn--dirty" : ""}`} onClick={onSave} title="Save project (Ctrl+S)">
        {active.dirty ? "Save project" : "Saved"}
      </button>
    </header>
  );
}

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}
