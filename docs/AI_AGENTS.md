# AI agents

Lean Studio has an AI agent for each DMAIC phase, plus the **DMAIC Lead**, which coordinates them. They work in two modes:

- **Without a model** (the default, free). Each agent reports what the app's own checks found in your project, and the Lead plans with simple rules and gives an offline briefing. Nothing is sent anywhere.
- **With a model.** Connect Claude, or a model running on your own computer, and the agents can also write: draft a charter, suggest root causes, propose countermeasures, plan a reaction to a control chart signal. Suggestions only enter your project when you press **Apply**.

Open the agents with **AI agents** in the toolbar. The **?** button in the drawer explains how they work; the gear button opens the model settings.

## The agents

| Phase | Agent | What it does without a model |
|---|---|---|
| Define | Scope and Charter Architect | Checks the charter, SIPOC, CTQ specs and stakeholders, and offers the worksheet baseline for the problem statement. |
| Measure | Baseline and Flow Mapper | Reports the baseline, stability, normality and sigma level. Reads a workflow event log (CSV with case, step, start and end columns) to find step times, waiting, lead time and the bottleneck, and can send them to the flowchart, value stream map or histogram. |
| Analyze | Root-Cause Detective | Finds the vital few in a Pareto, scans correlations and tests every text column as a possible cause; each finding can be recorded on the fishbone with its p-value. |
| Improve | Optimization and Simulation Engineer | Points out the leading Pugh option, the simulation bottleneck, and confirmed causes that are still unaddressed. |
| Control | Sustainability and Watchdog | Watches the SPC chart (once it holds your own data) and saved control charts. A newly flagged point opens a *Kaizen loop* back to Analyze and puts a card on the Kanban board. You can switch this off in the drawer. |

### The DMAIC Lead

The drawer's second tab works in four steps:

1. **Goal.** Pick a suggested goal ("What should we do next?", "Get ready for the Analyze tollgate") or type your own. A table shows where each phase stands.
2. **Check the plan.** The Lead proposes which agents to ask, in which order and with what task. You can edit any task, reorder or remove agents, or add one. Nothing runs until you press **Run**.
3. **Agents work.** Up to four agents answer one after another; each sees the notes of the ones before it, so hand-offs flow, for example from the watchdog to the Root-Cause Detective to the Optimization Engineer.
4. **Summary.** One summary with up to five priorities, each tied to the agent it came from. Every agent's suggestions keep their **Apply** buttons.

Without a model, the Lead plans with rules and briefs you from the app's checks. The last five runs are kept with the project.

## Choosing a model

Open **AI agents**, then the gear button.

| Choice | Cost | What you get |
|---|---|---|
| **No model** (default) | Free | The app's own checks, rule-based plans and offline briefings. No drafts. |
| **Claude (online)** | Billed to your Anthropic account | The best answers and drafts. |
| **A model on this computer** | Free | Drafts and answers; your data never leaves your computer. Slower and simpler than Claude, and needs a reasonably powerful computer (16 GB of memory or more works best). |

Under **Advanced** you can give the phase agents and the DMAIC Lead different models, for example a local model for the agents and Claude for the Lead.

### Claude

