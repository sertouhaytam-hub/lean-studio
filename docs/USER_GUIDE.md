# Lean Studio user guide

How to run a Lean Six Sigma project in Lean Studio, from opening your data to the final report. For the AI agents, see [AI agents](AI_AGENTS.md).

**Contents**

1. [The screen at a glance](#1-the-screen-at-a-glance)
2. [Start a project](#2-start-a-project)
3. [Work with data](#3-work-with-data)
4. [Run tools and save evidence](#4-run-tools-and-save-evidence)
5. [Close each phase: tollgates and reports](#5-close-each-phase-tollgates-and-reports)
6. [Visual tools](#6-visual-tools)
7. [AI agents](#7-ai-agents)
8. [Saving, backing up and sharing](#8-saving-backing-up-and-sharing)
9. [Keyboard shortcuts](#9-keyboard-shortcuts)
10. [Troubleshooting](#10-troubleshooting)

## 1. The screen at a glance

| Area | What it holds |
|---|---|
| **App bar** (top) | One tab per open project, **+** for a new project, the save status and **Save project**. An amber dot on a tab means unsaved changes. |
| **Toolbar** | The **File**, **Data** and **Help** menus, the **Workbench** / **Visual tools** switch, the tool search (Ctrl+K) and **AI agents**. |
| **Phase bar** | Define, Measure, Analyze, Improve and Control. Each phase shows its state: *Not started*, *2 saved*, *2 of 4 done*, *Tollgate passed*, *1 needs rerun* or *1 Kaizen loop open*. Click a phase to work in it. |
| **Tool list** (left) | The current phase's tools in groups. *Saved* means a result is in this phase's evidence, *Needs rerun* that its data changed since, *Visual* that the tool opens in Visual tools, *Planned* that it is not built yet. |
| **Main column** | The worksheet with your data, and the selected tool. |
| **Phase summary** (right) | The results saved to this phase, its tollgate checklist and its deliverable. |

On wide screens each column scrolls on its own. On narrower windows the phase summary moves below the main column.

## 2. Start a project

1. **Use an example, or create a project.** On first launch Lean Studio opens two example projects built on sample inspection data. To start your own, press **+** in the app bar (or **File › New project**), then click the name in its tab to rename it.
2. **Add data.** Choose **File › Open data file (CSV)**, **File › Load sample data**, or **Data › Create an empty worksheet** and type values in.
3. **Start in Define** with the **Project charter**: the problem, CTQ metric, business case, goal, scope and team.
4. **Save** with **Ctrl+S** or **Save project**. Lean Studio warns you before you close the browser tab with unsaved changes.

## 3. Work with data

### CSV files

- The first row holds the column names.
- Commas, semicolons, tabs and pipes are all recognised as separators, and quoted fields are supported.
- Values such as `6.4%` and `1,234` are read as numbers.
- Files can be up to 50 MB. Excel workbooks must be saved as CSV first (**File › Save As › CSV** in Excel).

### The worksheet

- Click a cell to edit it. **Enter** saves and moves down, **Tab** saves and moves right, **Escape** cancels.
- Click a column name to rename or delete the column.
- Columns are numbered C1, C2 and so on; a **-T** after the number (as in *C4-T*) marks a text column. Number columns are right-aligned.
- The worksheet shows the first 300 rows; every analysis uses all rows. **Hide data** folds the worksheet away.

### The Data menu

| Command | Use |
|---|---|
| New column from two columns | Divide, multiply, add or subtract two columns, for example *Defects ÷ Sample_Size* for a defect rate. |
| Add an empty row | Adds a row at the bottom for typing. |
| Create an empty worksheet | Starts a blank three-column sheet. |
| Export worksheet as CSV | Saves the current data as a CSV file. |

Opening another data file into a project that already has saved results asks for confirmation first. Results that used a changed column are then marked *Needs rerun*.

## 4. Run tools and save evidence

1. **Choose a phase, then a tool** from the tool list, or press **Ctrl+K** and search all phases by name.
2. **Set the inputs**: the columns to use and any options. Many tools run straight away when their defaults are enough.
3. **Run** (or **Ctrl+Enter**). A result shows the key numbers first, then charts, a plain-language reading, tables and notes on the method.
4. **Save to *phase*** to keep the result as evidence for that phase. Saving the same tool again replaces the earlier result.

Good to know:

- **Forms** (charter, SIPOC, fishbone, 5 Whys, FMEA, control plan and others) keep your entries as you type. **Save to *phase*** adds a snapshot to the evidence.
- **Control charts** flag points using the project's rules. Change them in **Control › Control chart rules**; they apply to every chart in the project.
- **Needs rerun.** If you edit a column that a result used, the result shows a banner with **Rerun with current data**, and the saved evidence says which columns changed.
- **Before and after.** In Improve, **Split at change date** tags rows as *Before* or *After*, ready for the before-and-after tests.
- **Planned tools** explain what they will ask for once built. Search finds the tools that are ready now.

## 5. Close each phase: tollgates and reports

The phase summary on the right shows, for the current phase:

- **Saved results.** Click a name to reopen that tool, or **×** to remove the result.
- **Tollgate.** Tick each item once it is met; the count shows how far along you are. A phase whose items are all ticked shows *Tollgate passed* in the phase bar.
- **Deliverable.** What the phase should hand over, and **Export phase report**, which saves a standalone HTML file with every saved result and chart. Open it in a browser, or print it to PDF.

At the end of the project, **Control › Final project report** collects the evidence from all five phases and offers **Download project report**.

| Phase | Purpose | Tollgate | Deliverable |
|---|---|---|---|
| Define | Frame the problem and the metric | Charter approved by the sponsor · CTQ metric and formula agreed · Spec limits or target recorded · Data source confirmed | Project charter, SIPOC and CTQ definition |
| Measure | Baseline, stability, shape | Measurement system accepted · Baseline control chart saved · Distribution checked · Sigma level recorded | Baseline report: control chart, distribution check, sigma level |
| Analyze | Test each suspected cause | Suspected causes listed · Each cause tested · Root cause agreed · Effect size quantified | Root-cause summary: each cause, its test and the verdict |
| Improve | Prove the change worked | Solution chosen · Pilot completed · Before vs after test significant · New sigma level recorded · FMEA updated | Improvement report: the change, pilot results, before/after test |
| Control | Hold the gain | New limits in use · Control plan has an owner · Procedures updated · Savings validated · Project handed over | Control plan and final project report |

## 6. Visual tools

Switch to **Visual tools** in the toolbar, choose **All tools** or a phase, then **Open** a tool. Workbench entries marked *Visual* open the same tools.

- **Left panel**: the tool's settings and data tables. Edit cells, add or remove rows, or use **Import CSV** and **Export CSV**.
- **Canvas**: **+** and **−** zoom, **Fit** resets the view, **Ctrl+scroll** zooms at the pointer, and dragging the background pans. Hover over or focus a shape for its details. **Export SVG** and **Export PNG** save the drawing.
- **Interactions**: drag stakeholder badges, sticky notes, Kanban cards and spaghetti-diagram workstations (or focus them and use the arrow keys); click the check sheet to log defects; click two factors in the interrelationship digraph to link them; click Pugh matrix cells to score; set Andon lights; watch queues build in the process simulation.
- **Save to *phase*** stores a snapshot as evidence. **Reset to sample** brings back the sample data.
- The **SIPOC** and **fishbone** visuals share their data with the workbench forms of the same name.

| Phase | Visual tools |
|---|---|
| Define | SIPOC diagram, CTQ tree, stakeholder matrix, Gantt chart, affinity diagram |
| Measure | Process flowchart, swimlane diagram, value stream map, spaghetti diagram, check sheet and defect map, run chart, histogram |
| Analyze | Fishbone diagram, Pareto chart, scatter diagram, box plot, multi-vari chart, fault tree analysis, interrelationship digraph |
| Improve | Future-state value stream map, Pugh matrix, main effects and interaction plots, process simulation |
| Control | SPC control charts (I-MR, X̄-R, X̄-S, P, NP, C and U), Kanban board, Andon board, 5S audit |

## 7. AI agents

Press **AI agents** in the toolbar. The drawer has two tabs:

- **The phase agent** for the current phase (for example the Root-Cause Detective in Analyze). Without any setup it lists what the app's own checks found in your data, many with a button to act on them. The Measure agent also reads workflow event logs; the Control agent watches your control charts and opens *Kaizen loops* back to Analyze when a new signal appears.
- **The DMAIC Lead**, which takes a goal (such as "What should we do next?"), plans which agents to ask, runs them in turn and combines their answers.

Connect a model in the drawer's settings (the gear icon) to get written answers and drafts. [AI agents](AI_AGENTS.md) covers setup, costs and privacy.

## 8. Saving, backing up and sharing

- **Where projects live.** Projects are saved in this browser's local storage, separately for each browser and each address. A project saved at `localhost:5173` is not visible on a hosted copy of Lean Studio, and the other way round.
- **Back up or move a project.** **File › Export project file** saves a `.leanstudio.json` file; **File › Import project file** opens it in any browser. Files exported by earlier versions import too.
- **Delete a project.** **File › Delete this project** removes it from the browser after asking; it cannot be recovered unless you exported it.
- Clearing your browser's site data also deletes saved projects, so export the ones you want to keep.

## 9. Keyboard shortcuts

On a Mac, use **Cmd** where this table says **Ctrl**.

| Keys | Action |
|---|---|
| Ctrl + S | Save the project |
| Ctrl + Enter | Run the open tool |
| Ctrl + K | Search all tools |
| Enter / Tab | In the worksheet: save the cell and move down or right |
| Escape | Cancel a cell edit; close a menu, a dialog or the AI drawer; clear the search |
| Arrow keys | Move through menu items and AI drawer tabs; move a focused item in a visual |
| Ctrl + scroll | Zoom a visual tool |

## 10. Troubleshooting

| What you see | What to do |
|---|---|
| "Excel workbooks cannot be opened directly" | Save the sheet as CSV in Excel, then open that file. |
| "Browser storage is full, so the project was not saved" | Export projects you no longer need with **File › Export project file**, delete them, then save again. |
| "This browser is blocking storage" | You are probably in a private window or have strict privacy settings. Use a normal window, or export the project to keep it. |
| A result says *Needs rerun* | A column it used has changed. Choose **Rerun with current data**, then save it again. |
| A visual says it could not be drawn | Check the data table for missing or invalid values, or use **Reset to sample**. |
| A tool says it needs worksheet data | Open a CSV file or load the sample data from the **File** menu. |
| The AI agents cannot connect | See [AI agents: troubleshooting](AI_AGENTS.md#troubleshooting). |
