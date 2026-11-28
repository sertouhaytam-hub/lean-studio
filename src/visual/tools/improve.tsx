/** Improve phase visuals: future-state VSM, Pugh matrix, DOE effect plots, process simulation. */
import { KeyboardEvent, useEffect, useSyncExternalStore } from "react";
import type { DoeState } from "../../forms/ImproveControlForms";
import { STATUS } from "../../theme/phases";
import { tipHandlers, ticks as niceTicks } from "../../components/charts/scale";
import { Button } from "../../components/ui";
import { mean } from "../../stats/descriptive";
import { fixed, int, num, pct } from "../../lib/format";
import { pughTotals } from "../models";
import { LineSim, offeredLoad, type SimConfig } from "../sim";
import { vsmMetrics } from "../vsm";
import { FONT, INK, Label, LINE, Lines, MUTED, n, param, rid, rowsOf, s, setRows, state, wrap } from "../kit";
import type { ExtraProps, Metric, VisualDef, VisualState } from "../types";
import { SAMPLE_VSM_PARAMS, SAMPLE_VSM_STEPS, VSM_FIELDS, VSM_PARAMS, VsmDrawing, vsmMetricsList, vsmOf, vsmSteps } from "./measure";

// ---------- Future-state value stream map ----------

const currentSample = vsmMetrics(SAMPLE_VSM_STEPS.map((r) => ({ name: r.process, ct: r.ct, inventory: r.inventory, operators: r.operators })), SAMPLE_VSM_PARAMS.demand, SAMPLE_VSM_PARAMS.available, SAMPLE_VSM_PARAMS.fg);

function CompareWithCurrent({ state: st, setState, project }: ExtraProps) {
  const current = project.visuals.vsm;
  const apply = (copySteps: boolean) => {
    const src = current ?? state({ steps: SAMPLE_VSM_STEPS }, SAMPLE_VSM_PARAMS);
    const m = vsmOf(src);
    let next: VisualState = { ...st, params: { ...st.params, curLead: Math.round(m.leadDays * 100) / 100, curVa: m.vaSec, curInv: m.totalInventory, curPce: m.pce ?? 0 } };
    if (copySteps) next = { tables: { ...next.tables, steps: rowsOf(src, "steps").map((r) => ({ ...r, id: rid(), kaizen: "" })) }, params: { ...src.params, ...next.params } };
    setState(next);
  };
  return (
    <div className="vextra">
      <span className="vextra__label">{current ? "Compare with your current-state map (Measure › Value stream map):" : "Compare with the sample current-state map:"}</span>
      <div className="vextra__row">
        <Button small onClick={() => apply(false)}>Update the comparison</Button>
        <Button small variant="ghost" onClick={() => { if (confirm("Replace these steps with a copy of the current-state map?")) apply(true); }}>Start from the current state</Button>
      </div>
    </div>
  );
}

