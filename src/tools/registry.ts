import * as basics from "./analyses/basics";
import * as spc from "./analyses/spcTools";
import * as hypothesis from "./analyses/hypothesis";
import * as modeling from "./analyses/modeling";
import * as forecasting from "./analyses/forecasting";
import type { AnalysisTool, Tool } from "./types";

/** Interactive forms; their UI is in src/forms. */
export const FORM_IDS = ["charter", "sipoc", "fishbone", "fivewhys", "fmea", "solution", "doe", "rules", "controlplan", "split", "report"] as const;
export type FormId = (typeof FORM_IDS)[number];

function collect(...modules: Record<string, unknown>[]): Map<string, AnalysisTool> {
  const map = new Map<string, AnalysisTool>();
  for (const m of modules) {
    for (const value of Object.values(m)) {
      if (value && typeof value === "object" && (value as AnalysisTool).kind === "analysis") {
        const tool = value as AnalysisTool;
        if (map.has(tool.id)) throw new Error(`Duplicate tool id "${tool.id}"`);
        map.set(tool.id, tool);
      }
    }
  }
  return map;
}

const ANALYSES = collect(basics, spc, hypothesis, modeling, forecasting);

export function getTool(id: string): Tool | undefined {
  if ((FORM_IDS as readonly string[]).includes(id)) return { kind: "form", id };
  return ANALYSES.get(id);
}

export function allAnalysisTools(): AnalysisTool[] {
  return [...ANALYSES.values()];
}
