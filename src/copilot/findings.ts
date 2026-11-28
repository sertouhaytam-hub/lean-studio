/**
 * What each phase copilot can tell from the project without any AI: checks on
 * the forms and visuals the team has filled in, and statistics on the
 * worksheet. Tools still showing sample data are left out.
 */
import type { Dispatch } from "react";
import type { Charter } from "../forms/DefineForms";
import type { Fishbone } from "../forms/AnalyzeForms";
import type { ControlPlanRow } from "../forms/TableForms";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import { columnKind, completeRows, numericCells, numbers, textCells } from "../data/dataset";
import { describe } from "../stats/descriptive";
import { andersonDarling } from "../stats/tests";
import { kruskalWallis } from "../stats/anova";
import { pearson } from "../stats/regression";
import { individualsChart } from "../stats/spc";
import { sigmaLevel } from "../stats/capability";
import { fixed, int, looksLikeRate, num, pct, pText } from "../lib/format";
import type { PhaseKey } from "../tools/types";
import { getVisual, visualState } from "../visual/registry";
import { rid, rowsOf, s, setRows, state as makeState } from "../visual/kit";
import type { VisualState } from "../visual/types";
import { offeredLoad } from "../visual/sim";
import { coveringLoop, openKaizenLoop, watchSignals } from "./watchdog";

export interface FindingAction {
  label: string;
  run: (project: Project, dispatch: Dispatch<Action>) => string | void;
}

export interface Finding {
  id: string;
  tone: "good" | "warn" | "bad" | "info";
  title: string;
  detail: string;
  actions?: FindingAction[];
}

/** The team's own data for a visual, or null while it still shows the sample. */
function own(project: Project, id: string): VisualState | null {
  const def = getVisual(id);
  if (!def) return null;
  if (def.link) return project.forms[def.link.formId] !== undefined ? visualState(def, project) : null;
  return project.visuals[id] ?? null;
}

const openVisual = (id: string, label: string): FindingAction => ({
  label,
  run: (_p, dispatch) => {
    const def = getVisual(id);
    if (def) dispatch({ type: "openVisual", id, phase: def.phase });
  },
});

const openWorkbench = (phase: PhaseKey, tool: string, label: string): FindingAction => ({
  label,
  run: (_p, dispatch) => {
    dispatch({ type: "setView", view: "workbench" });
    dispatch({ type: "selectTool", phase, name: tool });
  },
});

/** The worksheet column most likely to be the CTQ: rates, defects, times, yields. */
export function metricColumn(project: Project): string | null {
  const ds = project.dataset;
  if (!ds) return null;
  const numeric = ds.columns.filter((c) => columnKind(c) === "numeric").map((c) => c.name);
  const idLike = /^(month|week|day|year|date|id|index|row|sample_?size|units?)$/i;
  // Rates and yields are the usual CTQ; raw counts like Defects only when no rate exists.
  const first = (re: RegExp) => numeric.find((n) => re.test(n) && !idLike.test(n));
  return first(/rate|yield|ppm|percent|pct|proportion/i) ?? first(/defect|scrap|time|cost|weight|diameter|thickness|strength/i) ?? numeric.find((n) => !idLike.test(n)) ?? null;
}

function baseline(project: Project): { col: string; text: string; stable: boolean; fmt: (v: number) => string } | null {
  const col = metricColumn(project);
  if (!col || !project.dataset) return null;
  try {
    const xs = numbers(project.dataset, col);
    const d = describe(xs);
    const fmt = (v: number) => (looksLikeRate(col, xs) ? pct(v, 2) : num(v, 4));
    const flags = individualsChart(numericCells(project.dataset, col), project.rules).series[0].flags.length;
    return { col, stable: flags === 0, fmt, text: `${col} averages ${fmt(d.mean)} (SD ${fmt(d.sd)}) over ${d.n} rows; ${flags === 0 ? "the I chart shows no signals, so it is stable" : `${flags} points break control chart rules, so it is not stable yet`}.` };
  } catch {
    return null;
  }
}

