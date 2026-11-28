import type { CSSProperties, Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { changedColumns } from "../project/staleness";
import { PHASE_THEME } from "../theme/phases";
import { CATALOG, PHASES, searchCatalog, type CatalogEntry } from "../tools/catalog";
import { IconAlert, IconCheck } from "./icons";

interface Props {
  project: Project;
  query: string;
  dispatch: Dispatch<Action>;
  onPicked: () => void;
}

/**
 * The state shown at the right of a tool: whether its result is saved to this
 * phase (or needs rerunning because its data changed), or that the tool opens
 * in Visual tools, or is planned. Everything comes from the project as is.
 */
function ToolState({ entry, saved }: { entry: CatalogEntry; saved?: "saved" | "stale" }) {
  if (saved === "stale") return <span className="tool-btn__state tool-btn__state--stale"><IconAlert size={12} />Needs rerun</span>;
  if (saved === "saved") return <span className="tool-btn__state tool-btn__state--saved"><IconCheck size={12} />Saved</span>;
  if (!entry.tool && entry.visual) return <span className="tool-btn__state">Visual</span>;
  if (!entry.tool) return <span className="tool-btn__state">Planned</span>;
  return null;
}

export function ToolList({ project, query, dispatch, onPicked }: Props) {
  const phase = project.phase;
  const selected = project.selected[phase];
  const results = searchCatalog(query);
  const searching = query.trim() !== "";
  const entries = CATALOG[phase].flatMap((g) => g.entries);
  const ready = entries.filter((e) => e.tool || e.visual).length;
  const saved = new Map<string, "saved" | "stale">(
    project.evidence
      .filter((e) => e.phase === phase)
      .map((e) => [e.tool, changedColumns(project.dataset, e.versions).length > 0 ? "stale" : "saved"]),
  );

  return (
    <aside aria-label="Tools" className="toollist">
      <div className="toollist__head">
        <h2 className="panel-title">{searching ? "Search results" : `${PHASES[phase].name} tools`}</h2>
        <span className="toollist__meta">{searching ? `${results.length} found in all phases` : `${entries.length} tools, ${ready} ready to use`}</span>
      </div>
      <div className="toollist__body">
        {searching ? (
          <div className="toollist__group">
            {results.map(({ phase: k, entry }) => (
              <button
                key={`${k}-${entry.name}`}
                type="button"
                className={`tool-btn tool-btn--result${entry.tool || entry.visual ? "" : " tool-btn--planned"}`}
                onClick={() => {
                  dispatch({ type: "selectTool", phase: k, name: entry.name });
                  onPicked();
                }}
              >
                <span className="tool-btn__phase" style={{ "--c": PHASE_THEME[k].color } as CSSProperties} aria-label={PHASES[k].name}>{k}</span>
                <span className="tool-btn__name">{entry.name}</span>
                <ToolState entry={entry} />
              </button>
            ))}
            {results.length === 0 && <p className="muted toollist__empty">No tool matches that name. Try a shorter word, such as "chart".</p>}
          </div>
        ) : (
          CATALOG[phase].map((g) => (
            <div key={g.name} className="toollist__group" role="group" aria-labelledby={`grp-${phase}-${g.name}`}>
              <span id={`grp-${phase}-${g.name}`} className="toollist__group-name">{g.name}</span>
              {g.entries.map((e) => {
                const on = e.name === selected;
                return (
                  <button
                    key={e.name}
                    type="button"
                    aria-pressed={on}
                    className={`tool-btn${on ? " tool-btn--on" : ""}${e.tool || e.visual ? "" : " tool-btn--planned"}`}
                    title={e.tool ? e.desc : e.visual ? `In Visual tools: ${e.desc}` : `Planned: ${e.desc}`}
                    onClick={() => dispatch({ type: "selectTool", phase, name: e.name })}
                  >
                    <span className="tool-btn__name">{e.name}</span>
                    <ToolState entry={e} saved={saved.get(e.name)} />
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
