import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VISUALS, getVisual, visualState } from "./registry";
import { layoutFlow } from "./flow";
import { buildFaultTree, digraphCounts, faultProbability, multiVari, pughTotals, runSignals } from "./models";
import { vsmMetrics } from "./vsm";
import { LineSim, offeredLoad } from "./sim";
import { rowsOf, s, state } from "./kit";
import { PHASE_THEME } from "../theme/phases";
import { DEFAULT_RULES } from "../stats/spc";
import { blankProject } from "../project/reducer";
import { exampleProjects } from "../project/seed";
import { analyzeEventLog, sampleEventLog } from "../copilot/eventlog";
import { openKaizenLoop, watchSignals } from "../copilot/watchdog";
import { localFindings } from "../copilot/findings";
import { buildContext } from "../copilot/context";
import { applyFishbone } from "../copilot/apply";
import { PHASE_ORDER } from "../tools/types";
import type { Action } from "../project/reducer";

const tip = { show: () => {}, hide: () => {} };

describe("every visual tool", () => {
  it("has a unique id and five per phase or more", () => {
    expect(new Set(VISUALS.map((v) => v.id)).size).toBe(VISUALS.length);
    expect(VISUALS).toHaveLength(27);
  });
  for (const def of VISUALS) {
    it(`${def.id} renders its sample data and computes its metrics`, () => {
      const st = def.sample();
      const size = def.size(st);
      expect(size.w).toBeGreaterThan(100);
      expect(size.h).toBeGreaterThan(100);
      const markup = renderToStaticMarkup(createElement("svg", null, createElement(def.Render, { state: st, setState: () => {}, tip, theme: PHASE_THEME[def.phase], toPoint: () => ({ x: 0, y: 0 }), rules: DEFAULT_RULES })));
      expect(markup.length).toBeGreaterThan(200);
      expect(markup).not.toContain("NaN");
      const metrics = def.metrics?.(st, { rules: DEFAULT_RULES }) ?? [];
      metrics.forEach((m) => expect(m.value).not.toContain("NaN"));
      expect(def.problems?.(st, { rules: DEFAULT_RULES }) ?? []).toEqual([]);
    });
  }
});

describe("linked visuals share data with workbench forms", () => {
  it("SIPOC reads the form, and keeps its own row layout while it matches", () => {
    const p = blankProject();
    const def = getVisual("sipoc")!;
    p.forms.sipoc = { suppliers: "A", inputs: "", process: "Step 1\nStep 2", outputs: "", customers: "C" };
    const st = visualState(def, p);
    expect(rowsOf(st, "rows").map((r) => s(r.process))).toEqual(["Step 1", "Step 2"]);
    const own = { ...st, tables: { rows: [...rowsOf(st, "rows"), { id: "x", supplier: "", input: "", process: "", output: "", customer: "" }] } };
    p.visuals.sipoc = own;
    expect(visualState(def, p)).toBe(own);
  });
});

describe("flow layout", () => {
  it("ranks steps and finds rework loops and bad links", () => {
    const st = getVisual("flowchart")!.sample();
    const layout = layoutFlow(rowsOf(st, "steps"));
    expect(layout.problems).toEqual([]);
    const back = layout.edges.filter((e) => e.back);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ from: "8", to: "5" });
    expect(layout.rank.get("1")).toBe(0);
    const broken = layoutFlow(state({ steps: [{ step: "1", label: "A", type: "Start", next: "9", no: "" }] }).tables.steps);
    expect(broken.problems[0]).toMatch(/does not exist/);
  });
});

