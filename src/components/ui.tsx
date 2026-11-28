/** Small building blocks shared across the interface. Styles are in src/styles/app.css. */
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useId } from "react";

type ButtonVariant = "primary" | "secondary" | "dashed" | "warn" | "ghost";

export function Button({ variant = "secondary", small, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; small?: boolean }) {
  return <button type="button" className={`btn btn--${variant}${small ? " btn--small" : ""}${className ? ` ${className}` : ""}`} {...rest} />;
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: (id: string) => ReactNode; wide?: boolean }) {
  const id = useId();
  return (
    <div className={`field${wide ? " field--wide" : ""}`}>
      <label className="field__label" htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <span className="field__hint">{hint}</span>}
    </div>
  );
}

export function TextField({ label, hint, wide, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; wide?: boolean }) {
  return <Field label={label} hint={hint} wide={wide}>{(id) => <input id={id} className="input" type="text" {...rest} />}</Field>;
}

export function TextArea({ label, hint, wide, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; wide?: boolean }) {
  return <Field label={label} hint={hint} wide={wide}>{(id) => <textarea id={id} className="input" rows={3} {...rest} />}</Field>;
}

export function SelectField({ label, hint, wide, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; wide?: boolean }) {
  return <Field label={label} hint={hint} wide={wide}>{(id) => <select id={id} className="input" {...rest}>{children}</select>}</Field>;
}

export function Callout({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  return <p className={`callout callout--${tone}`} role={tone === "error" ? "alert" : undefined}>{children}</p>;
}

/** Icon-only remove button with an accessible name. */
export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </button>
  );
}
