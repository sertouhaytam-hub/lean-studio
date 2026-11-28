import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { columnKind, combineColumns, Dataset, Operation, putColumn } from "../data/dataset";
import { Button, Callout, SelectField, TextField } from "./ui";

function Dialog({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onClose={onClose} onCancel={onClose}>
      <h2 id="dialog-title" className="panel-title">{title}</h2>
      {children}
    </dialog>
  );
}

const OPS: { value: Operation; label: string }[] = [
  { value: "/", label: "÷ divided by" },
  { value: "*", label: "× times" },
  { value: "+", label: "+ plus" },
  { value: "-", label: "− minus" },
];

/** Calc › New column from two columns, e.g. Defects ÷ Sample_Size. */
export function CalcDialog({ open, dataset, onClose, onApply }: { open: boolean; dataset: Dataset | null; onClose: () => void; onApply: (ds: Dataset, message: string) => void }) {
  const numeric = dataset?.columns.filter((c) => columnKind(c) === "numeric").map((c) => c.name) ?? [];
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [op, setOp] = useState<Operation>("/");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setA(numeric[0] ?? "");
      setB(numeric[1] ?? "");
      setName("");
      setError("");
    }
    // Reset only when the dialog opens, not on every worksheet change.
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!dataset) return;
    if (!a || !b) return setError("Choose both columns.");
    const values = combineColumns(dataset, a, op, b);
    const finalName = name.trim() || `${a}_${{ "/": "per", "*": "x", "+": "plus", "-": "minus" }[op]}_${b}`;
    const blanks = values.filter((v) => v === null).length;
    const next = putColumn(dataset, finalName, values);
    const added = next.columns[next.columns.length - 1].name;
    const blankNote = blanks ? ` ${blanks} cells are empty because a value was missing${op === "/" ? " or the divisor was 0" : ""}.` : "";
    onApply(next, `Added the column ${added}.${blankNote}`);
  };

  return (
    <Dialog title="New column from two columns" open={open} onClose={onClose}>
      {numeric.length < 1 ? (
        <>
          <Callout tone="warn">The worksheet needs at least one number column.</Callout>
          <div className="dialog__actions"><Button onClick={onClose}>Close</Button></div>
        </>
      ) : (
        <form onSubmit={submit} className="form-stack">
          <div className="form-grid form-grid--3">
            <SelectField label="First column" value={a} onChange={(e) => setA(e.target.value)}>{numeric.map((n) => <option key={n}>{n}</option>)}</SelectField>
            <SelectField label="Operation" value={op} onChange={(e) => setOp(e.target.value as Operation)}>{OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectField>
            <SelectField label="Second column" value={b} onChange={(e) => setB(e.target.value)}>{numeric.map((n) => <option key={n}>{n}</option>)}</SelectField>
          </div>
          <TextField label="New column name" placeholder={a && b ? `e.g. ${a}_Rate` : ""} value={name} onChange={(e) => setName(e.target.value)} />
          {error && <Callout tone="error">{error}</Callout>}
          <div className="dialog__actions">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" type="submit">Add column</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog title="Using Lean Studio" open={open} onClose={onClose}>
      <div className="help">
        <h3>Keyboard</h3>
        <dl className="shortcuts">
          <dt><kbd>Ctrl</kbd> + <kbd>S</kbd></dt><dd>Save the project</dd>
          <dt><kbd>Ctrl</kbd> + <kbd>Enter</kbd></dt><dd>Run the open tool</dd>
          <dt><kbd>Ctrl</kbd> + <kbd>K</kbd></dt><dd>Search all tools</dd>
          <dt><kbd>Enter</kbd> / <kbd>Tab</kbd></dt><dd>In the worksheet: save the cell and move down or right</dd>
        </dl>
        <h3>How results are kept</h3>
        <p>Run a tool, then choose Save to keep the result as evidence for the current phase. If you later edit a column a saved result used, the result is marked Needs rerun.</p>
        <h3>Where your work is stored</h3>
        <p>Projects are saved in this browser only. Use File › Export project file to back up a project or move it to another computer.</p>
        <h3>Calculations</h3>
        <p>Every calculation runs on this computer. Project data leaves it only if you connect the AI agents to an online model. Methods follow standard references: quartiles use the (n+1)p rule, control chart sigma comes from the average moving range or subgroup ranges, and capability uses MR-bar / d2 for within sigma.</p>
      </div>
      <div className="dialog__actions"><Button variant="primary" onClick={onClose}>Close</Button></div>
    </Dialog>
  );
}
