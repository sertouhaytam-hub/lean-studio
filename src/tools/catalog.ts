/**
 * Where every tool sits in DMAIC, plus each phase's tollgate and deliverable.
 * Entries with a `tool` id are built; the others are on the roadmap and show
 * the inputs they will need.
 */
import type { PhaseKey } from "./types";

export interface CatalogEntry {
  name: string;
  desc: string;
  tool?: string;
  /** For planned tools: the inputs it will ask for. */
  planned?: string;
  /** Built as a visual tool instead (opens Visual tools). */
  visual?: string;
}

export interface CatalogGroup {
  name: string;
  entries: CatalogEntry[];
}

export interface PhaseInfo {
  key: PhaseKey;
  name: string;
  purpose: string;
  gates: string[];
  deliverable: string;
  defaultTool: string;
}

const e = (name: string, desc: string, tool?: string, planned?: string, visual?: string): CatalogEntry => ({ name, desc, tool, planned, visual });

export const PHASES: Record<PhaseKey, PhaseInfo> = {
  D: {
    key: "D", name: "Define", purpose: "Frame the problem and the metric", defaultTool: "Project charter",
    gates: ["Charter approved by the sponsor", "CTQ metric and formula agreed", "Spec limits or target recorded", "Data source confirmed"],
    deliverable: "Project charter, SIPOC and CTQ definition.",
  },
  M: {
    key: "M", name: "Measure", purpose: "Baseline, stability, shape", defaultTool: "P chart",
    gates: ["Measurement system accepted", "Baseline control chart saved", "Distribution checked", "Sigma level recorded"],
    deliverable: "Baseline report: control chart, distribution check, sigma level.",
  },
  A: {
    key: "A", name: "Analyze", purpose: "Test each suspected cause", defaultTool: "2 proportions",
    gates: ["Suspected causes listed", "Each cause tested", "Root cause agreed", "Effect size quantified"],
    deliverable: "Root-cause summary: each cause, its test and the verdict.",
  },
  I: {
    key: "I", name: "Improve", purpose: "Prove the change worked", defaultTool: "FMEA",
    gates: ["Solution chosen", "Pilot completed", "Before vs after test significant", "New sigma level recorded", "FMEA updated"],
    deliverable: "Improvement report: the change, pilot results, before/after test.",
  },
  C: {
    key: "C", name: "Control", purpose: "Hold the gain", defaultTool: "Control plan",
    gates: ["New limits in use", "Control plan has an owner", "Procedures updated", "Savings validated", "Project handed over"],
    deliverable: "Control plan and final project report.",
  },
};