export const futureVsm: VisualDef = {
  id: "futurevsm",
  phase: "I",
  name: "Future-state value stream map",
  short: "The redesigned flow with kaizen bursts and lead-time gains against today.",
  hint: "Write the change in each step's Kaizen column to add a burst. The bars compare the future state with the current-state map.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={4} y={14} width={10} height={8} fill={color} /><rect x={24} y={14} width={10} height={8} fill={color} opacity={0.6} />
      <path d="M14,18 H24" stroke={INK} />
      <path d="M29,4 l2,4 l4,-1 l-2,4 l3,3 l-4,1 l0,4 l-3,-3 l-3,3 l0,-4 l-4,-1 l3,-3 l-2,-4 l4,1 z" fill="#FDE047" stroke={STATUS.badFill} strokeWidth={0.8} />
      <path d="M4,32 H14 V35 H24 V32 H34" stroke={color} fill="none" />
    </svg>
  ),
  tables: [{ key: "steps", label: "Future process steps", addLabel: "Add a process step", fields: [...VSM_FIELDS, { key: "kaizen", label: "Kaizen (the change)", type: "text", wide: true }],
    blank: () => ({ process: "", ct: 0, co: 0, uptime: 100, operators: 1, inventory: 0, kaizen: "" }) }],
  params: VSM_PARAMS,
  sample: () => state({ steps: [
    { process: "Cut", ct: 39, co: 15, uptime: 95, operators: 1, inventory: 300, kaizen: "SMED: changeover 60 → 15 min" },
    { process: "Press", ct: 46, co: 12, uptime: 92, operators: 1, inventory: 200, kaizen: "Supermarket with kanban pull" },
    { process: "Weld", ct: 55, co: 10, uptime: 90, operators: 2, inventory: 120, kaizen: "Rebalance work: 62 → 55 s" },
    { process: "Paint", ct: 40, co: 30, uptime: 95, operators: 1, inventory: 300, kaizen: "" },
    { process: "Assemble", ct: 52, co: 0, uptime: 100, operators: 2, inventory: 100, kaizen: "FIFO lane, maximum 100" },
  ] }, { ...SAMPLE_VSM_PARAMS, fg: 460, curLead: Math.round(currentSample.leadDays * 100) / 100, curVa: currentSample.vaSec, curInv: currentSample.totalInventory, curPce: currentSample.pce ?? 0 }),
  size: () => ({ w: 1120, h: 790 }),
  Extra: CompareWithCurrent,
  Render: ({ state: st, theme, tip }) => {
    const m = vsmOf(st);
    const rows: [string, number, number, (v: number) => string][] = [
      ["Lead time (days)", param(st, "curLead", 0), m.leadDays, (v) => num(v, 3)],
      ["Inventory (units)", param(st, "curInv", 0), m.totalInventory, (v) => int(v)],
      ["Process cycle efficiency", param(st, "curPce", 0), m.pce ?? 0, (v) => pct(v, 3)],
    ];
    return (
      <g>
        <VsmDrawing st={st} theme={theme} tip={tip} kaizen />
        <g transform="translate(20 620)">
          <Label x={0} y={0} fill={INK} weight={700} size={14}>Future state against the current state</Label>
          {rows.map(([label, cur, fut, fmt], i) => {
            const max = Math.max(cur, fut) || 1;
            const better = label.startsWith("Process") ? fut > cur : fut < cur;
            const change = cur ? (fut - cur) / cur : 0;
            return (
              <g key={label} transform={`translate(${i * 360} 22)`}>
                <Label x={0} y={0} fill={INK} weight={700}>{label}</Label>
                <rect x={0} y={12} width={(300 * cur) / max} height={18} rx={3} fill="#CBD3DC" />
                <Label x={(300 * cur) / max + 6} y={26} fill={INK}>{`Now ${fmt(cur)}`}</Label>
                <rect x={0} y={38} width={(300 * fut) / max} height={18} rx={3} fill={theme.color} />
                <Label x={(300 * fut) / max + 6} y={52} fill={INK}>{`Future ${fmt(fut)}`}</Label>
                <Label x={0} y={80} fill={better ? STATUS.good : STATUS.bad} weight={700}>{cur ? `${change > 0 ? "+" : ""}${pct(change, 0)}` : "Set the current state"}</Label>
              </g>
            );
          })}
        </g>
      </g>
    );
  },
  metrics: (st) => {
    const m = vsmOf(st);
    const cur = param(st, "curLead", 0);
    const kaizens = vsmSteps(st).filter((p) => p.kaizen).length;
    return [
      ...vsmMetricsList(st).slice(0, 3),
      { label: "Lead time cut", value: cur ? pct((cur - m.leadDays) / cur, 0) : "—", tone: cur && m.leadDays < cur ? "good" : "warn" },
      { label: "Kaizen bursts", value: String(kaizens) },
    ];
  },
};

// ---------- Pugh matrix ----------

const PG = { left: 280, colW: 150, top: 70, rowH: 40 };

function pughData(st: VisualState) {
  const criteria = rowsOf(st, "criteria").filter((r) => s(r.name));
  const alts = rowsOf(st, "alternatives").filter((r) => s(r.name));
  const baseline = alts.find((a) => s(a.name) === s(st.params.baseline)) ?? alts[0];
  const scoreOf = (cid: string, aid: string): -1 | 0 | 1 => {
    const v = n(rowsOf(st, "scores").find((x) => s(x.cid) === cid && s(x.aid) === aid)?.score, 0);
    return v > 0 ? 1 : v < 0 ? -1 : 0;
  };
  const totals = pughTotals(
    criteria.map((c) => ({ name: c.id, weight: n(c.weight, 1) })),
    alts.map((a) => a.id),
    (cid, aid) => scoreOf(cid, aid),
    baseline?.id ?? "",
  );
  return { criteria, alts, baseline, scoreOf, totals };
}