/** Maps a worksheet factor to a 6M category for the fishbone. */
function categoryFor(column: string): keyof Fishbone {
  if (/region|site|plant|weather|temp|humid|season|location/i.test(column)) return "Environment";
  if (/shift|operator|inspector|team|crew|staff|person/i.test(column)) return "People";
  if (/machine|line|press|tool|equipment|cavity|station/i.test(column)) return "Machine";
  if (/supplier|lot|batch|material|resin|vendor/i.test(column)) return "Material";
  if (/gauge|gage|measure|inspect|method_of_measure/i.test(column)) return "Measurement";
  return "Method";
}

function addCause(project: Project, dispatch: Dispatch<Action>, category: keyof Fishbone, text: string, evidence: string, status: "open" | "ruled-out" | "confirmed"): string {
  const fb = { ...((project.forms.fishbone as Fishbone | undefined) ?? (Object.fromEntries(["Method", "Measurement", "Environment", "Material", "People", "Machine"].map((c) => [c, []])) as unknown as Fishbone)) };
  const list = [...((fb[category] as unknown as { id: string; text: string }[]) ?? [])];
  if (list.some((c) => c.text === text)) return `"${text}" is already on the fishbone.`;
  (fb as Record<string, unknown>)[category] = [...list, { id: rid(), text, evidence, status, subs: "" }];
  dispatch({ type: "setForm", formId: "fishbone", value: fb });
  return `Added "${text}" to the fishbone under ${category === "People" ? "Man (people)" : category === "Environment" ? "Mother Nature (environment)" : category}.`;
}

export function addKanbanCards(project: Project, dispatch: Dispatch<Action>, cards: { card: string; priority?: string; owner?: string }[]): string {
  const def = getVisual("kanban");
  if (!def) return "";
  const st = project.visuals.kanban ?? def.sample();
  const existing = new Set(rowsOf(st, "cards").map((r) => s(r.card)));
  const fresh = cards.filter((c) => c.card && !existing.has(c.card));
  dispatch({ type: "setVisualState", id: "kanban", state: setRows(st, "cards", [...rowsOf(st, "cards"), ...fresh.map((c) => ({ id: rid(), card: c.card, column: "To do", owner: c.owner ?? "", priority: c.priority ?? "Medium" }))]) });
  return fresh.length ? `Added ${fresh.length} card${fresh.length === 1 ? "" : "s"} to To do on the Kanban board.` : "Those cards are already on the Kanban board.";
}

// ---------- Define ----------

function defineFindings(project: Project): Finding[] {
  const out: Finding[] = [];
  const charter = project.forms.charter as Charter | undefined;
  const fields: [keyof Charter, string][] = [["problem", "problem statement"], ["ctq", "CTQ metric"], ["goal", "goal"], ["businessCase", "business case"], ["inScope", "scope"], ["sponsor", "sponsor"], ["lead", "project lead"]];
  const missing = fields.filter(([k]) => !charter?.[k]?.trim() || /\[[A-Z ]+\]/.test(charter?.[k] ?? "")).map(([, l]) => l);
  out.push(missing.length
    ? { id: "charter", tone: "warn", title: "The charter has gaps", detail: `Still missing or a placeholder: ${missing.join(", ")}.`, actions: [openWorkbench("D", "Project charter", "Open the charter")] }
    : { id: "charter", tone: "good", title: "The charter is complete", detail: "Problem, CTQ, goal, business case, scope and team are all filled in." });
  const b = baseline(project);
  if (b) {
    out.push({
      id: "baseline", tone: b.stable ? "info" : "warn", title: `Baseline for ${b.col}`, detail: b.text,
      actions: [{
        label: "Add the baseline to the problem statement",
        run: (p, dispatch) => {
          const c = (p.forms.charter as Charter | undefined) ?? { ctq: "", problem: "", businessCase: "", goal: "", inScope: "", outOfScope: "", sponsor: "", lead: "" };
          if (c.problem.includes("Baseline:")) return "The problem statement already has a baseline.";
          dispatch({ type: "setForm", formId: "charter", value: { ...c, problem: `${c.problem.trim()} Baseline: ${b.text}`.trim() } });
          return "Added the baseline to the problem statement.";
        },
      }],
    });
  }
  const sipoc = own(project, "sipoc");
  if (sipoc) {
    const steps = rowsOf(sipoc, "rows").map((r) => s(r.process)).filter(Boolean).length;
    const customers = rowsOf(sipoc, "rows").map((r) => s(r.customer)).filter(Boolean).length;
    if (steps < 4 || steps > 7 || customers === 0) out.push({ id: "sipoc", tone: "warn", title: "Check the SIPOC", detail: `${steps} process steps (aim for 4 to 7) and ${customers} customer groups.`, actions: [openVisual("sipoc", "Open the SIPOC")] });
  }
  const ctq = own(project, "ctq");
  if (ctq) {
    const noSpec = rowsOf(ctq, "rows").filter((r) => s(r.ctq) && !s(r.spec)).map((r) => s(r.ctq));
    if (noSpec.length) out.push({ id: "ctq", tone: "warn", title: `${noSpec.length} CTQ without a spec`, detail: `${noSpec.join(", ")} cannot be judged pass or fail without a target or limit.`, actions: [openVisual("ctq", "Open the CTQ tree")] });
  }
  const people = own(project, "stakeholder");
  if (people) {
    const risky = rowsOf(people, "people").filter((r) => Number(r.power) >= 5 && s(r.attitude) === "Resistant").map((r) => s(r.name));
    if (risky.length) out.push({ id: "stake", tone: "bad", title: "Resistant stakeholders with power", detail: `${risky.join(", ")} can block the project. Plan how to win their support before the Measure tollgate.`, actions: [openVisual("stakeholder", "Open the stakeholder matrix")] });
  }
  return out;
}

