# Development guide

How Lean Studio is built, and how to extend it. For setup and the pull request process, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173, with live reload
npm test           # unit tests
npm run typecheck  # TypeScript, strict mode
npm run build      # type-check, then a static build in dist/
```

Lean Studio is a single-page app with no backend: it is built with Vite into static files, and all state lives in the browser.

## How the code is organised

```
src/
  stats/        Statistics engine with no UI: distributions, descriptive statistics,
                hypothesis tests, ANOVA, regression, SPC charts and run rules,
                capability, forecasting, DOE and sample size. Unit tested.
  data/         Worksheet model (immutable, with a version number per column),
                CSV import and the sample data.
  tools/        The contract between the engine and the interface:
                  types.ts      InputSpec (what a tool asks for) and Report (what it returns)
                  define.ts     analysis() and shared inputs for declaring tools
                  analyses/     One object per analysis tool: inputs + run() -> Report
                  registry.ts   Collects the analyses and lists the form ids
                  catalog.ts    Where each tool sits in DMAIC, with tollgates and deliverables
  forms/        Interactive forms: charter, SIPOC, fishbone, 5 Whys, FMEA, solution matrix,
                control plan, factorial design, chart rules, split at change, final report.
  project/      Workspace state (one reducer), saving to local storage, staleness
                checks, phase status and the example projects.
  components/   The interface: app bar, menus, phase bar, tool list, worksheet, tool
                panel, phase summary, report view, SVG charts and line icons.
  visual/       The visual tools suite:
                  types.ts      VisualDef: tables + settings + sample data + an SVG renderer
                  tools/        The 27 visuals, one file per phase
                  flow.ts, models.ts, vsm.ts, sim.ts
                                Layout, fault tree, digraph, multi-vari, value stream and
                                simulation maths, free of React and tested
                  components/   Tool picker, split-view workspace, canvas, table editors
  copilot/      The AI agents:
                  agents.ts, findings.ts   The five phase agents and their offline checks
                  orchestrator.ts          DMAIC Lead planning rules, hand-offs, combining
                  runners.ts               Request lifecycle hooks (survive closing the drawer)
                  ai.ts, schema.ts         Model calls and the Zod reply schemas
                  providers/               Claude (Anthropic SDK) and local (Ollama, OpenAI-compatible)
                  context.ts, apply.ts     Project snapshot sent to models; Apply actions
  theme/        Phase colours (a signature colour for shapes, a darker ink for text) and status colours.
  styles/       app.css (design tokens, shell and workbench) and visual.css (visual tools, AI drawer).
  assets/brand/ The Lean Studio logo (not covered by the MIT License; see its README).
