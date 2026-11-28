/**
 * "New to AI agents?" A short, dismissible explanation at the top of the
 * drawer. It reopens from the ? button in the drawer header.
 */
import { Button } from "../components/ui";
import { PHASE_ORDER } from "../tools/types";
import { PHASES } from "../tools/catalog";
import { AGENTS } from "./agents";
import { PhaseBadge } from "./parts";

const KEY = "leanstats.v1.guide-dismissed";

/** Whether the viewer has closed the guide before. Storage can be blocked; then it simply shows again. */
export function guideDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberGuideDismissed(): void {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Storage blocked: the guide shows again next time.
  }
}

interface Props {
  modelReady: boolean;
  onSetup: () => void;
  onLead: () => void;
  onClose: () => void;
}

export function Guide({ modelReady, onSetup, onLead, onClose }: Props) {
  return (
    <section className="guide" aria-labelledby="guide-title">
      <h3 id="guide-title" className="guide__title">New to AI agents? Here is how they work</h3>
      <p className="small">
        An <b>agent</b> is an assistant with one job. Lean Studio has one for each phase, plus the <b>DMAIC Lead</b>, which decides which agents to ask and puts their answers together.
      </p>
      <ul className="guide__agents" aria-label="The agents">
        {PHASE_ORDER.map((p) => (
          <li key={p}><PhaseBadge phase={p} /><span><b>{AGENTS[p].name}</b> <span className="muted">({PHASES[p].name})</span></span></li>
        ))}
        <li><span className="phase-badge phase-badge--lead" aria-hidden="true">L</span><span><b>DMAIC Lead</b> <span className="muted">(coordinates them)</span></span></li>
      </ul>
      <ol className="guide__steps">
        <li><b>No setup needed to start.</b> Under "What your data shows", each agent lists what the app's own checks found in your project.</li>
        <li><b>Connect a model to let the agents write.</b> A model is the AI that writes the answers: Claude (online, paid per question) or a free model on this computer. Then the agents can draft a charter, suggest root causes or plan countermeasures.</li>
        <li><b>You stay in control.</b> Suggestions only enter your project when you press their Apply button.</li>
      </ol>
      <div className="row-actions">
        {!modelReady && <Button small variant="primary" onClick={onSetup}>Set up a model</Button>}
        <Button small onClick={onLead}>Try the DMAIC Lead</Button>
        <Button small variant="ghost" onClick={onClose}>Got it</Button>
      </div>
    </section>
  );
}