// ---------- Measure ----------

function measureFindings(project: Project): Finding[] {
  const out: Finding[] = [];
  const b = baseline(project);
  const ds = project.dataset;
  if (b && ds) {
    let normal = "";
    try {
      const ad = andersonDarling(numbers(ds, b.col));
      normal = ad.p >= 0.05 ? ` The data looks normal (Anderson-Darling ${pText(ad.p)}).` : ` The data is probably not normal (Anderson-Darling ${pText(ad.p)}); use nonparametric tests.`;
    } catch {
      normal = "";
    }
    out.push({ id: "base", tone: b.stable ? "good" : "warn", title: `Baseline: ${b.col}`, detail: `${b.text}${normal}`, actions: [openWorkbench("M", "I-MR chart", "Open the I-MR chart")] });
    const d = ds.columns.find((c) => /^defect/i.test(c.name) && columnKind(c) === "numeric");
    const u = ds.columns.find((c) => /sample_?size|units|inspected/i.test(c.name) && columnKind(c) === "numeric");
    if (d && u) {
      const defects = numericCells(ds, d.name).reduce<number>((a, v) => a + (v ?? 0), 0);
      const units = numericCells(ds, u.name).reduce<number>((a, v) => a + (v ?? 0), 0);
      try {
        const sl = sigmaLevel(defects, units, 1);
        out.push({ id: "sigma", tone: "info", title: "Sigma level", detail: `${int(defects)} defects in ${int(units)} units: ${int(sl.dpmo)} DPMO, ${sl.sigmaLevel === null ? "no defects seen" : `${fixed(sl.sigmaLevel, 2)} sigma`}.` });
      } catch {
        // Counts did not make sense together; skip.
      }
    }
  } else {
    out.push({ id: "nodata", tone: "info", title: "No worksheet data", detail: "Open a CSV file or load the sample data to get a baseline, a stability check and a sigma level." });
  }
  const vsm = own(project, "vsm");
  if (vsm) {
    const steps = rowsOf(vsm, "steps");
    const demand = Number(vsm.params.demand);
    const available = Number(vsm.params.available);
    const takt = demand > 0 && available > 0 ? available / demand : null;
    const slow = takt ? steps.filter((r) => Number(r.ct) > takt).map((r) => s(r.process)) : [];
    if (takt) out.push({ id: "vsm", tone: slow.length ? "bad" : "good", title: slow.length ? "Steps slower than takt" : "Every step meets takt", detail: slow.length ? `${slow.join(", ")} cannot keep up with a takt time of ${num(takt, 3)} s.` : `Takt time is ${num(takt, 3)} s and every cycle time is below it.`, actions: [openVisual("vsm", "Open the value stream map")] });
  }
  return out;
}

