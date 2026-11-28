/**
 * Model settings, written for someone setting up an AI model for the first
 * time: three plain choices, step-by-step setup with commands to copy, a
 * check that the key or server works, and what each choice costs.
 */
import { useEffect, useRef, useState } from "react";
import { Button, Callout } from "../components/ui";
import { LOCAL_PRESETS, MODELS, claudeCost, type AiSettings, type Effort, type LocalPreset, type ProviderKind } from "./settings";

type Check = { tone: "info" | "error"; text: string } | null;

const CHOICES: { kind: ProviderKind; title: string; text: string }[] = [
  { kind: "none", title: "No model", text: "Free. The agents show the app's own checks, but cannot write drafts or answer questions." },
  { kind: "claude", title: "Claude (online)", text: "The best answers. Needs an Anthropic API key; each question is billed to it." },
  { kind: "local", title: "A model on this computer", text: "Free and private: your data stays on this computer. Needs Ollama or LM Studio; a computer with 16 GB of memory or more works best." },
];

/** Suggested first model for Ollama: small enough for most laptops, good at JSON. */
const STARTER_MODEL = "llama3.1:8b";

function CopyLine({ text }: { text: string }) {
  const [state, setState] = useState<"" | "copied" | "manual">("");
  const code = useRef<HTMLElement>(null);
  const show = (s: typeof state) => {
    setState(s);
    setTimeout(() => setState(""), s === "manual" ? 6000 : 1500);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      return show("copied");
    } catch {
      // Clipboard blocked (permissions, embedded pages): select the command and try the older way.
    }
    const el = code.current;
    const selection = window.getSelection();
    if (el && selection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      if (ok) {
        selection.removeAllRanges();
        return show("copied");
      }
    }
    // The command stays selected so Ctrl+C copies it.
    show("manual");
  };
  return (
    <span className="copyline">
      <code ref={code}>{text}</code>
      <button type="button" className="link-btn" onClick={() => void copy()} aria-label={`Copy: ${text}`}>{state === "copied" ? "Copied" : "Copy"}</button>
      {state === "manual" && <span className="small warn-text" role="status">Selected: press Ctrl+C to copy.</span>}
    </span>
  );
}

function LocalSteps({ preset }: { preset: LocalPreset }) {
  if (preset === "ollama") {
    return (
      <ol className="setup-steps">
        <li>Install Ollama from <b>ollama.com</b> and start it.</li>
        <li>Download a model. In PowerShell, run: <CopyLine text={`ollama pull ${STARTER_MODEL}`} /></li>
        <li>Let this page talk to Ollama. Run: <CopyLine text={`setx OLLAMA_ORIGINS "${location.origin}"`} /> then quit Ollama (right-click its icon by the clock, Quit) and start it again.</li>
        <li>Press <b>Test connection</b> below and choose the model.</li>
      </ol>
    );
  }
  if (preset === "lmstudio") {
    return (
      <ol className="setup-steps">
        <li>Install LM Studio from <b>lmstudio.ai</b> and download an instruct model of about 7B to 8B parameters in it.</li>
        <li>Open the <b>Developer</b> tab, load the model with a context length of <b>8192</b> or more, and start the server.</li>
        <li>In the server settings, turn on <b>Enable CORS</b>, so this page may call it.</li>
        <li>Press <b>Test connection</b> below and choose the model.</li>
      </ol>
    );
  }
  return (
    <ol className="setup-steps">
      <li>Start your OpenAI-compatible server (llama.cpp, vLLM, LiteLLM and others) and allow requests from <code>{location.origin}</code> (CORS).</li>
      <li>Enter its address below, ending in <code>/v1</code>, and press <b>Test connection</b>.</li>
    </ol>
  );
}

