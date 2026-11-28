import { KeyboardEvent, RefObject, useEffect, useRef, useState } from "react";
import type { View } from "../project/types";
import { IconChevronDown, IconSearch, IconSparkle } from "./icons";

export type MenuItem = { label: string; onSelect: () => void; disabled?: boolean; shortcut?: string } | "separator";

function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    root.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    const list = [...(root.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? [])];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="menu" ref={root} onKeyDown={onKey}>
      <button ref={button} type="button" className="menu__button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
        <IconChevronDown size={14} />
      </button>
      {open && (
        <div className="menu__list" role="menu" aria-label={label}>
          {items.map((item, i) =>
            item === "separator" ? (
              <div key={i} className="menu__sep" role="separator" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className="menu__item"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <span>{item.label}</span>
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

interface Props {
  menus: { label: string; items: MenuItem[] }[];
  query: string;
  onQuery: (q: string) => void;
  searchRef: RefObject<HTMLInputElement>;
  view: View;
  onView: (v: View) => void;
  copilotOpen: boolean;
  /** The current phase agent's name, for the button's tooltip. */
  copilotLabel: string;
  /** An agent is answering, even with the drawer closed. */
  copilotWorking?: boolean;
  onCopilot: () => void;
}

export function MenuBar({ menus, query, onQuery, searchRef, view, onView, copilotOpen, copilotLabel, copilotWorking, onCopilot }: Props) {
  return (
    <div className="menubar">
      {menus.map((m) => <Menu key={m.label} label={m.label} items={m.items} />)}
      <span className="toolbar-sep" aria-hidden="true" />
      <div className="viewswitch" role="group" aria-label="View">
        <button type="button" className={`viewswitch__btn${view === "workbench" ? " is-on" : ""}`} aria-pressed={view === "workbench"} onClick={() => onView("workbench")}>Workbench</button>
        <button type="button" className={`viewswitch__btn${view === "visual" ? " is-on" : ""}`} aria-pressed={view === "visual"} onClick={() => onView("visual")}>Visual tools</button>
      </div>
      <span className="spacer" />
      <label className="search">
        <span className="sr-only">{view === "visual" ? "Search visual tools" : "Search all tools"}</span>
        <IconSearch className="search__icon" />
        <input
          ref={searchRef}
          type="search"
          className="search__input"
          value={query}
          placeholder={view === "visual" ? "Search visual tools" : "Search tools"}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onQuery("")}
        />
        <span className="search__keys" aria-hidden="true"><kbd>Ctrl</kbd><kbd>K</kbd></span>
      </label>
      <button type="button" className={`copilot-btn${copilotOpen ? " is-on" : ""}`} aria-expanded={copilotOpen} aria-controls="copilot-drawer" title={`${copilotLabel} and the DMAIC Lead`} onClick={onCopilot}>
        <IconSparkle />
        AI agents
        {copilotWorking && <span className="copilot-btn__dot"><span className="sr-only">(working)</span></span>}
      </button>
    </div>
  );
}
