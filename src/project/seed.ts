/**
 * The two example projects shown on first launch. Their saved evidence is
 * produced by running the real tools on the sample data, so every number
 * shown comes from the engine.
 */
import { sampleDataset } from "../data/sample";
import { numericCells, textCells } from "../data/dataset";
import { describe } from "../stats/descriptive";
import { getForm } from "../forms/registry";
import { getTool } from "../tools/registry";
import { defaultValues } from "../tools/inputs";
import type { PhaseKey, RawValues, Report } from "../tools/types";
import { fixed, int, pct } from "../lib/format";
import { blankProject, newId } from "./reducer";
import { columnVersions } from "./staleness";
import type { Evidence, Project } from "./types";

function runTool(project: Project, toolId: string, overrides: RawValues = {}): Report | null {
  const tool = getTool(toolId);
  if (tool?.kind !== "analysis") return null;
  const raw = { ...defaultValues(tool.inputs, project.dataset), ...overrides };
  try {
    return tool.run({ dataset: project.dataset, rules: project.rules }, raw);
  } catch {
    return null;
  }
}

function evidence(project: Project, phase: PhaseKey, tool: string, toolId: string, report: Report | null): Evidence[] {
  if (!report) return [];
  return [{ id: newId(), phase, tool, toolId, note: report.headline, savedAt: new Date().toISOString(), report, versions: columnVersions(project.dataset, report.columnsUsed) }];
}

function formEvidence(project: Project, phase: PhaseKey, tool: string, formId: string): Evidence[] {
  const form = getForm(formId);
  if (!form) return [];
  try {
    return evidence(project, phase, tool, formId, form.summarize(project.forms[formId], project));
  } catch {
    return [];
  }
}

function channelTotals(project: Project) {
  const ds = project.dataset!;
  const d = numericCells(ds, "Defects");
  const n = numericCells(ds, "Sample_Size");
  const ch = textCells(ds, "Channel");
  const sum = (label: string, xs: (number | null)[]) => xs.reduce<number>((s, v, i) => (ch[i] === label ? s + (v ?? 0) : s), 0);
  return { retail: [sum("Retail", d), sum("Retail", n)], online: [sum("Online", d), sum("Online", n)] };
}