// ---------- Analyze ----------

function analyzeFindings(project: Project): Finding[] {
  const out: Finding[] = [];
  const pareto = own(project, "pareto");
  if (pareto) {
    const items = rowsOf(pareto, "items").map((r) => ({ c: s(r.category), n: Number(r.count) || 0 })).filter((i) => i.c && i.n > 0).sort((a, b) => b.n - a.n);
    const total = items.reduce((a, i) => a + i.n, 0);
    let cum = 0;
    const vital = items.filter((i) => {
      const before = cum;
      cum += i.n;
      return before / total < 0.8;
    });
    if (vital.length && total) {
      out.push({
        id: "pareto", tone: "warn", title: "The vital few", detail: `${vital.map((v) => v.c).join(", ")} make up ${pct(vital.reduce((a, v) => a + v.n, 0) / total, 0)} of the total. Find causes for these first.`,
        actions: [{ label: "Add them to the Kanban board", run: (p, dispatch) => addKanbanCards(p, dispatch, vital.map((v) => ({ card: `Find the root cause of ${v.c}`, priority: "High" }))) }],
      });
    }
  }
  const ds = project.dataset;
  const y = metricColumn(project);
  if (ds && y) {
    const numeric = ds.columns.filter((c) => columnKind(c) === "numeric" && c.name !== y && !/^(month|week|day|year|id|index|row)$/i.test(c.name) && !/size|units/i.test(c.name)).map((c) => c.name);
    const corr: { x: string; r: number; p: number }[] = [];
    for (const x of numeric) {
      try {
        const rows = completeRows(ds, [x, y]);
        const xs = numericCells(ds, x);
        const ys = numericCells(ds, y);
        const res = pearson(rows.map((i) => xs[i] as number), rows.map((i) => ys[i] as number));
        corr.push({ x, r: res.r, p: res.p });
      } catch {
        // Column without variation; skip.
      }
    }
    const strong = corr.filter((c) => c.p < 0.05).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 3);
    if (strong.length) {
      strong.forEach((c) => out.push({
        id: `corr-${c.x}`, tone: "warn", title: `${c.x} moves with ${y}`, detail: `r = ${fixed(c.r, 2)}, ${pText(c.p)}. Check it on a scatter diagram before calling it a cause.`,
        actions: [{
          label: "Plot it on the scatter diagram",
          run: (p, dispatch) => {
            const d = p.dataset!;
            const rows = completeRows(d, [c.x, y]);
            const xs = numericCells(d, c.x);
            const ys = numericCells(d, y);
            dispatch({ type: "setVisualState", id: "scatter", state: makeState({ points: rows.map((i) => ({ x: xs[i], y: ys[i], label: `Row ${i + 1}` })) }, { xName: c.x, yName: y, trend: true }) });
            dispatch({ type: "openVisual", id: "scatter", phase: "A" });
          },
        }],
      }));
    } else if (corr.length) {
      out.push({ id: "corr-none", tone: "info", title: `No number column relates to ${y}`, detail: `Checked ${corr.length} columns; none has a significant correlation with ${y}.` });
    }
    const groups = ds.columns.filter((c) => columnKind(c) === "text").map((c) => c.name);
    for (const g of groups) {
      const labels = textCells(ds, g);
      const ys = numericCells(ds, y);
      const map = new Map<string, number[]>();
      labels.forEach((l, i) => {
        if (l === null || ys[i] === null) return;
        (map.get(l) ?? map.set(l, []).get(l)!).push(ys[i] as number);
      });
      if (map.size < 2 || map.size > 12) continue;
      try {
        const kw = kruskalWallis([...map.entries()].map(([name, values]) => ({ name, values })));
        const matters = kw.p < 0.05;
        const cat = categoryFor(g);
        out.push({
          id: `grp-${g}`, tone: matters ? "bad" : "good", title: matters ? `${g} affects ${y}` : `${g} does not affect ${y}`,
          detail: `Kruskal-Wallis across ${map.size} groups: ${pText(kw.p)}. ${matters ? "Treat it as a confirmed cause and dig into why the groups differ." : "You can rule it out as a cause."}`,
          actions: [{ label: "Record it on the fishbone", run: (p, dispatch) => addCause(p, dispatch, cat, `${g} differences`, `Kruskal-Wallis on ${y}: ${pText(kw.p)}`, matters ? "confirmed" : "ruled-out") }],
        });
      } catch {
        // Groups without enough data; skip.
      }
    }
  }
  const fb = project.forms.fishbone as Fishbone | undefined;
  if (fb) {
    const open = (["Method", "Measurement", "Environment", "Material", "People", "Machine"] as const).flatMap((k) => fb[k] ?? []).filter((c) => c.status === "open");
    if (open.length) out.push({ id: "untested", tone: "warn", title: `${open.length} causes not tested yet`, detail: `${open.slice(0, 4).map((c) => c.text).join("; ")}${open.length > 4 ? "; …" : ""}.`, actions: [openVisual("fishbone", "Open the fishbone")] });
  }
  return out;
}