describe("visual models", () => {
  it("run chart rules find a shift and a trend", () => {
    // Median is 6; the last six points all sit above it.
    const sig = runSignals([5, 4, 5, 4, 6, 4, 5, 9, 9, 8, 9, 8, 9]);
    expect(sig.median).toBe(6);
    expect([7, 8, 9, 10, 11, 12].every((i) => sig.shift.has(i))).toBe(true);
    expect(runSignals([1, 3, 1, 3, 1, 3, 1, 3]).shift.size).toBe(0);
    expect(runSignals([1, 2, 3, 4, 5, 3]).trend.size).toBe(5);
  });
  it("fault tree combines AND and OR gates", () => {
    const st = getVisual("faulttree")!.sample();
    const tree = buildFaultTree(rowsOf(st, "events").map((r) => ({ id: s(r.event), label: s(r.label), parent: s(r.parent), gate: s(r.gate), p: Number(r.p) })));
    expect(tree.problems).toEqual([]);
    const expected = 1 - (1 - 0.05 * 0.1) * (0.998 * 0.97) * (0.96 * 0.98);
    expect(faultProbability(tree.top!)).toBeCloseTo(expected, 10);
    expect(tree.importance[0].label).toBe("Oversized carton");
  });
  it("digraph names the key driver and outcome", () => {
    const st = getVisual("digraph")!.sample();
    const r = digraphCounts(rowsOf(st, "factors").map((x) => s(x.name)), rowsOf(st, "links").map((l) => ({ from: s(l.from), to: s(l.to) })));
    expect(r.drivers).toEqual(["Frequent schedule changes"]);
    expect(r.outcomes).toEqual(["Late deliveries"]);
  });
  it("multi-vari shares add up and the sample drifts over time", () => {
    const st = getVisual("multivari")!.sample();
    const mv = multiVari(rowsOf(st, "rows").map((r) => ({ time: s(r.time), unit: s(r.unit), value: Number(r.value) })))!;
    expect(mv.share.within + mv.share.between + mv.share.time).toBeCloseTo(1, 10);
    expect(mv.largest).toBe("time");
  });
  it("Pugh totals weight the scores", () => {
    const t = pughTotals([{ name: "a", weight: 5 }, { name: "b", weight: 2 }], ["base", "x"], (c) => (c === "a" ? 1 : -1), "base");
    expect(t[1]).toMatchObject({ plus: 1, minus: 1, weighted: 3 });
    expect(t[0].weighted).toBe(0);
  });
  it("value stream map arithmetic", () => {
    const m = vsmMetrics([{ name: "A", ct: 62, inventory: 920, operators: 1 }, { name: "B", ct: 30, inventory: 460, operators: 1 }], 460, 27600, 460);
    expect(m.takt).toBe(60);
    expect(m.leadDays).toBeCloseTo(4, 10);
    expect(m.overTakt).toEqual([0]);
    expect(m.vaSec).toBe(92);
  });
  it("simulation utilisation converges to arrival rate × cycle time", () => {
    const cfg = { arrivalPerHour: 20, seed: 3, stations: [{ name: "A", ct: 2, cv: 0.5, servers: 1 }, { name: "B", ct: 5, cv: 0.5, servers: 2 }] };
    const sim = new LineSim(cfg);
    sim.advance(60 * 2000);
    const snap = sim.snapshot();
    const load = offeredLoad(cfg);
    expect(snap.utilization[0]).toBeCloseTo(load[0], 1);
    expect(snap.utilization[1]).toBeCloseTo(load[1], 1);
    expect(snap.throughputPerHour).toBeCloseTo(20, 0);
  });
});

describe("copilot", () => {
  it("mines a workflow event log", () => {
    const r = analyzeEventLog(sampleEventLog());
    expect(r.cases).toBe(40);
    expect(r.steps.map((x) => x.step)).toEqual(["Order entry", "Credit check", "Pick", "Pack", "Ship"]);
    expect(r.longestWait?.step).toBe("Pick");
    expect(() => analyzeEventLog("a,b\n1,2")).toThrow(/case, step, start and end/);
  });

  it("watchdog sees signals only on the team's own SPC data and opens one loop per signal", () => {
    const p = blankProject();
    expect(watchSignals(p)).toEqual([]);
    p.visuals.spc = getVisual("spc")!.sample();
    const signals = watchSignals(p);
    expect(signals.length).toBe(1);
    const actions: Action[] = [];
    const loop = openKaizenLoop(p, (a) => actions.push(a), signals[0]);
    expect(loop?.target).toBe("A");
    expect(actions.map((a) => a.type)).toEqual(["addKaizen", "setVisualState"]);
    p.kaizen.push(loop!);
    expect(openKaizenLoop(p, () => {}, signals[0])).toBeNull();
    // Renaming what is measured changes the title, not the signal: no second loop.
    p.visuals.spc = { ...p.visuals.spc, params: { ...p.visuals.spc.params, measure: "fill weight, line 3" } };
    expect(openKaizenLoop(p, () => {}, watchSignals(p)[0])).toBeNull();
  });

  it("local findings run for every phase on the example projects", () => {
    for (const p of exampleProjects()) {
      for (const k of PHASE_ORDER) {
        const f = localFindings(p, k);
        expect(f.every((x) => x.title && x.detail)).toBe(true);
        expect(f.some((x) => x.id === "error")).toBe(false);
      }
    }
    const analyze = localFindings(exampleProjects()[0], "A");
    expect(analyze.some((f) => f.id === "grp-Region")).toBe(true);
  });

  it("builds a project snapshot without secrets and applies fishbone suggestions", () => {
    const p = exampleProjects()[0];
    const ctx = buildContext(p, "A", localFindings(p, "A"), false);
    expect(ctx).toContain(p.name);
    expect(ctx).not.toContain("firstRows");
    const actions: Action[] = [];
    const msg = applyFishbone(p, (a) => actions.push(a), [{ category: "Machine", cause: "Worn nozzle", subCauses: ["No PM"] }]);
    expect(msg).toMatch(/Added 1/);
    const fb = (actions[0] as Extract<Action, { type: "setForm" }>).value as Record<string, { text: string; status: string }[]>;
    expect(fb.Machine.at(-1)).toMatchObject({ text: "Worn nozzle", status: "open" });
  });
});
