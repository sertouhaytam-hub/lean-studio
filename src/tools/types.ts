/**
 * The contract between the statistics engine and the interface.
 *
 * An analysis tool declares its inputs as data and returns a Report: plain,
 * serializable JSON (formatted key numbers, chart data, tables, a reading).
 * One renderer draws every report, and the same object is what gets saved
 * as phase evidence and exported.
 */
import type { Dataset } from "../data/dataset";
import type { BoxStats, HistogramBin } from "../stats/descriptive";
import type { ControlSeries } from "../stats/spc";

export type PhaseKey = "D" | "M" | "A" | "I" | "C";
export const PHASE_ORDER: PhaseKey[] = ["D", "M", "A", "I", "C"];

// ---------- Inputs ----------

export type ColumnAccepts = "numeric" | "text" | "any";

interface InputBase {
  key: string;
  label: string;
  help?: string;
  /** Only show this input when another choice input has one of these values. */
  showWhen?: { key: string; values: string[] };
}

export interface ColumnInput extends InputBase {
  type: "column";
  accepts: ColumnAccepts;
  optional?: boolean;
  /** Column names to preselect when the worksheet has them. */
  prefer?: string[];
}

export interface ColumnsInput extends InputBase {
  type: "columns";
  accepts: ColumnAccepts;
  min: number;
  max?: number;
  prefer?: string[];
}

export interface GroupsInput extends InputBase {
  type: "groups";
  minGroups: number;
  maxGroups?: number;
  prefer?: GroupsValue;
}

export interface NumberInput extends InputBase {
  type: "number";
  optional?: boolean;
  default?: number;
  /** Computes a starting value from the worksheet, e.g. the total of a Defects column. */
  defaultFrom?: (ds: Dataset) => number | undefined;
  min?: number;
  max?: number;
  integer?: boolean;
  placeholder?: string;
}

export interface ChoiceInput extends InputBase {
  type: "choice";
  options: { value: string; label: string }[];
  default: string;
}

export interface TextInput extends InputBase {
  type: "text";
  default?: string;
}

export type InputSpec = ColumnInput | ColumnsInput | GroupsInput | NumberInput | ChoiceInput | TextInput;

/** Groups for comparison tools: one column per group, or a response column plus a group column. */
export type GroupsValue =
  | { layout: "columns"; columns: string[] }
  | { layout: "stacked"; response: string; group: string };

/** Raw values as the form holds them. Numbers stay strings so half-typed input like "-0." survives. */
export type RawValue = string | string[] | GroupsValue;
export type RawValues = Record<string, RawValue | undefined>;

// ---------- Reports ----------

export interface Stat {
  label: string;
  value: string;
  tone?: "warn" | "good" | "bad";
}

export interface TableSpec {
  caption?: string;
  columns: string[];
  rows: string[][];
  /** Index of a row to emphasise, e.g. the best forecasting method. */
  highlightRow?: number;
}

export interface SpecLines {
  lsl?: number;
  usl?: number;
  target?: number;
}

export type ChartSpec =
  | { kind: "control"; title: string; series: ControlSeries; percent?: boolean; stageStarts?: { index: number; name: string }[] }
  | { kind: "histogram"; title: string; bins: HistogramBin[]; normal?: { mean: number; sd: number; n: number }; specs?: SpecLines; percent?: boolean }
  | { kind: "pareto"; title: string; items: { label: string; count: number }[] }
  | {
      kind: "line";
      title: string;
      xLabels: string[];
      series: { name: string; values: (number | null)[]; style?: "solid" | "dashed" | "points" }[];
      refLines?: { value: number; label: string }[];
      percent?: boolean;
      xTitle?: string;
    }
  | { kind: "scatter"; title: string; xLabel: string; yLabel: string; points: { x: number; y: number }[]; line?: { slope: number; intercept: number }; refY?: number }
  | { kind: "box"; title: string; groups: (BoxStats & { name: string })[]; percent?: boolean }
  | { kind: "bars"; title: string; bars: { label: string; value: number; highlight?: boolean }[]; refLine?: { value: number; label: string } };

export interface Report {
  /** Shown under the tool name, e.g. "Variable: Defect_Rate". */
  subtitle?: string;
  /** One line kept with saved evidence, e.g. "Stable at 6.39%, nothing flagged". */
  headline: string;
  stats?: Stat[];
  charts?: ChartSpec[];
  /** Plain-language reading of the result. */
  reading?: string;
  tables?: TableSpec[];
  /** Assumptions, caveats and data notes. */
  notes?: string[];
  /** Snapshots of visual tools, as standalone SVG markup (shown through <img>, so scripts never run). */
  figures?: { title: string; svg: string }[];
  /** Worksheet columns the result depends on (used to flag stale evidence). */
  columnsUsed: string[];
}

// ---------- Tools ----------

export interface RunContext {
  dataset: Dataset | null;
  rules: boolean[];
}

export interface AnalysisTool {
  kind: "analysis";
  id: string;
  inputs: InputSpec[];
  /** Tools like DPMO work from typed numbers and do not need a worksheet. */
  needsData?: boolean;
  run(ctx: RunContext, raw: RawValues): Report;
}

/** Interactive forms (charter, FMEA, …). Their UI lives in src/forms. */
export interface FormTool {
  kind: "form";
  id: string;
}

export type Tool = AnalysisTool | FormTool;
