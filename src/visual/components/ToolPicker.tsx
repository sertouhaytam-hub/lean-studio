/** The visual tool picker: one card per tool, grouped by phase in the All tools view. */
import type { Dispatch } from "react";
import type { Action } from "../../project/reducer";
import type { Project } from "../../project/types";
import { PHASE_THEME } from "../../theme/phases";
import { PHASES } from "../../tools/catalog";
import { PHASE_ORDER } from "../../tools/types";
import { IconArrowRight } from "../../components/icons";
import { searchVisuals } from "../registry";
import type { VisualDef } from "../types";

function Card({ def, dispatch }: { def: VisualDef; dispatch: Dispatch<Action> }) {
  const t = PHASE_THEME[def.phase];
  const Icon = def.Icon;
  return (
    <article className="vcard" style={{ "--c": t.color, "--ci": t.ink, "--ct": t.tint } as React.CSSProperties}>
      <div className="vcard__top">
        <span className="vcard__icon"><Icon color={t.color} /></span>
        <span className="vcard__badge"><b>{def.phase}</b> {PHASES[def.phase].name}</span>
      </div>
      <h3 className="vcard__title">{def.name}</h3>
      <p className="vcard__desc">{def.short}</p>
      <button type="button" className="vcard__launch" onClick={() => dispatch({ type: "openVisual", id: def.id, phase: def.phase })} aria-label={`Open ${def.name}`}>
        Open
        <IconArrowRight size={14} />
      </button>
    </article>
  );
}

export function ToolPicker({ project, dispatch, query }: { project: Project; dispatch: Dispatch<Action>; query: string }) {
  const filter = project.visualFilter;
  const list = searchVisuals(query, filter);
  const searching = query.trim() !== "";
  const grouped = !searching && filter === "all";
  return (
    <div className="vpicker">
      <div className="vpicker__head">
        <h1 className="vpicker__title">{searching ? `Visual tools matching "${query.trim()}"` : filter === "all" ? "All visual tools" : `${PHASES[filter].name} visual tools`}</h1>
        <p className="muted">{searching ? `${list.length} found across all phases.` : "Each tool opens with realistic sample data. Replace it with your own, import a CSV, or copy worksheet columns."}</p>
      </div>
      {list.length === 0 && <p className="callout callout--info">No visual tool matches that. Try a shorter word, such as "chart" or "map".</p>}
      {grouped ? (
        PHASE_ORDER.map((k) => {
          const items = list.filter((d) => d.phase === k);
          return (
            <section key={k} className="vpicker__group" aria-labelledby={`vg-${k}`}>
              <h2 id={`vg-${k}`} className="vpicker__phase">
                <span className="vpicker__letter" style={{ background: PHASE_THEME[k].color }}>{k}</span>
                {PHASES[k].name}
                <span className="muted small">{PHASES[k].purpose}</span>
              </h2>
              <div className="vgrid">{items.map((d) => <Card key={d.id} def={d} dispatch={dispatch} />)}</div>
            </section>
          );
        })
      ) : (
        <div className="vgrid">{list.map((d) => <Card key={d.id} def={d} dispatch={dispatch} />)}</div>
      )}
    </div>
  );
}