export const CATALOG: Record<PhaseKey, CatalogGroup[]> = {
  D: [
    { name: "Project forms", entries: [
      e("Project charter", "Problem, business case, CTQ, goal, scope and team in one form.", "charter"),
      e("SIPOC", "Suppliers, inputs, process steps, outputs and customers.", "sipoc"),
      e("CTQ tree", "Turns customer needs into measurable requirements with spec limits.", undefined, "Customer need, driver, CTQ, LSL, USL", "ctq"),
      e("Stakeholders and RACI", "Who is responsible, accountable, consulted and informed.", undefined, "Name, role, responsibility", "stakeholder"),
      e("Project timeline", "Dates and milestones for each phase.", undefined, "Phase, start date, end date", "gantt"),
    ] },
    { name: "Baseline", entries: [
      e("Descriptive statistics", "Mean, spread, shape and a confidence interval for the mean.", "desc"),
      e("Run chart", "Plots the metric over time with a median line.", "runchart"),
      e("Pareto chart", "Ranks categories by count and marks the vital few.", "pareto"),
      e("Cost of poor quality", "Yearly cost of the problem and the savings at goal.", "copq"),
    ] },
  ],
  M: [
    { name: "Plan", entries: [
      e("Data collection plan", "How each metric is measured, by whom and how often.", undefined, "Metric, definition, who, how often"),
      e("Process map", "Step-level map with times and rework loops.", undefined, "Step, time, delay", "flowchart"),
    ] },
    { name: "Measurement system", entries: [
      e("Gage R&R (crossed)", "Splits variation into parts, repeatability and reproducibility.", undefined, "Part, operator, measurement, LSL, USL"),
      e("Gage R&R (nested)", "Gage study when each operator measures different parts.", undefined, "Part, operator, measurement"),
      e("Attribute agreement", "How consistently appraisers agree on pass/fail ratings.", undefined, "Appraiser, sample, rating, standard"),
    ] },
    { name: "Distribution", entries: [
      e("Graphical summary", "Histogram, normality test and confidence intervals on one screen.", "gsummary"),
      e("Histogram", "The shape of the data.", "histogram"),
      e("Boxplot", "Median, quartiles and outliers.", "boxplot"),
      e("Normal probability plot", "Visual check for normality.", "probplot"),
      e("Anderson-Darling test", "Tests whether data is normal; sensitive in the tails.", "adtest"),
      e("Shapiro-Wilk test", "Normality test suited to small samples.", undefined, "Variable"),
      e("Lilliefors test", "Kolmogorov-Smirnov normality test with estimated parameters.", undefined, "Variable"),
      e("Distribution fitting", "Fits 13 distributions and ranks them by goodness of fit.", undefined, "Variable"),
      e("Box-Cox transformation", "Finds a power transform that makes data closer to normal.", undefined, "Variable"),
      e("Johnson transformation", "Transforms non-normal data using the Johnson system.", undefined, "Variable"),
    ] },
    { name: "Stability", entries: [
      e("Runs test", "Checks the time order for trends, cycles or mixing.", "runstest"),
      e("I-MR chart", "Individual values and moving ranges.", "imr"),
      e("X-bar R chart", "Subgroup means and ranges, for subgroups up to 10.", "xbarr"),
      e("X-bar S chart", "Subgroup means and standard deviations, for larger subgroups.", "xbars"),
      e("P chart", "Proportion defective when the sample size varies.", "pchart"),
      e("NP chart", "Number defective with a constant sample size.", "npchart"),
      e("C chart", "Defects per constant unit.", "cchart"),
      e("U chart", "Defects per unit when the units vary.", "uchart"),
      e("Laney P′ chart", "P chart corrected for overdispersion in large samples.", "laneyp"),
      e("Laney U′ chart", "U chart corrected for overdispersion.", "laneyu"),
    ] },
    { name: "Capability", entries: [
      e("Capability (normal)", "Cp, Cpk, Pp, Ppk and expected defects per million.", "capnormal"),
      e("Capability (non-normal)", "Capability using a fitted distribution or transformation.", undefined, "Variable, distribution, LSL, USL"),
      e("Binomial capability", "Percent defective, DPMO and process Z for pass/fail data.", "capbinomial"),
      e("Poisson capability", "Defects per unit for count data.", "cappoisson"),
      e("DPMO and sigma level", "Converts defects into DPMO, yield and a sigma level.", "sigma"),
      e("FPY and RTY", "First-pass yield per step and rolled throughput yield.", undefined, "Step, units in, units passed first time"),
    ] },
    { name: "Compare with target", entries: [
      e("1-sample t", "Is the mean different from the target?", "t1"),
      e("1-sample z", "The same, when sigma is known.", "z1"),
      e("1 proportion", "Is the defect rate different from the target?", "prop1"),
      e("1 variance (chi-square)", "Is the spread different from the target?", "var1"),
      e("1-sample Wilcoxon", "Median versus target without assuming normality.", "wilcoxon1"),
      e("Confidence intervals", "Intervals for the mean and standard deviation.", "ci"),
      e("Power and sample size", "How much data you need to detect a change.", "power"),
    ] },
  ],
  A: [
    { name: "Root cause", entries: [
      e("Fishbone diagram", "Suspected causes under six headings, each linked to the test that checked it.", "fishbone"),
      e("5 Whys", "Drills one symptom down to a root cause.", "fivewhys"),
      e("Cause log", "Every suspected cause, the test run and the verdict.", undefined, "Cause, test, verdict"),
    ] },
    { name: "Graphs", entries: [
      e("Stratified Pareto", "Pareto charts side by side for each group.", undefined, "Defect type, split by"),
      e("Multi-vari chart", "Shows which factor carries the most variation.", undefined, "Response, factors", "multivari"),
      e("Scatter plot", "The relationship between two variables.", "scatter"),
      e("Matrix plot", "Scatter plots for every pair of variables.", undefined, "Variables"),
      e("Main effects plot", "Average response at each factor level.", "maineffects"),
      e("Interaction plot", "Whether one factor's effect depends on another.", "interaction"),
    ] },
    { name: "Relationships", entries: [
      e("Correlation", "Pearson or Spearman correlations with p-values.", "correlation"),
      e("Covariance", "Covariances between variables.", "covariance"),
      e("Multiple regression", "Models Y from several Xs, with residual check.", "regression"),
      e("Stepwise regression", "Adds or removes predictors to find a compact model.", undefined, "Response, candidate predictors"),
      e("Best subsets", "Compares every subset of predictors.", undefined, "Response, candidate predictors"),
      e("Binary logistic regression", "Models a pass/fail outcome.", undefined, "Pass/fail response, predictors"),
    ] },
    { name: "Two groups", entries: [
      e("2-sample t", "Do two means differ? Assumes equal variances.", "t2"),
      e("Welch's t", "Do two means differ, without assuming equal variances.", "welch"),
      e("2-sample z", "Two means with large samples.", "z2"),
      e("2 proportions", "Do two defect rates differ?", "prop2"),
      e("2 variances (F-test)", "Does the spread differ between two groups?", "ftest"),
      e("Mann-Whitney", "Two independent samples without assuming normality.", "mannwhitney"),
    ] },
    { name: "Three or more groups", entries: [
      e("One-way ANOVA", "Do three or more means differ?", "anova1"),
      e("Welch's ANOVA", "One-way ANOVA without equal variances.", "welchanova"),
      e("Randomized block ANOVA", "Treatments compared within blocks.", "rbanova"),
      e("Two-way ANOVA", "Two factors and their interaction.", "anova2"),
      e("Tukey comparisons", "Which pairs of groups differ.", undefined, "ANOVA model"),
      e("Games-Howell comparisons", "Pairwise comparisons without equal variances.", undefined, "ANOVA model"),
      e("Levene test", "Equal variances across groups, robust to non-normality.", "levene"),
      e("Bartlett test", "Equal variances across groups, for normal data.", "bartlett"),
      e("Kruskal-Wallis", "Compares the medians of three or more groups.", "kruskal"),
      e("Friedman", "Nonparametric randomized block test.", "friedman"),
      e("Mood's median", "Medians of groups, robust to outliers.", "mood"),
    ] },
    { name: "Categories", entries: [
      e("Chi-square goodness of fit", "Do counts match the expected mix?", "chigof"),
      e("Chi-square independence", "Are two categorical variables related?", "chiind"),
      e("Fisher's exact test", "Exact test for small 2×2 tables.", "fisher"),
    ] },
  ],
  I: [
    { name: "Choose a solution", entries: [
      e("Solution matrix", "Scores candidate solutions against weighted criteria.", "solution"),
      e("FMEA", "Failure modes ranked by severity, occurrence and detection.", "fmea"),
      e("Pilot plan", "Where and when the change is trialled.", undefined, "Where, start date, end date"),
      e("Mistake-proofing log", "Records error-proofing added to the process.", undefined, "Device, location"),
    ] },
    { name: "Before vs after", entries: [
      e("Split at change date", "Tags rows as Before or After for the tests below.", "split"),
      e("Paired t", "Before vs after on the same units.", "pairedt"),
      e("2-sample t (before/after)", "Before vs after on different units.", "t2ba"),
      e("2 proportions (before/after)", "Did the defect rate drop?", "prop2ba"),
      e("2 variances (before/after)", "Did the spread shrink?", "f2ba"),
      e("Wilcoxon (before/after)", "Paired before/after without assuming normality.", "wilcoxonba"),
      e("Before/after capability", "Side-by-side capability and the reduction in defects per million.", "capba"),
    ] },
    { name: "Experiments", entries: [
      e("Full factorial design", "Plans and analyzes experiments on every factor combination.", "doe"),
      e("Fractional factorial design", "Screens many factors in fewer runs.", undefined, "Factors, resolution"),
      e("Response surface design", "Finds the best settings, including curvature.", undefined, "Factors, ranges"),
      e("Response optimizer", "Finds the input settings that hit your target.", undefined, "Model, goal"),
    ] },
    { name: "Predict", entries: [
      e("Regression what-if", "Predicts Y for the settings you enter.", undefined, "Model, X values"),
      e("Monte Carlo simulation", "Simulates output variation from input variation.", undefined, "Formula, input distributions"),
      e("Forecast model comparison", "Compares forecasting methods by error.", "fccompare"),
    ] },
  ],
  C: [
    { name: "Control charts", entries: [
      e("P chart (new limits)", "P chart with limits recalculated after the change. Set Stage.", "pchart"),
      e("I-MR chart", "Individual values and moving ranges.", "imr"),
      e("X-bar R chart", "Subgroup means and ranges.", "xbarr"),
      e("X-bar S chart", "Subgroup means and standard deviations.", "xbars"),
      e("NP chart", "Number defective, constant sample size.", "npchart"),
      e("C chart", "Defects per constant unit.", "cchart"),
      e("U chart", "Defects per unit.", "uchart"),
      e("Laney P′ chart", "P chart corrected for overdispersion.", "laneyp"),
      e("EWMA chart", "Detects small sustained shifts.", "ewma"),
      e("CUSUM chart", "Detects small shifts quickly.", "cusum"),
      e("Staged control chart", "Separate limits for each stage on one I-MR chart. Set Stage.", "imr"),
      e("Control chart rules", "Choose which rules flag a point on every chart.", "rules"),
      e("Capability monitoring", "Rolling Cpk to check the gain is holding.", undefined, "Variable, LSL, USL, window"),
    ] },
    { name: "Forecasting", entries: [
      e("Single moving average", "Average of the last few periods.", "sma"),
      e("Double moving average", "Moving average that follows a trend.", "dma"),
      e("Single exponential smoothing", "Weighted average that favours recent periods.", "ses"),
      e("Double exponential smoothing", "Exponential smoothing with a trend.", "des"),
      e("Holt-Winters additive", "Trend plus constant seasonality.", "hwadd"),
      e("Holt-Winters multiplicative", "Trend plus growing seasonality.", "hwmult"),
      e("ARIMA", "Autoregressive integrated moving average model.", undefined, "Series, p, d, q"),
      e("Auto ARIMA", "Chooses the best ARIMA order automatically.", undefined, "Series"),
      e("Forecast error chart", "I-MR chart of forecast errors.", "fcerror"),
    ] },
    { name: "Plan and close", entries: [
      e("Control plan", "What is checked, how often, by whom, and what to do on a signal.", "controlplan"),
      e("Reaction plan", "Steps to take when a rule fires.", undefined, "Signal, action, owner"),
      e("Standard work record", "Updated procedures for the new process.", undefined, "Procedure, link"),
      e("Benefits tracking", "Actual vs expected savings.", undefined, "Month, savings"),
      e("Final project report", "Assembles evidence from all five phases into one report.", "report"),
    ] },
  ],
};

export function findEntry(phase: PhaseKey, name: string): { entry: CatalogEntry; group: string } | undefined {
  for (const g of CATALOG[phase]) {
    const entry = g.entries.find((x) => x.name === name);
    if (entry) return { entry, group: g.name };
  }
  return undefined;
}

export function searchCatalog(query: string): { phase: PhaseKey; entry: CatalogEntry }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: { phase: PhaseKey; entry: CatalogEntry }[] = [];
  (Object.keys(CATALOG) as PhaseKey[]).forEach((phase) =>
    CATALOG[phase].forEach((g) =>
      g.entries.forEach((entry) => {
        if (entry.name.toLowerCase().includes(q) || entry.desc.toLowerCase().includes(q)) out.push({ phase, entry });
      }),
    ),
  );
  return out;
}
