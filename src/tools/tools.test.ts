import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { allAnalysisTools, getTool } from "./registry";
import { defaultValues } from "./inputs";
import { sampleDataset } from "../data/sample";
import { DEFAULT_RULES } from "../stats/spc";
import { StatsError } from "../stats/errors";
import { importCsv } from "../data/csv";
import { parseCell } from "../data/dataset";
import type { PhaseKey } from "./types";

describe("catalog", () => {
  it("points only at tools that exist", () => {
    (Object.keys(CATALOG) as PhaseKey[]).forEach((phase) =>
      CATALOG[phase].forEach((g) =>
        g.entries.forEach((entry) => {
          if (entry.tool) expect(getTool(entry.tool), `${phase} ${entry.name}`).toBeDefined();
          else expect(entry.planned, `${entry.name} needs its planned inputs`).toBeTruthy();
        }),
      ),
    );
  });
});

describe("every analysis tool on the sample data", () => {
  const ds = sampleDataset();
  for (const tool of allAnalysisTools()) {
    it(`${tool.id} returns a report or explains what is missing`, () => {
      const raw = defaultValues(tool.inputs, ds);
      try {
        const report = tool.run({ dataset: ds, rules: DEFAULT_RULES }, raw);
        expect(report.headline.length).toBeGreaterThan(0);
        expect(JSON.parse(JSON.stringify(report))).toBeTruthy();
      } catch (e) {
        expect(e, `${tool.id} threw ${String(e)}`).toBeInstanceOf(StatsError);
      }
    });
  }

  it("a tool that needs data says so when there is none", () => {
    const tool = getTool("desc");
    if (tool?.kind !== "analysis") throw new Error("desc missing");
    expect(() => tool.run({ dataset: null, rules: DEFAULT_RULES }, { variable: "Defects" })).toThrow(/worksheet data/);
  });
});

describe("worksheet import", () => {
  it("parses quoted fields, semicolons, percents and thousands separators", () => {
    const { dataset, warnings } = importCsv("line.csv", 'Part;Value;Note\nA;"1,234";"has ""quotes"""\nB;6.4%;\n');
    expect(dataset.columns.map((c) => c.name)).toEqual(["Part", "Value", "Note"]);
    expect(dataset.columns[1].values).toEqual([1234, 0.064]);
    expect(dataset.columns[2].values[0]).toBe('has "quotes"');
    expect(warnings).toEqual([]);
  });
  it("renames duplicate headers and warns about ragged rows", () => {
    const { dataset, warnings } = importCsv("x.csv", "A,A\n1,2,3\n4\n");
    expect(dataset.columns.map((c) => c.name)).toEqual(["A", "A_2"]);
    expect(warnings).toHaveLength(2);
  });
  it("rejects empty files", () => {
    expect(() => importCsv("e.csv", "  ")).toThrow(/empty/);
  });
  it("treats blanks and NA as missing", () => {
    expect(parseCell("")).toBeNull();
    expect(parseCell("NA")).toBeNull();
    expect(parseCell("12abc")).toBe("12abc");
  });
});