// ---------- Improve ----------

function improveFindings(project: Project): Finding[] {
  const out: Finding[] = [];
  const pugh = own(project, "pugh");
  if (pugh) {
    const def = getVisual("pugh")!;
    const best = def.metrics?.(pugh, { rules: project.rules }).find((m) => m.label === "Best option");
    if (best) {
      const name = best.value.replace(/\s*\([^)]*\)\s*$/, "");
      out.push({ id: "pugh", tone: "good", title: "Best option in the Pugh matrix", detail: `${best.value}. Pilot it before rolling it out.`, actions: [{ label: "Add a pilot card to the Kanban board", run: (p, dispatch) => addKanbanCards(p, dispatch, [{ card: `Pilot: ${name}`, priority: "High" }]) }] });
    }
  }
  const sim = own(project, "simulation");
  if (sim) {
    const stations = rowsOf(sim, "stations").filter((r) => s(r.name)).map((r) => ({ name: s(r.name), ct: Number(r.ct) || 1, cv: Number(r.cv) || 0, servers: Math.max(0, Math.round(Number(r.servers) || 0)) }));
    const cfg = { arrivalPerHour: Number(sim.params.arrival) || 0, stations, seed: 1 };
    const load = offeredLoad(cfg);
    const b = load.indexOf(Math.max(...load));
    if (b >= 0 && stations[b]) {
      const plusOne = offeredLoad({ ...cfg, stations: stations.map((st, i) => (i === b ? { ...st, servers: st.servers + 1 } : st)) })[b];
      out.push({
        id: "sim", tone: load[b] >= 0.9 ? "bad" : load[b] >= 0.8 ? "warn" : "good", title: `${stations[b].name} is the bottleneck`,
        detail: `It is busy ${pct(load[b], 0)} of the time. Queues grow fast above about 85%. One more person or machine there brings it to ${pct(plusOne, 0)}.`,
        actions: [{ label: `Add one at ${stations[b].name}`, run: (p, dispatch) => {
          const st = p.visuals.simulation!;
          dispatch({ type: "setVisualState", id: "simulation", state: setRows(st, "stations", rowsOf(st, "stations").map((r) => (s(r.name) === stations[b].name ? { ...r, servers: Math.round(Number(r.servers) || 0) + 1 } : r))) });
          return `Added one at ${stations[b].name} in the simulation.`;
        } }, openVisual("simulation", "Open the simulation")],
      });
    }
  }
  const fb = project.forms.fishbone as Fishbone | undefined;
  if (fb) {
    const confirmed = (["Method", "Measurement", "Environment", "Material", "People", "Machine"] as const).flatMap((k) => fb[k] ?? []).filter((c) => c.status === "confirmed");
    out.push(confirmed.length
      ? { id: "causes", tone: "info", title: `${confirmed.length} confirmed root cause${confirmed.length === 1 ? "" : "s"} to fix`, detail: `${confirmed.map((c) => c.text).join("; ")}. Ask Claude for countermeasures, then score them in the Pugh matrix.` }
      : { id: "causes", tone: "warn", title: "No confirmed root cause yet", detail: "Improve works best once Analyze has confirmed at least one cause with data." });
  }
  return out;
}

