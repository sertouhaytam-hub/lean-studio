/**
 * Phase colours. `color` is each phase's signature colour for fills, borders,
 * icons and chart accents. Amber and emerald are too light for small text on
 * white, so every phase also has an `ink` shade that passes 4.5:1 for text and
 * for white text on a filled button.
 */
import type { CSSProperties } from "react";
import type { PhaseKey } from "../tools/types";

export interface PhaseTheme {
  key: PhaseKey;
  color: string;
  ink: string;
  hover: string;
  tint: string;
  soft: string;
}

export const PHASE_THEME: Record<PhaseKey, PhaseTheme> = {
  D: { key: "D", color: "#2563EB", ink: "#1D4ED8", hover: "#1E40AF", tint: "#EFF4FF", soft: "#DBE6FE" },
  M: { key: "M", color: "#059669", ink: "#047857", hover: "#065F46", tint: "#ECFDF5", soft: "#C8F1DE" },
  A: { key: "A", color: "#D97706", ink: "#B45309", hover: "#92400E", tint: "#FFF8EB", soft: "#FDE8C2" },
  I: { key: "I", color: "#7C3AED", ink: "#6D28D9", hover: "#5B21B6", tint: "#F5F0FF", soft: "#E5DAFE" },
  C: { key: "C", color: "#E11D48", ink: "#BE123C", hover: "#9F1239", tint: "#FFF1F3", soft: "#FCD8E0" },
};

/** Status colours used inside every chart and diagram. Fills for shapes, ink for text. */
export const STATUS = {
  good: "#15803D",
  goodFill: "#16A34A",
  goodTint: "#F0FDF4",
  warn: "#B45309",
  warnFill: "#F59E0B",
  warnTint: "#FFFBEB",
  bad: "#B91C1C",
  badFill: "#DC2626",
  badTint: "#FEF2F2",
} as const;

/** CSS custom properties that re-colour the interface for the current phase. */
export function phaseStyle(phase: PhaseKey): CSSProperties {
  const t = PHASE_THEME[phase];
  return {
    "--accent": t.ink,
    "--accent-hover": t.hover,
    "--accent-tint": t.tint,
    "--accent-select": t.soft,
    "--phase": t.color,
  } as CSSProperties;
}