1. Sign in at [console.anthropic.com](https://console.anthropic.com/) and add credit under **Billing**.
2. Open **API keys**, create a key and copy it. It starts with `sk-ant-`.
3. Paste it into the settings and press **Check key**. The check is free.
4. Choose a model and an effort level, then **Save settings**.

| Model | Best for | Rough cost per question |
|---|---|---|
| Claude Opus 5.5 (default) | The most thorough answers | about $0.05 to $0.15 |
| Claude Sonnet 5.5 | Faster answers | about $0.02 to $0.08 |
| Claude Haiku 5.5 | Fastest and lowest cost | well under $0.01 |

These estimates assume about 6,000 tokens in and 3,000 out, at Anthropic's listed prices when this guide was written; larger projects and higher effort cost more. Check [anthropic.com/pricing](https://www.anthropic.com/pricing) for current prices. A DMAIC Lead run asks up to six questions: the plan, up to four agents and the summary. Higher **effort** means Claude thinks longer: better answers, a little slower and dearer.

Requests go straight from your browser to Anthropic's API. Your key is kept in memory and forgotten when you close the tab, unless you tick **Remember API keys on this computer**; then it is stored in this browser, where anyone using the same browser profile could read it.

### Ollama

[Ollama](https://ollama.com/) runs open models on your own computer. Lean Studio talks to Ollama's own API, which lets it give the model an 8,192-token context window so the whole project snapshot fits.

1. Install Ollama and start it.
2. Download a model, for example:

   ```bash
   ollama pull llama3.1:8b
   ```

3. Allow Lean Studio's address to call Ollama, then quit Ollama and start it again. On Windows (PowerShell):

   ```powershell
   setx OLLAMA_ORIGINS "http://localhost:5173"
   ```

   On macOS:

   ```bash
   launchctl setenv OLLAMA_ORIGINS "http://localhost:5173"
   ```

   On Linux with systemd, run `sudo systemctl edit ollama.service`, add the two lines below, then run `sudo systemctl restart ollama`:

   ```ini
   [Service]
   Environment="OLLAMA_ORIGINS=http://localhost:5173"
   ```

4. In the settings choose **A model on this computer**, then **Ollama**, keep the address `http://localhost:11434`, press **Test connection** and pick your model.

Instruct models of 7 to 14 billion parameters that handle JSON well work; larger models give better answers but need more memory and time.

### LM Studio and other servers

For [LM Studio](https://lmstudio.ai/): download an instruct model, open the **Developer** tab, load the model with a context length of **8192** or more, start the server and turn on **Enable CORS**. In Lean Studio choose **LM Studio**, keep `http://localhost:1234/v1`, press **Test connection** and pick the model.

Any OpenAI-compatible server (llama.cpp, vLLM, LiteLLM and others) works the same way: choose **Other**, enter its address ending in `/v1`, and allow requests from Lean Studio's address (CORS). If the server needs an API key, enter it under **Advanced: server API key**.

### Using local models with a hosted copy

The `OLLAMA_ORIGINS` value, or LM Studio's CORS setting, must allow the address Lean Studio runs on. If you use a hosted copy, for example `https://tools.example.com`, allow that address instead of (or as well as) `http://localhost:5173`. Ollama accepts a comma-separated list.

## What is sent, and where

Nothing is sent until you press **Send** or a suggested question, or ask the DMAIC Lead to make or run a plan. Each agent request contains:

- your question and the recent conversation with that agent;
- a snapshot of the project: the charter, column summaries (and the first 10 worksheet rows, unless you switch that off in the settings), saved results, the visual tools you have filled in, and the app's findings.

Local models and DMAIC Lead runs receive only the asking agent's own phase. To plan and summarise, the Lead also sends each phase's status (tollgates, problem titles, the charter's problem, CTQ and goal, and column names). The drawer shows where the data goes and how big the snapshot is before you send.

Replies are checked against the expected format before they are shown. Text from your project is passed to the model as data, not as instructions, and nothing a model suggests changes your project until you press **Apply**. Suggestions that would replace your charter, SIPOC or CTQ tree ask before overwriting.

Agents keep working if you close the drawer, and a message tells you when the answer is ready. Answers always go to the project they were asked from, even if you switch projects meanwhile.

## Troubleshooting

| Message | What to do |
|---|---|
| The API key was not accepted | Copy the whole key again (it starts with `sk-ant-`) and press **Check key**. |
| Your Anthropic account has no credit left | Add credit at console.anthropic.com under **Billing**. |
| Too many requests for this API key right now | Wait a minute and try again. |
| Claude declined this request | Rephrase the question, or ask about a different part of the project. |
| The reply was cut off because it was too long | Ask for less at once, or lower the effort. |
| Could not reach Ollama | Check that Ollama is running, then set `OLLAMA_ORIGINS` as above and restart Ollama. |
| Ollama does not have the model | Download it first: `ollama pull <model name>`. |
| Could not reach LM Studio | Start the server in LM Studio's **Developer** tab and turn on **Enable CORS**. |
| The local model's answer was not in the expected format, twice | Try a larger model, or one known to handle JSON well. |
| The local model ran out of room before finishing | Ask for less at once, choose a smaller model, or (LM Studio) raise the context length to 8192 or more. |
| The local model took longer than 5 minutes | Try a smaller model, or ask for less at once. |
