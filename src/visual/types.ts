/**
 * Contract for the interactive visual tools.
 *
 * Each tool keeps its data as plain tables plus a few parameters, so every tool
 * gets the same editable tables, CSV import and export, saving and copilot
 * access for free. A tool supplies sample data, a renderer that draws SVG in
 * its own coordinate space, and optional metrics shown under the visual.
 */
import type { Dispatch, FC, ReactNode } from "react";
import type { TipApi } from "../components/charts/scale";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import type { PhaseTheme } from "../theme/phases";
import type { PhaseKey } from "../tools/types";

export type VCell = string | number | boolean | null;
export type Row = { id: string } & Record<string, VCell>;

export interface VisualState {
  tables: Record<string, Row[]>;
  params: Record<string, VCell>;
}

export type FieldType = "text" | "number" | "select" | "date" | "check";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: string[] | ((s: VisualState) => string[]);
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** Show this column only when the predicate holds (e.g. SPC chart type). */
  showWhen?: (s: VisualState) => boolean;
  /** Wider input for long text. */
  wide?: boolean;
}

export interface TableDef {
  key: string;
  label: string;
  fields: FieldDef[];
  addLabel: string;
  blank: (s: VisualState) => Record<string, VCell>;
  help?: string;
  /** Edited through the visual itself rather than the table (e.g. Pugh scores). */
  hidden?: boolean;
}

export interface ParamDef {
  key: string;
  label: string;
  type: "number" | "text" | "select" | "check" | "date";
  options?: string[] | ((s: VisualState) => string[]);
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  help?: string;
}

export interface Metric {
  label: string;
  value: string;
  tone?: "good" | "warn" | "bad";
}

export interface RenderProps {
  state: VisualState;
  setState: (next: VisualState) => void;
  tip: TipApi;
  theme: PhaseTheme;
  /** Converts a pointer position to this tool's SVG coordinates (for dragging). */
  toPoint: (clientX: number, clientY: number) => { x: number; y: number };
  /** The project's control chart rules. */
  rules: boolean[];
}

/** Project settings some visuals need for their calculations. */
export interface VisualCtx {
  rules: boolean[];
}

export interface ExtraProps {
  state: VisualState;
  setState: (next: VisualState) => void;
  project: Project;
  dispatch: Dispatch<Action>;
  theme: PhaseTheme;
}

export interface VisualDef {
  id: string;
  phase: PhaseKey;
  name: string;
  /** One sentence for the tool card. */
  short: string;
  /** How to use the visual, shown under it. */
  hint?: string;
  Icon: FC<{ color: string }>;
  tables: TableDef[];
  params: ParamDef[];
  sample: () => VisualState;
  /** Size of the drawing in SVG units; the canvas scales it to fit. */
  size: (s: VisualState) => { w: number; h: number };
  Render: FC<RenderProps>;
  metrics?: (s: VisualState, ctx: VisualCtx) => Metric[];
  /** Data problems to fix (dangling links, missing values), shown under the visual. */
  problems?: (s: VisualState, ctx: VisualCtx) => string[];
  /** Extra controls above the tables: worksheet import, play buttons, etc. */
  Extra?: FC<ExtraProps>;
  /**
   * Shares data with a workbench form (SIPOC, fishbone). The form stays the
   * source of truth; the visual's own row layout is kept while it still
   * matches the form, so rows don't reshuffle while you type.
   */
  link?: {
    formId: string;
    fromForm: (value: unknown) => VisualState;
    toForm: (s: VisualState) => unknown;
  };
}

export interface VisualHelp {
  title: string;
  body: ReactNode;
}