export function SettingsPanel({ settings, onSave, onCancel }: { settings: AiSettings; onSave: (s: AiSettings) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(settings);
  const [models, setModels] = useState<string[]>([]);
  const [localCheck, setLocalCheck] = useState<Check>(null);
  const [keyCheck, setKeyCheck] = useState<Check>(null);
  const [checking, setChecking] = useState<"" | "local" | "key">("");
  const ref = useRef<HTMLElement>(null);
  const same = draft.agents === draft.lead;
  const usesClaude = draft.agents === "claude" || draft.lead === "claude";
  const usesLocal = draft.agents === "local" || draft.lead === "local";
  const looksOdd = draft.apiKey.trim() !== "" && !draft.apiKey.trim().startsWith("sk-ant-");
  const local = draft.local;
  const setLocal = (patch: Partial<AiSettings["local"]>) => setDraft((d) => ({ ...d, local: { ...d.local, ...patch } }));

  // Bring the panel into view when it opens, wherever the drawer was scrolled.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "start" });
  }, []);

  const testConnection = async () => {
    setChecking("local");
    setLocalCheck(null);
    try {
      const { listLocalModels } = await import("./providers/local");
      const ids = await listLocalModels(local);
      setModels(ids);
      if (ids.length === 0) {
        setLocalCheck({ tone: "error", text: local.preset === "ollama" ? `Connected, but Ollama has no models yet. Run: ollama pull ${STARTER_MODEL}` : "Connected, but the server lists no models. Load a model in it first." });
      } else {
        const missing = local.model && !ids.includes(local.model);
        setLocalCheck({ tone: "info", text: `Connected. ${ids.length} model${ids.length === 1 ? "" : "s"} found${missing ? `; "${local.model}" is not one of them, so choose one below` : ""}.` });
        if (!local.model || missing) setLocal({ model: ids[0] });
      }
    } catch (e) {
      setLocalCheck({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setChecking("");
    }
  };

  const checkKey = async () => {
    setChecking("key");
    setKeyCheck(null);
    try {
      const { checkClaudeKey } = await import("./providers/claude");
      setKeyCheck({ tone: "info", text: await checkClaudeKey(draft) });
    } catch (e) {
      setKeyCheck({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setChecking("");
    }
  };

  const roleSelect = (id: string, label: string, value: ProviderKind, onChange: (v: ProviderKind) => void) => (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value as ProviderKind)}>
        {CHOICES.map((c) => <option key={c.kind} value={c.kind}>{c.title}</option>)}
      </select>
    </div>
  );

  return (
    <section ref={ref} className="copilot__section copilot__settings" aria-labelledby="ai-settings">
      <h3 id="ai-settings" className="copilot__h">Model settings</h3>
      <p className="small muted">A model is the AI that writes the agents' answers. You can change this at any time.</p>

      <fieldset className="choice-group">
        <legend className="field__label">Which model should the agents use?</legend>
        {CHOICES.map((c) => (
          <label key={c.kind} className={`choice${same && draft.agents === c.kind ? " is-on" : ""}`}>
            <input type="radio" name="ai-kind" checked={same && draft.agents === c.kind} onChange={() => setDraft({ ...draft, agents: c.kind, lead: c.kind })} />
            <span className="choice__text"><b>{c.title}</b><span>{c.text}</span></span>
          </label>
        ))}
      </fieldset>
      <details className="copilot__privacy" open={!same}>
        <summary>Advanced: different models for the Lead and the agents</summary>
        <div className="settings-grid">
          {roleSelect("ai-agents", "Phase agents", draft.agents, (v) => setDraft({ ...draft, agents: v }))}
          {roleSelect("ai-lead", "DMAIC Lead", draft.lead, (v) => setDraft({ ...draft, lead: v }))}
        </div>
        <p className="small muted">The Lead only plans and sums up, so it can run on Claude while the agents run on this computer, or the other way round.</p>
      </details>

      {usesClaude && (
        <fieldset className="settings-group">
          <legend>Claude</legend>
          <ol className="setup-steps">
            <li>Sign in at <b>console.anthropic.com</b> and add some credit under Billing.</li>
            <li>Open <b>API keys</b>, create a key and copy it. It starts with sk-ant-.</li>
            <li>Paste it here and press <b>Check key</b>. Checking is free.</li>
          </ol>
          <div className="field">
            <label className="field__label" htmlFor="ai-key">Anthropic API key</label>
            <div className="field__row">
              <input id="ai-key" className="input" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={draft.apiKey} onChange={(e) => { setDraft({ ...draft, apiKey: e.target.value }); setKeyCheck(null); }} />
              <Button small disabled={checking !== "" || !draft.apiKey.trim()} onClick={() => void checkKey()}>{checking === "key" ? "Checking…" : "Check key"}</Button>
            </div>
            {looksOdd && <span className="field__hint warn-text">Anthropic keys usually start with sk-ant-.</span>}
          </div>
          {keyCheck && <Callout tone={keyCheck.tone}>{keyCheck.text}</Callout>}
          <div className="field">
            <label className="field__label" htmlFor="ai-model">Model</label>
            <select id="ai-model" className="input" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })}>{MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
            <span className="field__hint">{`Cost: ${claudeCost(draft)}, more for large projects. A DMAIC Lead run asks up to six questions: the plan, up to four agents and the summary.`}</span>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="ai-effort">Effort</label>
            <select id="ai-effort" className="input" value={draft.effort} onChange={(e) => setDraft({ ...draft, effort: e.target.value as Effort })}>
              <option value="high">High: most thorough (default)</option><option value="medium">Medium: faster</option><option value="low">Low: fastest and cheapest</option>
            </select>
            <span className="field__hint">Higher effort means Claude thinks longer: better answers, but slower and a little more expensive.</span>
          </div>
        </fieldset>
      )}

      {usesLocal && (
        <fieldset className="settings-group">
          <legend>Model on this computer</legend>
          <div className="field">
            <label className="field__label" htmlFor="ai-server">Program that runs the model</label>
            <select id="ai-server" className="input" value={local.preset} onChange={(e) => {
              const preset = e.target.value as LocalPreset;
              setLocal({ preset, baseUrl: LOCAL_PRESETS[preset].baseUrl });
              setModels([]);
              setLocalCheck(null);
            }}>
              {(Object.keys(LOCAL_PRESETS) as LocalPreset[]).map((k) => <option key={k} value={k}>{LOCAL_PRESETS[k].label}</option>)}
            </select>
          </div>
          <LocalSteps preset={local.preset} />
          <div className="field">
            <label className="field__label" htmlFor="ai-url">Address</label>
            <div className="field__row">
              <input id="ai-url" className="input" spellCheck={false} value={local.baseUrl} onChange={(e) => { setLocal({ baseUrl: e.target.value }); setLocalCheck(null); }} placeholder={LOCAL_PRESETS[local.preset].baseUrl} />
              <Button small disabled={checking !== ""} onClick={() => void testConnection()}>{checking === "local" ? "Testing…" : "Test connection"}</Button>
            </div>
            <span className="field__hint">{local.preset === "ollama" ? "Usually http://localhost:11434." : "The server's OpenAI-compatible address, ending in /v1."}</span>
          </div>
          {localCheck && <Callout tone={localCheck.tone}>{localCheck.text}</Callout>}
          <div className="field">
            <label className="field__label" htmlFor="ai-local-model">Model</label>
            {models.length > 0 ? (
              <select id="ai-local-model" className="input" value={local.model} onChange={(e) => setLocal({ model: e.target.value })}>
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            ) : (
              <input id="ai-local-model" className="input" spellCheck={false} value={local.model} onChange={(e) => setLocal({ model: e.target.value })} placeholder="Press Test connection to list your models" />
            )}
            <span className="field__hint">Instruct models of 7B to 14B parameters work. Bigger models give better answers but need more memory and time.</span>
          </div>
          <details className="copilot__privacy">
            <summary>Advanced: server API key</summary>
            <div className="field">
              <label className="field__label" htmlFor="ai-local-key">API key (only if your server asks for one)</label>
              <input id="ai-local-key" className="input" type="password" autoComplete="off" spellCheck={false} value={local.apiKey} onChange={(e) => setLocal({ apiKey: e.target.value })} />
            </div>
          </details>
        </fieldset>
      )}

      {(usesClaude || usesLocal) && (
        <fieldset className="settings-group">
          <legend>Privacy</legend>
          <label className="check"><input type="checkbox" checked={draft.shareRows} onChange={(e) => setDraft({ ...draft, shareRows: e.target.checked })} /><span>Also send the first 10 worksheet rows (otherwise only column summaries such as mean and range are sent)</span></label>
          <label className="check"><input type="checkbox" checked={draft.remember} onChange={(e) => setDraft({ ...draft, remember: e.target.checked })} /><span>Remember API keys on this computer. Leave this off on a shared computer: anyone using this browser could read them.</span></label>
        </fieldset>
      )}
      <div className="row-actions">
        <Button variant="primary" onClick={() => onSave(draft)}>Save settings</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </section>
  );
}