public/         favicon.svg (the logo's mark, redrawn as a vector).
scripts/        third-party-licenses.mjs (regenerates THIRD_PARTY_LICENSES.md).
```

## Design decisions

- **Every analysis returns the same `Report` shape**: formatted key numbers, chart data, a plain-language reading, tables and notes. One renderer (`ReportView`) draws every report, the same object is saved as phase evidence, and the HTML export reuses it. Adding a tool never touches interface code.
- **Columns carry a version number.** Editing a cell bumps its column's version. A saved result records the versions it used, so it can say "The Defects column changed after this ran" and ask for a rerun.
- **Charts are hand-written SVG** (`components/charts`, `visual/tools`) instead of a chart library, so zoom, tooltips, keyboard focus and SVG/PNG export behave the same everywhere, and the bundle stays small.
- **Statistics are plain functions** in `src/stats`, with no React or DOM, tested against published tables and R reference results.
- **The app runs AI plans, not the model.** In the DMAIC Lead, a model only proposes the steps; the app executes them, caps a run at four agents and validates every reply against a Zod schema. This keeps runs predictable and works with small local models.

## Adding an analysis tool

1. Write the calculation in `src/stats/` and add a test with reference values (a published example or a result from R).
2. Declare the tool in a module under `src/tools/analyses/` with `analysis(id, inputs, run)`. Exported tools are registered automatically. For bad input, throw `StatsError` with a plain-language message; it is shown to the user as is.
3. Add a catalog entry in `src/tools/catalog.ts`, in the right phase and group, pointing at the tool id.

`src/tools/tools.test.ts` runs every tool on the sample data, so a tool that crashes instead of explaining fails the tests.

## Adding a visual tool

Declare a `VisualDef` in `src/visual/tools/<phase>.tsx` and add it to that file's list (for example `MEASURE_VISUALS`). A definition holds the data tables (columns and types), settings, realistic sample data, the drawing size and a `Render` component that draws SVG. The editable tables, CSV import and export, zoom and pan, SVG/PNG export, saving to the phase and the AI agents' project snapshot all come from the framework. `src/visual/visual.test.ts` renders every visual with its sample data.

## Design system

The interface is meant for long analytical sessions: calm neutrals, one typeface, and colour only where it carries meaning.

- **Tokens.** Colours, radii, shadows and fonts are CSS custom properties at the top of `src/styles/app.css`. Use them rather than raw values.
- **Brand.** Navy `#0E1C3A` and teal `#2F7670` come from the logo. Navy is the text colour and the colour of primary buttons; teal marks the AI agents.
- **Phase colour shows where you are**: the phase bar, the selected tool, links, checkboxes, focus rings and chart data lines take the current phase's colour (`theme/phases.ts` sets `--accent` and `--phase`). Everything else stays neutral.
- **Type.** IBM Plex Sans throughout, including inside charts and exported SVG, with tabular figures. Number columns are right-aligned.
- **Status never relies on colour alone**: passed tollgates show a check, stale results a warning sign and text, and findings carry hidden "Problem" or "Warning" labels for screen readers.
- **Contrast.** Text colours pass 4.5:1 on white and input borders 3:1. Keep focus visible on every control.
- **Layout.** Above 1180px the frame is fixed and each column scrolls on its own; narrower windows switch to two columns, then one.
- **Components.** Shared pieces live in `components/ui.tsx` (buttons, fields, callouts) and `components/icons.tsx` (16px line icons). There is no UI library; please discuss before adding one.

## Data and storage

- Projects are saved in `localStorage` under keys starting with `leanstats.v1`: an index (`leanstats.v1.index`) and one entry per project (`leanstats.v1.project.<id>`). AI settings use `leanstats.v1.ai`, and the agents' first-run guide `leanstats.v1.guide-dismissed`.
- `project/storage.ts` normalises older saved projects when they load. If you change the shape of `Project`, add a default there so existing users' projects still open.
- Project files (**File › Export project file**) contain the same JSON as storage.

## Tests

| File | Covers |
|---|---|
| `src/stats/stats.test.ts` | Distributions, tests, ANOVA, regression, SPC, capability and DOE against reference values. |
| `src/tools/tools.test.ts` | Every analysis tool on the sample data, input handling and report shape. |
| `src/visual/visual.test.ts` | Every visual renders with its sample data, plus the layout, VSM and simulation maths. |
| `src/copilot/copilot.test.ts` | Agent planning rules, hand-offs, the project snapshot, and the Claude and local providers against simulated APIs. |

Run one file with `npx vitest run src/stats`, or watch mode with `npm run test:watch`.

## Dependencies and licences

Runtime dependencies end up in the build that people download, so their licences travel with it. After adding, removing or upgrading one, run:

```bash
npm run licenses
```

It builds the app with source maps, finds every package that is actually shipped, and rewrites `THIRD_PARTY_LICENSES.md` with each licence text. Prefer dependencies under permissive licences (MIT, BSD, Apache-2.0, ISC); ask before adding anything under a copyleft licence.

## Building and deploying

`npm run build` writes a static site to `dist/`. Serve it from any web server. If it lives in a sub-folder rather than at the root of a domain, set `base` in `vite.config.ts` (for example `base: "/lean-studio/"`) before building. The Anthropic SDK is split into its own chunk and only loads when someone uses Claude.

## Releasing

1. Update `CHANGELOG.md` and the `version` in `package.json`.
2. Run `npm run typecheck`, `npm test` and `npm run build`.
3. Commit, tag (`git tag v0.2.0`) and push the tag, then create a GitHub release from it with the changelog notes.