export const pugh: VisualDef = {
  id: "pugh",
  phase: "I",
  name: "Pugh matrix",
  short: "Solution options scored better, same or worse than a baseline, weighted by criteria.",
  hint: "Click a cell to cycle better (+), same (S) and worse (−) than the datum. The bars at the bottom are the weighted totals.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={2} y={4} width={36} height={30} fill="none" stroke={color} />
      {[14, 24].map((x) => <line key={x} x1={x} x2={x} y1={4} y2={34} stroke={color} opacity={0.5} />)}
      {[12, 20, 27].map((y) => <line key={y} x1={2} x2={38} y1={y} y2={y} stroke={color} opacity={0.5} />)}
      <text x={19} y={18} fontSize={7} fill={STATUS.goodFill}>+</text><text x={29} y={25} fontSize={7} fill={STATUS.badFill}>−</text>
    </svg>
  ),
  tables: [
    { key: "criteria", label: "Criteria", addLabel: "Add a criterion", blank: () => ({ name: "", weight: 3 }), fields: [{ key: "name", label: "Criterion", type: "text", wide: true }, { key: "weight", label: "Weight (1–5)", type: "number" }] },
    { key: "alternatives", label: "Options", addLabel: "Add an option", blank: () => ({ name: "" }), fields: [{ key: "name", label: "Option", type: "text", wide: true }] },
    { key: "scores", label: "Scores", hidden: true, addLabel: "", blank: () => ({}), fields: [] },
  ],
  params: [{ key: "baseline", label: "Datum (baseline option)", type: "select", options: (st) => rowsOf(st, "alternatives").map((r) => s(r.name)).filter(Boolean) }],
  sample: () => {
    const crit = [["Cuts the defect rate", 5], ["Cost to implement", 3], ["Time to implement", 2], ["Easy for operators", 3], ["Low risk of new problems", 4]];
    const alts = ["Current process", "Poka-yoke fixture", "Vision inspection", "Retrain inspectors", "Supplier PPAP"];
    const grid = [[0, 0, 0, 0, 0], [1, 1, 0, 1, 1], [1, -1, -1, 0, 0], [0, 1, 1, 0, -1], [1, 0, -1, 0, 1]];
    const st = state({ criteria: crit.map(([name, weight]) => ({ name, weight })), alternatives: alts.map((name) => ({ name })), scores: [] }, { baseline: alts[0] });
    const scores = alts.flatMap((_, a) => crit.map((_, c) => ({ id: rid(), cid: st.tables.criteria[c].id, aid: st.tables.alternatives[a].id, score: grid[a][c] })));
    return setRows(st, "scores", scores);
  },
  size: (st) => {
    const { criteria, alts } = pughData(st);
    return { w: Math.max(720, PG.left + alts.length * PG.colW + 30), h: PG.top + (criteria.length + 4) * PG.rowH + 60 + alts.length * 34 + 30 };
  },
  Render: ({ state: st, setState, theme, tip }) => {
    const { criteria, alts, baseline, scoreOf, totals } = pughData(st);
    const cycle = (cid: string, aid: string) => {
      const cur = scoreOf(cid, aid);
      const next = cur === 0 ? 1 : cur === 1 ? -1 : 0;
      const rows = rowsOf(st, "scores").filter((x) => !(s(x.cid) === cid && s(x.aid) === aid));
      setState(setRows(st, "scores", [...rows, { id: rid(), cid, aid, score: next }]));
    };
    const W = PG.left + alts.length * PG.colW;
    const sumsY = PG.top + criteria.length * PG.rowH;
    const best = [...totals].filter((t) => !t.baseline).sort((a, b) => b.weighted - a.weighted)[0];
    const maxAbs = Math.max(1, ...totals.map((t) => Math.abs(t.weighted)));
    const barY = sumsY + 4 * PG.rowH + 40;
    return (
      <g>
        <Label x={16} y={PG.top - 16} fill={INK} weight={700}>Criterion (weight)</Label>
        {alts.map((a, j) => {
          const x = PG.left + j * PG.colW;
          const isBase = a.id === baseline?.id;
          return (
            <g key={a.id}>
              <rect x={x} y={PG.top - 52} width={PG.colW} height={52} fill={isBase ? "#64748B" : theme.ink} stroke="#fff" />
              <Lines x={x + PG.colW / 2} y={PG.top - (isBase ? 32 : 26)} lines={wrap(s(a.name), 18, 2)} fill="#fff" weight={700} size={12} />
              {isBase && <Label x={x + PG.colW / 2} y={PG.top - 8} anchor="middle" fill="#fff" size={11}>Datum</Label>}
            </g>
          );
        })}
        {criteria.map((c, i) => {
          const y = PG.top + i * PG.rowH;
          return (
            <g key={c.id}>
              <rect x={0} y={y} width={W} height={PG.rowH} fill={i % 2 ? "#fff" : "#F7F9FB"} />
              <Label x={16} y={y + 25} fill={INK}>{`${wrap(s(c.name), 30, 1)[0]} (${num(n(c.weight, 1))})`}</Label>
              {alts.map((a, j) => {
                const x = PG.left + j * PG.colW;
                const isBase = a.id === baseline?.id;
                const sc = isBase ? 0 : scoreOf(c.id, a.id);
                const fill = sc > 0 ? STATUS.goodTint : sc < 0 ? STATUS.badTint : "#F1F4F6";
                const color = sc > 0 ? STATUS.good : sc < 0 ? STATUS.bad : MUTED;
                const word = sc > 0 ? "better than" : sc < 0 ? "worse than" : "the same as";
                const label = `${s(a.name)} on ${s(c.name)}: ${word} the datum`;
                const onKey = (e: KeyboardEvent) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    cycle(c.id, a.id);
                  }
                };
                return (
                  <g key={a.id} className={isBase ? undefined : "vclick"} tabIndex={isBase ? undefined : 0} role={isBase ? undefined : "button"} aria-label={isBase ? undefined : `${label}. Press Enter to change.`}
                    onClick={isBase ? undefined : () => cycle(c.id, a.id)} onKeyDown={isBase ? undefined : onKey} {...tipHandlers(tip, () => label)}>
                    <rect x={x + 4} y={y + 4} width={PG.colW - 8} height={PG.rowH - 8} rx={6} fill={fill} />
                    <text x={x + PG.colW / 2} y={y + 27} textAnchor="middle" fontFamily={FONT} fontSize={18} fontWeight={700} fill={color}>{sc > 0 ? "+" : sc < 0 ? "−" : "S"}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {([["Sum of +", (t: (typeof totals)[number]) => String(t.plus)], ["Sum of −", (t: (typeof totals)[number]) => String(t.minus)], ["Sum of S", (t: (typeof totals)[number]) => String(t.same)], ["Weighted total", (t: (typeof totals)[number]) => (t.baseline ? "0" : `${t.weighted > 0 ? "+" : ""}${t.weighted}`)]] as const).map(([label, fn], i) => (
          <g key={label}>
            <rect x={0} y={sumsY + i * PG.rowH} width={W} height={PG.rowH} fill={i === 3 ? theme.soft : "#fff"} stroke={LINE} />
            <Label x={16} y={sumsY + i * PG.rowH + 25} fill={INK} weight={i === 3 ? 700 : 400}>{label}</Label>
            {totals.map((t, j) => <Label key={t.name} x={PG.left + j * PG.colW + PG.colW / 2} y={sumsY + i * PG.rowH + 25} anchor="middle" fill={INK} weight={i === 3 ? 700 : 400}>{fn(t)}</Label>)}
          </g>
        ))}
        <Label x={16} y={barY - 12} fill={INK} weight={700}>Weighted total against the datum</Label>
        <line x1={PG.left + 110} x2={PG.left + 110} y1={barY - 4} y2={barY + alts.length * 34} stroke={INK} />
        {totals.map((t, j) => {
          const a = alts[j];
          const w = (Math.abs(t.weighted) / maxAbs) * 260;
          const y = barY + j * 34;
          return (
            <g key={t.name}>
              <Label x={PG.left + 100} y={y + 17} anchor="end" fill={INK} weight={best && t.name === best.name ? 700 : 400}>{wrap(s(a.name), 24, 1)[0]}</Label>
              <rect x={t.weighted >= 0 ? PG.left + 110 : PG.left + 110 - w} y={y + 4} width={Math.max(2, w)} height={20} rx={3} fill={t.baseline ? "#CBD3DC" : t.weighted >= 0 ? STATUS.goodFill : STATUS.badFill} />
              <Label x={PG.left + 110 + (t.weighted >= 0 ? w + 6 : 6)} y={y + 19} fill={INK}>{t.baseline ? "Datum" : String(t.weighted)}</Label>
            </g>
          );
        })}
      </g>
    );
  },
  metrics: (st) => {
    const { alts, totals } = pughData(st);
    const ranked = [...totals].filter((t) => !t.baseline).sort((a, b) => b.weighted - a.weighted);
    const nameOf = (id: string) => s(alts.find((a) => a.id === id)?.name);
    const best = ranked[0];
    const tie = ranked[1] && ranked[1].weighted === best?.weighted;
    return [
      { label: "Best option", value: best ? `${nameOf(best.name)} (${best.weighted > 0 ? "+" : ""}${best.weighted})` : "—", tone: best && best.weighted > 0 ? "good" : "warn" },
      { label: "Runner-up", value: ranked[1] ? `${nameOf(ranked[1].name)} (${ranked[1].weighted})` : "—" },
      ...(tie ? [{ label: "Tie", value: "The top two score the same. Add a criterion or refine weights.", tone: "warn" as const }] : []),
    ];
  },
};

// ---------- DOE main effects and interactions ----------

const FACTORS = ["a", "b", "c"] as const;
const LEVELS = ["Low", "High"];

function doeRows(st: VisualState) {
  return rowsOf(st, "runs").map((r) => ({ a: s(r.a), b: s(r.b), c: s(r.c), y: n(r.y) })).filter((r) => Number.isFinite(r.y) && LEVELS.includes(r.a) && LEVELS.includes(r.b) && LEVELS.includes(r.c));
}

function levelMean(rows: ReturnType<typeof doeRows>, f: (typeof FACTORS)[number], level: string) {
  const ys = rows.filter((r) => r[f] === level).map((r) => r.y);
  return ys.length ? mean(ys) : NaN;
}

function effects(st: VisualState) {
  const rows = doeRows(st);
  const names = { a: s(st.params.nameA) || "A", b: s(st.params.nameB) || "B", c: s(st.params.nameC) || "C" };
  const main = FACTORS.map((f) => ({ f, name: names[f], low: levelMean(rows, f, "Low"), high: levelMean(rows, f, "High") })).map((e) => ({ ...e, effect: e.high - e.low }));
  const pair = (s(st.params.pair) || "A × B").split(" × ").map((x) => x.toLowerCase()) as [(typeof FACTORS)[number], (typeof FACTORS)[number]];
  const cell = (l1: string, l2: string) => {
    const ys = rows.filter((r) => r[pair[0]] === l1 && r[pair[1]] === l2).map((r) => r.y);
    return ys.length ? mean(ys) : NaN;
  };
  const interaction = (cell("High", "High") - cell("Low", "High") - (cell("High", "Low") - cell("Low", "Low"))) / 2;
  return { rows, names, main, pair, cell, interaction };
}

function DoeImport({ state: st, setState, project }: ExtraProps) {
  const doe = project.forms.doe as DoeState | undefined;
  const ready = !!doe?.runs && doe.runs.length > 0 && doe.runs[0].coded.length === doe.factors.length && doe.responses.length === doe.runs.length && doe.responses.every((r) => r.trim() !== "" && Number.isFinite(Number(r)));
  if (!doe) return null;
  const apply = () => {
    if (!doe.runs) return;
    const rows = doe.runs.map((run, i) => ({ id: rid(), a: run.coded[0] > 0 ? "High" : "Low", b: run.coded[1] > 0 ? "High" : "Low", c: (run.coded[2] ?? -1) > 0 ? "High" : "Low", y: Number(doe.responses[i]) }));
    setState({ tables: { runs: rows }, params: { ...st.params, nameA: doe.factors[0]?.name ?? "A", nameB: doe.factors[1]?.name ?? "B", nameC: doe.factors[2]?.name ?? "C" } });
  };
  return (
    <div className="vextra">
      <span className="vextra__label">{ready ? "Use the results from Improve › Full factorial design:" : "Your full factorial design in the workbench is not complete yet (every run needs a response)."}</span>
      {ready && <div className="vextra__row"><Button small onClick={apply}>Use my run sheet</Button>{doe.factors.length > 3 && <span className="muted small">Only the first three factors are plotted.</span>}</div>}
    </div>
  );
}

const DP = { panelW: 300, panelH: 230, top: 50 };

export const doePlots: VisualDef = {
  id: "doeplots",
  phase: "I",
  name: "Main effects and interaction plots",
  short: "How each factor, and each pair of factors, moves the response in an experiment.",
  hint: "Steeper lines mean bigger effects. In the interaction plot, lines that are not parallel mean the factors interact.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <path d="M4,30 L18,12" stroke={color} strokeWidth={2} /><path d="M22,14 L36,30" stroke={color} strokeWidth={2} />
      <path d="M22,30 L36,12" stroke={INK} strokeWidth={1.4} strokeDasharray="2 2" />
    </svg>
  ),
  tables: [{ key: "runs", label: "Runs", addLabel: "Add a run", blank: () => ({ a: "Low", b: "Low", c: "Low", y: null }),
    fields: [
      { key: "a", label: "Factor A", type: "select", options: LEVELS }, { key: "b", label: "Factor B", type: "select", options: LEVELS },
      { key: "c", label: "Factor C", type: "select", options: LEVELS }, { key: "y", label: "Response", type: "number" },
    ] }],
  params: [
    { key: "nameA", label: "Factor A name", type: "text" }, { key: "nameB", label: "Factor B name", type: "text" }, { key: "nameC", label: "Factor C name", type: "text" },
    { key: "response", label: "Response name", type: "text" },
    { key: "pair", label: "Interaction to plot", type: "select", options: ["A × B", "A × C", "B × C"] },
    { key: "goal", label: "Goal", type: "select", options: ["Maximize", "Minimize"] },
  ],
  sample: () => {
    let seed = 9;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const norm = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
    const rows: Record<string, string | number>[] = [];
    for (let rep = 0; rep < 2; rep++) {
      for (let i = 0; i < 8; i++) {
        const A = i & 1 ? 1 : -1;
        const B = i & 2 ? 1 : -1;
        const C = i & 4 ? 1 : -1;
        rows.push({ a: A > 0 ? "High" : "Low", b: B > 0 ? "High" : "Low", c: C > 0 ? "High" : "Low", y: Math.round((42 + 3.1 * A + 1.4 * B - 0.6 * C + 1.6 * A * B + 0.45 * norm()) * 10) / 10 });
      }
    }
    return state({ runs: rows }, { nameA: "Temperature", nameB: "Pressure", nameC: "Dwell time", response: "Bond strength (N)", pair: "A × B", goal: "Maximize" });
  },
  size: () => ({ w: 3 * DP.panelW + 80, h: DP.top + DP.panelH + 90 + DP.panelH + 70 }),
  Extra: DoeImport,
  Render: ({ state: st, theme, tip }) => {
    const { rows, main, names, pair, cell, interaction } = effects(st);
    if (rows.length < 4) return <Label x={400} y={120} anchor="middle" fill={STATUS.warn}>Add at least four runs with a response.</Label>;
    const ys = rows.map((r) => r.y);
    const lo = Math.min(...main.flatMap((m) => [m.low, m.high]).filter(Number.isFinite), ...[cell("Low", "Low"), cell("High", "High"), cell("Low", "High"), cell("High", "Low")].filter(Number.isFinite));
    const hi = Math.max(...main.flatMap((m) => [m.low, m.high]).filter(Number.isFinite), ...[cell("Low", "Low"), cell("High", "High"), cell("Low", "High"), cell("High", "Low")].filter(Number.isFinite));
    const pad = (hi - lo || 1) * 0.15;
    const grand = mean(ys);
    const Y = (top: number) => (v: number) => top + 20 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (DP.panelH - 50);
    const big = Math.max(...main.map((m) => Math.abs(m.effect)).filter(Number.isFinite));
    const iy = DP.top + DP.panelH + 90;
    const iY = Y(iy);
    const pairNames = [names[pair[0]], names[pair[1]]];
    return (
      <g>
        <Label x={20} y={28} fill={INK} weight={700} size={14}>{`Main effects for ${s(st.params.response) || "the response"}`}</Label>
        {main.map((m, i) => {
          const x0 = 50 + i * DP.panelW;
          const yy = Y(DP.top);
          const xl = x0 + 50;
          const xh = x0 + DP.panelW - 70;
          const isBig = Math.abs(m.effect) === big;
          const describeEffect = () => `${m.name}: Low ${num(m.low, 4)}, High ${num(m.high, 4)}, effect ${m.effect > 0 ? "+" : ""}${num(m.effect, 3)}`;
          return (
            <g key={m.f} tabIndex={0} aria-label={describeEffect()} {...tipHandlers(tip, describeEffect)}>
              <rect x={x0} y={DP.top} width={DP.panelW - 20} height={DP.panelH} fill={isBig ? theme.tint : "#FAFBFC"} stroke={isBig ? theme.color : LINE} rx={6} />
              <line x1={x0 + 10} x2={x0 + DP.panelW - 30} y1={yy(grand)} y2={yy(grand)} stroke={MUTED} strokeDasharray="4 4" />
              {Number.isFinite(m.low) && Number.isFinite(m.high) && <line x1={xl} x2={xh} y1={yy(m.low)} y2={yy(m.high)} stroke={theme.color} strokeWidth={3} />}
              <circle cx={xl} cy={yy(m.low)} r={6} fill={theme.ink} />
              <circle cx={xh} cy={yy(m.high)} r={6} fill={theme.ink} />
              <Label x={xl} y={DP.top + DP.panelH - 10} anchor="middle">Low</Label>
              <Label x={xh} y={DP.top + DP.panelH - 10} anchor="middle">High</Label>
              <Label x={x0 + 12} y={DP.top + 20} fill={INK} weight={700}>{`${m.name}: ${m.effect > 0 ? "+" : ""}${num(m.effect, 3)}`}</Label>
            </g>
          );
        })}
        {niceTicks(lo - pad, hi + pad, 4).map((t) => <Label key={t} x={44} y={Y(DP.top)(t) + 4} anchor="end" size={11}>{num(t, 4)}</Label>)}
        <Label x={20} y={iy - 22} fill={INK} weight={700} size={14}>{`Interaction: ${pairNames[0]} × ${pairNames[1]}`}</Label>
        <rect x={50} y={iy} width={DP.panelW * 1.6} height={DP.panelH} fill="#FAFBFC" stroke={LINE} rx={6} />
        {LEVELS.map((l2, k) => {
          const color = k ? theme.color : INK;
          const x1 = 110;
          const x2 = 50 + DP.panelW * 1.6 - 70;
          const a = cell("Low", l2);
          const b = cell("High", l2);
          return (
            <g key={l2}>
              {Number.isFinite(a) && Number.isFinite(b) && <line x1={x1} x2={x2} y1={iY(a)} y2={iY(b)} stroke={color} strokeWidth={3} strokeDasharray={k ? undefined : "8 5"} />}
              <circle cx={x1} cy={iY(a)} r={5} fill={color} /><circle cx={x2} cy={iY(b)} r={5} fill={color} />
              <Label x={x2 + 12} y={iY(b) + 4} fill={color} weight={700}>{`${pairNames[1]} ${l2}`}</Label>
            </g>
          );
        })}
        <Label x={110} y={iy + DP.panelH - 10} anchor="middle">{`${pairNames[0]} Low`}</Label>
        <Label x={50 + DP.panelW * 1.6 - 70} y={iy + DP.panelH - 10} anchor="middle">{`${pairNames[0]} High`}</Label>
        <g transform={`translate(${50 + DP.panelW * 1.6 + 30} ${iy + 20})`}>
          <Lines x={150} y={40} lines={wrap(Math.abs(interaction) > Math.max(0.5, big * 0.25) ? `Strong interaction (${num(interaction, 3)}): the effect of ${pairNames[0]} depends on ${pairNames[1]}.` : `Weak interaction (${num(interaction, 3)}): the two factors act mostly independently.`, 34, 4)} size={13} anchor="middle" fill={INK} />
        </g>
      </g>
    );
  },
  metrics: (st) => {
    const { rows, main, names, pair, interaction } = effects(st);
    if (rows.length < 4) return [];
    const goal = s(st.params.goal) || "Maximize";
    const ranked = [...main].filter((m) => Number.isFinite(m.effect)).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
    const best = main.map((m) => `${m.name} ${(goal === "Maximize") === m.effect > 0 ? "High" : "Low"}`).join(", ");
    return [
      { label: "Largest effect", value: ranked[0] ? `${ranked[0].name} (${ranked[0].effect > 0 ? "+" : ""}${num(ranked[0].effect, 3)})` : "—", tone: "warn" },
      { label: `${names[pair[0]]} × ${names[pair[1]]} interaction`, value: num(interaction, 3) },
      { label: `Settings to ${goal.toLowerCase()}`, value: best, tone: "good" },
      { label: "Runs", value: String(rows.length) },
    ] as Metric[];
  },
};

// ---------- Process simulation ----------

const simStore = { sim: null as LineSim | null, key: "", playing: false, speed: 5, version: 0, listeners: new Set<() => void>() };
const emit = () => {
  simStore.version++;
  simStore.listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  simStore.listeners.add(l);
  return () => simStore.listeners.delete(l);
};

function simConfig(st: VisualState): SimConfig {
  return {
    arrivalPerHour: param(st, "arrival", 0),
    seed: Math.round(param(st, "seed", 1)) || 1,
    stations: rowsOf(st, "stations").filter((r) => s(r.name)).map((r) => ({ name: s(r.name), ct: Math.max(0.01, n(r.ct, 1)), cv: Math.max(0, n(r.cv, 0)), servers: Math.max(0, Math.round(n(r.servers, 1))) })),
  };
}

function simFor(st: VisualState): LineSim {
  const cfg = simConfig(st);
  const key = JSON.stringify(cfg);
  if (!simStore.sim || key !== simStore.key) {
    simStore.sim = new LineSim(cfg);
    simStore.key = key;
  }
  return simStore.sim;
}

function useSimVersion() {
  return useSyncExternalStore(subscribe, () => simStore.version, () => simStore.version);
}

const hhmm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.floor(min % 60)).padStart(2, "0")} min`;

function SimControls({ state: st }: ExtraProps) {
  useSimVersion();
  const sim = simFor(st);
  const snap = sim.snapshot();
  const toggle = () => {
    simStore.playing = !simStore.playing;
    emit();
  };
  return (
    <div className="vextra">
      <span className="vextra__label">Run the line</span>
      <div className="vextra__row">
        <Button variant="primary" small onClick={toggle}>{simStore.playing ? "Pause" : "Play"}</Button>
        <Button small onClick={() => { sim.advance(sim.t + 30); emit(); }}>Step 30 min</Button>
        <Button small variant="ghost" onClick={() => { simStore.sim = null; simStore.playing = false; emit(); }}>Reset</Button>
        <label className="vextra__speed">Speed
          <select className="input input--small" value={simStore.speed} onChange={(e) => { simStore.speed = Number(e.target.value); emit(); }}>
            {[1, 5, 20, 60].map((v) => <option key={v} value={v}>{v} min per second</option>)}
          </select>
        </label>
      </div>
      <dl className="vextra__stats">
        <div><dt>Simulated</dt><dd>{hhmm(snap.t)}</dd></div>
        <div><dt>Finished</dt><dd>{int(snap.done)}</dd></div>
        <div><dt>Throughput</dt><dd>{`${num(snap.throughputPerHour, 3)}/h`}</dd></div>
        <div><dt>Average lead time</dt><dd>{snap.avgLeadMin === null ? "—" : `${num(snap.avgLeadMin, 3)} min`}</dd></div>
        <div><dt>Work in process</dt><dd>{int(snap.wip)}</dd></div>
      </dl>
    </div>
  );
}

const SIM = { left: 150, boxW: 150, gap: 70, y: 150 };

export const simulation: VisualDef = {
  id: "simulation",
  phase: "I",
  name: "Process simulation",
  short: "An animated line: change arrivals, cycle times or staffing and watch queues build.",
  hint: "Press Play. Dots in front of a station are units waiting. The bar under each station is its utilisation; red means it cannot keep up.",
  Icon: ({ color }) => (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x={6} y={12} width={10} height={14} rx={2} fill={color} /><rect x={24} y={12} width={10} height={14} rx={2} fill={color} opacity={0.6} />
      {[2, 4].map((y) => <circle key={y} cx={3} cy={16 + y * 2} r={1.5} fill={INK} />)}
      {[18, 20, 22].map((x) => <circle key={x} cx={x} cy={30} r={1.5} fill={INK} />)}
    </svg>
  ),
  tables: [{ key: "stations", label: "Stations, in order", addLabel: "Add a station", blank: () => ({ name: "", ct: 3, cv: 0.3, servers: 1 }),
    fields: [
      { key: "name", label: "Station", type: "text" }, { key: "ct", label: "Cycle time (min)", type: "number" },
      { key: "cv", label: "Variability (CV)", type: "number" }, { key: "servers", label: "Staff or machines", type: "number" },
    ] }],
  params: [{ key: "arrival", label: "Arrivals per hour", type: "number" }, { key: "seed", label: "Random seed", type: "number", help: "Change it for a different random run." }],
  sample: () => state({ stations: [
    { name: "Receive", ct: 2, cv: 0.3, servers: 1 }, { name: "Machine", ct: 5.5, cv: 0.5, servers: 2 },
    { name: "Inspect", ct: 2.8, cv: 0.8, servers: 1 }, { name: "Pack", ct: 2, cv: 0.3, servers: 1 },
  ] }, { arrival: 20, seed: 7 }),
  size: (st) => ({ w: SIM.left + Math.max(1, simConfig(st).stations.length) * (SIM.boxW + SIM.gap) + 140, h: 380 }),
  Extra: SimControls,
  Render: ({ state: st, theme, tip }) => {
    useSimVersion();
    const sim = simFor(st);
    const cfg = simConfig(st);
    const key = simStore.key;
    // Leaving the visual pauses the run, so it never animates out of sight.
    useEffect(() => () => {
      simStore.playing = false;
    }, []);
    useEffect(() => {
      if (!simStore.playing) return;
      let last = performance.now();
      let raf = requestAnimationFrame(function tick(now) {
        const dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        const live = simStore.sim;
        if (live) {
          live.advance(live.t + dt * simStore.speed);
          emit();
        }
        raf = requestAnimationFrame(tick);
      });
      return () => cancelAnimationFrame(raf);
    }, [simStore.playing, key]);
    const snap = sim.snapshot();
    const load = offeredLoad(cfg);
    const bottleneck = load.indexOf(Math.max(...load));
    const x = (i: number) => SIM.left + i * (SIM.boxW + SIM.gap);
    return (
      <g>
        <Label x={20} y={30} fill={INK} weight={700} size={14}>{`Simulated ${hhmm(snap.t)}: ${int(snap.done)} finished, ${int(snap.wip)} in process`}</Label>
        <circle cx={70} cy={SIM.y + 45} r={34} fill={theme.tint} stroke={theme.color} strokeWidth={2} />
        <Lines x={70} y={SIM.y + 45} lines={["Arrivals", `${num(cfg.arrivalPerHour)}/h`]} size={12} weight={700} />
        {cfg.stations.map((stn, i) => {
          const q = snap.queue[i] ?? 0;
          const busy = snap.busy[i] ?? 0;
          const util = snap.utilization[i] ?? 0;
          const rho = load[i];
          const color = util >= 0.95 || rho >= 1 ? STATUS.badFill : util >= 0.85 ? STATUS.warnFill : STATUS.goodFill;
          const describeStation = () => `${stn.name}: ${q} waiting, ${busy} of ${stn.servers} busy, utilisation ${pct(util, 0)} so far (expected ${Number.isFinite(rho) ? pct(rho, 0) : "no staff"})`;
          return (
            <g key={stn.name + i} tabIndex={0} aria-label={describeStation()} {...tipHandlers(tip, describeStation)}>
              {Array.from({ length: Math.min(q, 14) }, (_, k) => <circle key={k} cx={x(i) - 14 - (k % 7) * 8} cy={SIM.y + 30 + Math.floor(k / 7) * 12} r={3.6} fill={STATUS.warnFill} />)}
              {q > 14 && <Label x={x(i) - 14} y={SIM.y + 74} anchor="end" fill={STATUS.warn} weight={700} size={11}>{`+${q - 14}`}</Label>}
              <rect x={x(i)} y={SIM.y} width={SIM.boxW} height={90} rx={8} fill="#fff" stroke={i === bottleneck ? STATUS.badFill : theme.color} strokeWidth={i === bottleneck ? 3 : 1.8} />
              <Label x={x(i) + SIM.boxW / 2} y={SIM.y + 22} anchor="middle" fill={INK} weight={700}>{wrap(stn.name, 16, 1)[0]}</Label>
              {Array.from({ length: Math.min(stn.servers, 6) }, (_, k) => <rect key={k} x={x(i) + 14 + k * 21} y={SIM.y + 36} width={16} height={16} rx={3} fill={k < busy ? theme.color : "#E3E8EE"} />)}
              <Label x={x(i) + SIM.boxW / 2} y={SIM.y + 76} anchor="middle" size={11}>{`${num(stn.ct)} min, CV ${fixed(stn.cv, 1)}`}</Label>
              <rect x={x(i)} y={SIM.y + 104} width={SIM.boxW} height={10} rx={5} fill="#EEF1F4" />
              <rect x={x(i)} y={SIM.y + 104} width={SIM.boxW * Math.min(1, util)} height={10} rx={5} fill={color} />
              <Label x={x(i)} y={SIM.y + 132} fill={INK} size={12}>{`Utilisation ${pct(util, 0)}`}</Label>
              <Label x={x(i)} y={SIM.y + 148} size={11}>{`Expected ${Number.isFinite(rho) ? pct(rho, 0) : "—"}`}</Label>
              {i === bottleneck && <Label x={x(i) + SIM.boxW / 2} y={SIM.y - 10} anchor="middle" fill={STATUS.bad} weight={700} size={12}>Bottleneck</Label>}
              <path d={`M${(i === 0 ? 104 : x(i - 1) + SIM.boxW + 6)},${SIM.y + 45} H${x(i) - 8}`} stroke={MUTED} strokeWidth={1.5} strokeDasharray="4 4" />
            </g>
          );
        })}
        {cfg.stations.length > 0 && (
          <g>
            <path d={`M${x(cfg.stations.length - 1) + SIM.boxW + 6},${SIM.y + 45} H${x(cfg.stations.length) - 6}`} stroke={MUTED} strokeWidth={1.5} strokeDasharray="4 4" />
            <rect x={x(cfg.stations.length)} y={SIM.y + 15} width={100} height={60} rx={8} fill={theme.soft} />
            <Lines x={x(cfg.stations.length) + 50} y={SIM.y + 45} lines={["Finished", int(snap.done)]} size={13} weight={700} />
          </g>
        )}
        <Label x={20} y={350} size={12}>{simStore.playing ? "Running. Change a value on the left to restart with the new setup." : "Paused. Press Play to start, or Step to move 30 minutes."}</Label>
      </g>
    );
  },
  metrics: (st) => {
    const cfg = simConfig(st);
    if (!cfg.stations.length) return [];
    const load = offeredLoad(cfg);
    const capacity = Math.min(...cfg.stations.map((stn) => (stn.servers * 60) / stn.ct));
    const b = load.indexOf(Math.max(...load));
    return [
      { label: "Line capacity", value: `${num(capacity, 3)} units/h` },
      { label: "Demand", value: `${num(cfg.arrivalPerHour)} units/h`, tone: cfg.arrivalPerHour >= capacity ? "bad" : undefined },
      { label: "Bottleneck", value: `${cfg.stations[b].name} (${Number.isFinite(load[b]) ? pct(load[b], 0) : "no staff"} busy)`, tone: load[b] >= 0.9 ? "bad" : load[b] >= 0.8 ? "warn" : "good" },
    ];
  },
};

export const IMPROVE_VISUALS = [futureVsm, pugh, doePlots, simulation];
