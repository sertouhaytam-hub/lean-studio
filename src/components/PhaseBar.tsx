import type { CSSProperties, Dispatch } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { phaseStatus } from "../project/status";
import { PHASE_THEME } from "../theme/phases";
import { PHASES } from "../tools/catalog";
import { PHASE_ORDER } from "../tools/types";
import { getVisual, visualsFor } from "../visual/registry";
import { IconAlert, IconCheck } from "./icons";

/**
 * The DMAIC stepper: one chevron per phase, in order. The letter badge is
 * outlined until the phase is started and filled after; the current phase is
 * tinted and outlined in its colour. A check marks a passed tollgate and a
 * warning sign marks results that need rerunning, so state never relies on
 * colour alone. In the visual suite it also offers "All tools".
 */
export function PhaseBar({ project, dispatch }: { project: Project; dispatch: Dispatch<Action> }) {
  const visual = project.view === "visual";
  const openTool = visual ? getVisual(project.visualTool) : undefined;
  const allSelected = visual && !openTool && project.visualFilter === "all";
  const isCurrent = (k: string) => (visual ? (openTool ? openTool.phase === k : project.visualFilter === k) : project.phase === k);
  return (
    <nav aria-label="DMAIC phases" className={`phasebar${visual ? " phasebar--visual" : ""}`}>
      {visual && (
        <button type="button" className={`phase phase--all${allSelected ? " phase--current" : ""}`} aria-current={allSelected ? "page" : undefined} onClick={() => dispatch({ type: "setVisualFilter", filter: "all" })}>
          <span className="phase__grid" aria-hidden="true">{PHASE_ORDER.map((k) => <i key={k} style={{ background: PHASE_THEME[k].color }} />)}</span>
          <span className="phase__text">
            <span className="phase__name">All tools</span>
            <span className="phase__status">{visualsFor("all").length} visual tools</span>
          </span>
        </button>
      )}
      {PHASE_ORDER.map((k) => {
        const status = phaseStatus(project, k);
        const current = isCurrent(k);
        const t = PHASE_THEME[k];
        const letterState = current ? "current" : status.started ? "started" : "empty";
        return (
          <button
            key={k}
            type="button"
            className={`phase${current ? " phase--current" : ""}`}
            style={{ "--c": t.color, "--ci": t.ink, "--ct": t.tint } as CSSProperties}
            aria-current={current ? "step" : undefined}
            onClick={() => dispatch(visual ? { type: "setVisualFilter", filter: k } : { type: "setPhase", phase: k })}
          >
            <span className={`phase__letter phase__letter--${letterState}`} aria-hidden="true">{k}</span>
            <span className="phase__text">
              <span className="phase__name">{PHASES[k].name}</span>
              <span className={`phase__status${status.needsRerun ? " phase__status--warn" : status.passed && !visual ? " phase__status--passed" : ""}`}>
                {status.needsRerun ? <IconAlert size={13} /> : status.passed && !visual ? <IconCheck size={13} /> : null}
                {visual && !status.needsRerun ? `${visualsFor(k).length} visual tools` : status.label}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
