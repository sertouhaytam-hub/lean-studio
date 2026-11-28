/** Helpers for declaring analysis tools and the inputs most of them share. */
import { Inputs } from "./inputs";
import type { AnalysisTool, ChoiceInput, ColumnInput, InputSpec, NumberInput, Report } from "./types";

export function analysis(id: string, inputs: InputSpec[], run: (inp: Inputs) => Report, options: { needsData?: boolean } = {}): AnalysisTool {
  return {
    kind: "analysis",
    id,
    inputs,
    needsData: options.needsData ?? true,
    run: (ctx, raw) => run(new Inputs(inputs, raw, ctx)),
  };
}

export const ALTERNATIVE: ChoiceInput = {
  key: "alternative",
  label: "Alternative hypothesis",
  type: "choice",
  default: "two-sided",
  options: [
    { value: "two-sided", label: "Not equal" },
    { value: "less", label: "Less than" },
    { value: "greater", label: "Greater than" },
  ],
};

export function alternative(labels: { two: string; less: string; greater: string }, def = "two-sided"): ChoiceInput {
  return {
    ...ALTERNATIVE,
    default: def,
    options: [
      { value: "two-sided", label: labels.two },
      { value: "less", label: labels.less },
      { value: "greater", label: labels.greater },
    ],
  };
}

export const CONFIDENCE: NumberInput = { key: "confidence", label: "Confidence level (%)", type: "number", default: 95, min: 50, max: 99.99 };

export const ALPHA_NOTE = 0.05;

export function numericColumn(key: string, label: string, prefer?: string[], help?: string): ColumnInput {
  return { key, label, type: "column", accepts: "numeric", prefer, help };
}

export function textColumn(key: string, label: string, prefer?: string[], optional = false): ColumnInput {
  return { key, label, type: "column", accepts: "text", prefer, optional };
}

export const STAGE: ColumnInput = {
  key: "stage",
  label: "Stage (optional)",
  type: "column",
  accepts: "any",
  optional: true,
  prefer: ["Stage"],
  help: "Limits are recalculated each time this column changes value, e.g. Before and After.",
};

export function verdict(p: number, alpha = ALPHA_NOTE): "significant" | "not significant" {
  return p < alpha ? "significant" : "not significant";
}