function defectProject(): Project {
  const p: Project = { ...blankProject("Cut the inspection defect rate"), dataset: sampleDataset(), dirty: false };
  const ds = p.dataset!;
  const defects = numericCells(ds, "Defects").reduce<number>((s, v) => s + (v ?? 0), 0);
  const units = numericCells(ds, "Sample_Size").reduce<number>((s, v) => s + (v ?? 0), 0);
  const { retail, online } = channelTotals(p);

  p.inputs = {
    prop2: { name1: "Retail", e1: String(retail[0]), n1: String(retail[1]), name2: "Online", e2: String(online[0]), n2: String(online[1]), alternative: "two-sided", confidence: "95" },
    kruskal: { data: { layout: "stacked", response: "Defect_Rate", group: "Region" } },
  };
  const prop2 = runTool(p, "prop2", p.inputs.prop2);
  const anova2 = runTool(p, "anova2");
  const statValue = (r: Report | null, label: string) => r?.stats?.find((s) => s.label === label)?.value ?? "—";
  const effectP = (r: Report | null, source: string) => r?.tables?.find((t) => t.caption === "Effects")?.rows.find((row) => row[0] === source)?.[1] ?? "—";

  p.forms = {
    charter: {
      ctq: "Proportion defective = Defects ÷ Sample_Size",
      problem: `About ${pct(defects / units, 1)} of inspected units fail inspection: ${int(defects)} of ${int(units)} over ${ds.columns[0].values.length} months, with no improvement over that time.`,
      businessCase: "", goal: "", inScope: "Online and Retail; North, South and East regions", outOfScope: "", sponsor: "", lead: "",
    },
    sipoc: {
      suppliers: "Production line", inputs: "Finished units\nInspection checklist",
      process: "Receive batch\nDraw sample\nInspect units\nRecord defects\nRelease or hold batch",
      outputs: "Inspection record\nReleased batch", customers: "Online orders\nRetail stores",
    },
    fishbone: {
      problem: `${pct(defects / units, 1)} of inspected units fail inspection`,
      Method: [{ id: newId(), text: "Retail follows a different checklist", evidence: `2 proportions: p = ${statValue(prop2, "p-value")}`, status: "ruled-out" }],
      Measurement: [{ id: newId(), text: "Inspectors judge borderline units differently", evidence: "Not tested yet: needs an attribute agreement study", status: "open" }],
      Environment: [{ id: newId(), text: "Some regions have more defects", evidence: `Two-way ANOVA: p = ${effectP(anova2, "Region")}`, status: "ruled-out" }],
      Material: [{ id: newId(), text: "Supplier lot quality varies", evidence: "Needs data: add a Lot column", status: "open" }],
      People: [], Machine: [],
    },
    fmea: ["Inspector misses a defect", "Checklist step skipped", "Defect recorded on the wrong batch"].map((mode) => ({ id: newId(), mode, s: null, o: null, d: null, action: "" })),
    controlplan: [
      { id: newId(), what: "Proportion defective", how: "Defects ÷ Sample_Size per batch", frequency: "Every batch, reviewed monthly", chart: "P chart, new limits", owner: "", reaction: "" },
      { id: newId(), what: "", how: "", frequency: "", chart: "", owner: "", reaction: "" },
    ],
    split: { column: "Month", firstAfter: String(ds.columns[0].values.length + 1), stageName: "Stage" },
  };

  p.evidence = [
    ...formEvidence(p, "D", "Project charter", "charter"),
    ...formEvidence(p, "D", "SIPOC", "sipoc"),
    ...evidence(p, "D", "Descriptive statistics", "desc", runTool(p, "desc")),
    ...evidence(p, "M", "P chart", "pchart", runTool(p, "pchart")),
    ...evidence(p, "M", "Graphical summary", "gsummary", runTool(p, "gsummary")),
    ...evidence(p, "M", "DPMO and sigma level", "sigma", runTool(p, "sigma")),
    ...evidence(p, "A", "Two-way ANOVA", "anova2", anova2),
    ...evidence(p, "A", "Kruskal-Wallis", "kruskal", runTool(p, "kruskal", p.inputs.kruskal)),
  ];
  p.gates = { "D:0": true, "D:1": true, "D:2": true, "D:3": true, "M:0": true, "M:1": true, "M:2": true, "M:3": true, "A:0": true, "A:1": true };
  return p;
}

function storeProject(): Project {
  const p: Project = { ...blankProject("Bring Store C in line"), dataset: sampleDataset(), dirty: false };
  const ds = p.dataset!;
  const c = describe(numericCells(ds, "Store_C").filter((v): v is number => v !== null));
  const a = describe(numericCells(ds, "Store_A").filter((v): v is number => v !== null));
  p.selected = { ...p.selected, M: "I-MR chart", A: "2 variances (F-test)", D: "Project charter" };
  p.inputs = { ftest: { data: { layout: "columns", columns: ["Store_C", "Store_A"] }, alternative: "two-sided", confidence: "95" } };
  p.forms = {
    charter: {
      ctq: "Spread (standard deviation) of Store C results",
      problem: `Store C averages ${fixed(c.mean, 1)} with a standard deviation of ${fixed(c.sd, 1)}, against ${fixed(a.sd, 1)} at Store A.`,
      businessCase: "", goal: "Match Store A's spread", inScope: "Store C, all months", outOfScope: "Stores A and B", sponsor: "", lead: "",
    },
  };
  return p;
}

export function exampleProjects(): Project[] {
  return [defectProject(), storeProject()];
}