// ---------- Control ----------

function controlFindings(project: Project): Finding[] {
  const out: Finding[] = [];
  const signals = watchSignals(project);
  signals.forEach((sig) => {
    const loop = coveringLoop(project, sig);
    out.push({
      id: sig.key, tone: "bad", title: `Signal on ${sig.source}`, detail: `${sig.detail}${loop ? ` A Kaizen loop is ${loop.status}.` : ""}`,
      actions: [
        ...(loop ? [] : [{ label: "Open a Kaizen loop", run: (p: Project, dispatch: Dispatch<Action>) => (openKaizenLoop(p, dispatch, sig) ? "Opened a Kaizen loop back to Analyze and added a card to the Kanban board." : "That loop is already open.") }]),
        ...(sig.where.kind === "visual" ? [openVisual(sig.where.id, "Open the chart")] : []),
      ],
    });
  });
  if (!project.visuals.spc) {
    out.push({ id: "spc-sample", tone: "info", title: "The SPC chart still shows sample data", detail: "The watchdog watches it once you enter or edit your own data there, and any control chart you save as evidence.", actions: [openVisual("spc", "Open the SPC charts")] });
  } else if (signals.length === 0) {
    out.push({ id: "spc-ok", tone: "good", title: "No control chart signals", detail: "Every watched chart is in control under this project's run rules." });
  }
  const kanban = own(project, "kanban");
  if (kanban) {
    const over = ["To do", "In progress"].filter((c) => {
      const limit = Number(kanban.params[c === "To do" ? "wipTodo" : "wipDoing"]);
      return limit > 0 && rowsOf(kanban, "cards").filter((r) => s(r.column) === c).length > limit;
    });
    if (over.length) out.push({ id: "wip", tone: "warn", title: "Over the WIP limit", detail: `${over.join(" and ")} hold more cards than the limit. Finish work before starting more.`, actions: [openVisual("kanban", "Open the Kanban board")] });
  }
  const andon = own(project, "andon");
  if (andon) {
    const stopped = rowsOf(andon, "stations").filter((r) => s(r.status) === "Stopped").map((r) => `${s(r.station)}${s(r.issue) ? ` (${s(r.issue)})` : ""}`);
    if (stopped.length) out.push({ id: "andon", tone: "bad", title: "Stations stopped", detail: stopped.join("; "), actions: [openVisual("andon", "Open the Andon board")] });
  }
  const fiveS = own(project, "fives");
  if (fiveS) {
    const m = getVisual("fives")?.metrics?.(fiveS, { rules: project.rules }).find((x) => x.label === "Weakest pillar");
    if (m && m.tone !== "good") out.push({ id: "5s", tone: "warn", title: "5S: weakest pillar", detail: `${m.value}. Focus the next audit actions here.`, actions: [openVisual("fives", "Open the 5S audit")] });
  }
  const plan = project.forms.controlplan as ControlPlanRow[] | undefined;
  const noOwner = (plan ?? []).filter((r) => r.what.trim() && !r.owner.trim()).map((r) => r.what);
  if (noOwner.length) out.push({ id: "plan", tone: "warn", title: "Controls without an owner", detail: `${noOwner.join(", ")}. Every control needs a named owner before handover.`, actions: [openWorkbench("C", "Control plan", "Open the control plan")] });
  return out;
}

export function localFindings(project: Project, phase: PhaseKey): Finding[] {
  try {
    switch (phase) {
      case "D": return defineFindings(project);
      case "M": return measureFindings(project);
      case "A": return analyzeFindings(project);
      case "I": return improveFindings(project);
      case "C": return controlFindings(project);
    }
  } catch (e) {
    console.error(e);
    return [{ id: "error", tone: "warn", title: "Some checks could not run", detail: "Part of the project data could not be read. The rest of the app is unaffected." }];
  }
}
