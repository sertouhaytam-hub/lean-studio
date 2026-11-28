<p align="center">
  <img src="src/assets/brand/lean-studio-logo.png" alt="Lean Studio" width="380">
</p>

<p align="center">
  <strong>A Lean Six Sigma workspace for quality and industrial engineers.</strong><br>
  DMAIC statistics, interactive visual tools and AI phase agents, running entirely in your browser.
</p>

<p align="center">
  <a href="https://github.com/sertouhaytam-hub/lean-studio/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/sertouhaytam-hub/lean-studio/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-0E1C3A"></a>
  <img alt="Node.js 20 or later" src="https://img.shields.io/badge/node-%E2%89%A520-2F7670">
</p>

![The Lean Studio workbench in the Measure phase: the worksheet, an I-MR chart of Store_C with its limits, and the phase summary with saved results and the tollgate](docs/screenshots/workbench.png)

## Why Lean Studio

A DMAIC project usually lives in several places at once: data in a spreadsheet, analyses in a statistics package, maps and diagrams in drawing tools, and the tollgate story in slides. Lean Studio keeps them together. Each phase has its tools, the evidence you saved, its tollgate checklist and a report you can export.

There is no account and no server. Projects stay in your browser, and nothing leaves your computer unless you connect the optional AI agents to an online model.

## Features

### Workbench

- **The five DMAIC phases** (Define, Measure, Analyze, Improve, Control), each with its tools, tollgate checklist and deliverable.
- **70 statistical analyses**: descriptive statistics, normality tests, hypothesis tests, ANOVA, correlation and regression, control charts with run rules and staged limits, capability, forecasting, designed experiments and sample size.
- **11 interactive forms**: project charter, SIPOC, fishbone, 5 Whys, solution matrix, FMEA, control plan, factorial design, control chart rules, split at change date and the final project report.
- **A spreadsheet-style worksheet**: open a CSV file, edit cells, rename columns and add calculated columns.
- **Evidence that stays honest**: save a result to its phase; if a column it used changes later, the result is flagged *Needs rerun*.
- **Reports**: export any phase, or the whole project, as a standalone HTML report.

### Visual tools

27 interactive Lean visuals, from SIPOC, CTQ tree and stakeholder matrix to value stream maps, spaghetti diagrams, fault trees, Pugh matrices, an animated process simulation, SPC charts, Kanban, Andon and 5S boards. Each opens with realistic sample data that you replace with your own, imports CSV, exports SVG or PNG, and saves a snapshot to its phase.

![The value stream map visual: process steps on the left, the map with inventory triangles and a lead-time ladder, and metrics such as takt time and process cycle efficiency](docs/screenshots/visual-tools.png)

### AI phase agents

One agent per phase plus the **DMAIC Lead**, which plans which agents to ask and combines their answers.

- **Works without any model**: each agent reports the app's own checks on your data, and the Lead can give an offline briefing.
- **Optional model**: connect Claude with your own Anthropic API key, or a free model on your computer through Ollama or LM Studio. The agents can then draft charters, suggest root causes and countermeasures, or write reaction plans.
- **You stay in control**: suggestions enter your project only when you press *Apply*, and anything that would overwrite your work asks first.

![The DMAIC Lead's offline briefing in the AI agents drawer, next to the Analyze workbench](docs/screenshots/ai-agents.png)

### Private by design

- Runs entirely in the browser: no backend, no account, no analytics, and fonts are bundled.
- Projects are saved in the browser's local storage; export them as files to back up or share.
- AI requests are made only when you ask, go straight from your browser to the model you chose, and show what will be sent first.

## Quick start

You need [Node.js](https://nodejs.org/) 20 or later (continuous integration tests Node 22 and 24) and npm.

```bash
git clone https://github.com/sertouhaytam-hub/lean-studio.git
cd lean-studio
npm install
npm run dev
```

Open <http://localhost:5173>. On first launch Lean Studio creates two example projects built on sample inspection data, so every tool has something to work on.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server with live reload. |
| `npm test` | Runs the unit tests: statistics engine, every tool, every visual and the AI agents. |
| `npm run typecheck` | Type-checks the project. |
| `npm run build` | Type-checks, then builds a static site into `dist/`. |
| `npm run preview` | Serves the production build locally. |
| `npm run licenses` | Regenerates `THIRD_PARTY_LICENSES.md` after dependency changes. |

### Deploying

`npm run build` produces a static site in `dist/` that any web server can host: GitHub Pages, Netlify, or a server on your company network. If the app is served from a sub-folder (for example `https://example.com/lean-studio/`), set `base` in `vite.config.ts` to that path first. If people will use local AI models with the hosted app, see [AI agents](docs/AI_AGENTS.md#using-local-models-with-a-hosted-copy).

## Documentation

| Guide | For |
|---|---|
| [User guide](docs/USER_GUIDE.md) | Running a DMAIC project in Lean Studio, step by step. |
| [AI agents](docs/AI_AGENTS.md) | Setting up Claude or a local model, costs and privacy. |
| [Development](docs/DEVELOPMENT.md) | Architecture, adding tools, the design system and tests. |
| [Contributing](CONTRIBUTING.md) | How to propose changes. |
| [Security](SECURITY.md) | How to report a vulnerability, and the security model. |
| [Changelog](CHANGELOG.md) | What changed in each version. |

## Tech stack

- [React 18](https://react.dev/) and [TypeScript](https://www.typescriptlang.org/) in strict mode, built with [Vite](https://vite.dev/) and tested with [Vitest](https://vitest.dev/).
- A statistics engine written in plain TypeScript and tested against published tables and reference results from R.
- Charts and diagrams drawn as hand-written SVG; no chart or UI library.
- Plain CSS with design tokens, and the [IBM Plex Sans](https://github.com/IBM/plex) typeface.
- [Zod](https://zod.dev/) to validate AI replies, and the [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript), loaded only when Claude is used.

## Project structure

```
src/
  stats/      Statistics engine (no UI), unit tested
  data/       Worksheet model, CSV import, sample data
  tools/      Analysis tools and the DMAIC catalog
  forms/      Interactive forms (charter, SIPOC, fishbone, FMEA, ...)
  visual/     The 27 visual tools and their framework
  copilot/    AI phase agents, the DMAIC Lead and model providers
  project/    Workspace state, saving, staleness checks
  components/ Interface components and SVG charts
  styles/     Design tokens and stylesheets
docs/         User, AI and development guides; screenshots
scripts/      Maintenance scripts
```

[Development](docs/DEVELOPMENT.md) explains how the pieces fit together.

## Contributing

Bug reports, ideas and pull requests are welcome. Many catalog entries are marked *Planned* (Gage R&R, Box-Cox, Tukey comparisons and others) and are good places to start. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, and follow the [code of conduct](CODE_OF_CONDUCT.md).

## License

- The source code is released under the [MIT License](LICENSE). Copyright (c) 2026 Haytam Sertou.
- Third-party packages included in the build keep their own licences (MIT, Apache-2.0, SIL Open Font License and Unlicense). See [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
- The Lean Studio name and logo are not covered by the MIT License. If you publish a fork or a modified version, please give it your own name and logo. See [src/assets/brand](src/assets/brand/README.md).

Lean Studio is provided "as is", without warranty (see the licence). Check results that matter with a validated statistics package before you base quality or safety decisions on them.

Claude and Anthropic are trademarks of Anthropic, PBC. Ollama and LM Studio belong to their respective owners. Lean Studio is an independent project and is not affiliated with or endorsed by them.
