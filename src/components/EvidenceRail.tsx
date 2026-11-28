import type { Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { changedColumns } from "../project/staleness";
import { PHASES } from "../tools/catalog";
import { buildReportHtml, downloadFile, safeFileName } from "../lib/exportReport";
import { dateTimeLabel } from "../lib/format";
import { IconAlert, IconCheck, IconDownload } from "./icons";
import { Button, RemoveButton } from "./ui";

/** Right-hand rail: the current phase's summary — saved results, its tollgate and its deliverable. */
export function EvidenceRail({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const phase = project.phase;
  const info = PHASES[phase];
  const items = project.evidence.filter((e) => e.phase === phase);
  const gatesDone = info.gates.filter((_, i) => project.gates[`${phase}:${i}`]).length;
  return (
    <aside aria-labelledby="rail-title" className="rail">
      <div className="rail__head">
        <h2 id="rail-title" className="panel-title">{info.name} summary</h2>
      </div>

      <section className="rail__section" aria-labelledby="rail-saved">
        <div className="rail__section-head">
          <h3 id="rail-saved" className="rail__title">Saved results</h3>
          <span className="rail__count">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <p className="rail__empty">Nothing saved yet. Run a tool and choose Save to keep the result here.</p>
        ) : (
          <ul className="evidence-list">
            {items.map((e) => {
              const changed = changedColumns(project.dataset, e.versions);
              return (
                <li key={e.id} className="evidence">
                  <div className="evidence__row">
                    <button type="button" className="evidence__title" title={`Open ${e.tool}`} onClick={() => dispatch({ type: "selectTool", phase, name: e.tool })}>{e.tool}</button>
                    <RemoveButton label={`Remove ${e.tool} from ${info.name}`} onClick={() => dispatch({ type: "removeEvidence", id: e.id })} />
                  </div>
                  <span className="evidence__note">{e.note}</span>
                  {changed.length > 0 ? (
                    <span className="evidence__stale"><IconAlert size={12} />Needs rerun: {changed.join(", ")} changed</span>
                  ) : (
                    <span className="evidence__time"><IconCheck size={12} />Saved {dateTimeLabel(e.savedAt)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rail__section" aria-labelledby="rail-gate">
        <div className="rail__section-head">
          <h3 id="rail-gate" className="rail__title">Tollgate</h3>
          <span className="rail__count">{gatesDone} of {info.gates.length}</span>
        </div>
        <div className="gates">
          {info.gates.map((g, i) => (
            <label key={g} className="check">
              <input type="checkbox" checked={!!project.gates[`${phase}:${i}`]} onChange={() => dispatch({ type: "toggleGate", phase, index: i })} />
              <span>{g}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="rail__section deliverable" aria-labelledby="rail-deliverable">
        <h3 id="rail-deliverable" className="rail__title">Deliverable</h3>
        <p className="deliverable__text">{info.deliverable}</p>
        <Button onClick={() => downloadFile(`${safeFileName(project.name)}-${info.name.toLowerCase()}.html`, buildReportHtml(project, [phase]), "text/html")}>
          <IconDownload />
          Export phase report
        </Button>
      </section>
    </aside>
  );
}
