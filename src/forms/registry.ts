import { charterForm, sipocForm } from "./DefineForms";
import { fishboneForm, fiveWhysForm } from "./AnalyzeForms";
import { controlPlanForm, fmeaForm, solutionForm } from "./TableForms";
import { doeForm, reportForm, rulesForm, splitForm } from "./ImproveControlForms";
import type { FormDef } from "./types";

const FORMS: FormDef<unknown>[] = [
  charterForm, sipocForm, fishboneForm, fiveWhysForm, fmeaForm, solutionForm, controlPlanForm, doeForm, rulesForm, splitForm, reportForm,
] as FormDef<unknown>[];

export function getForm(id: string): FormDef<unknown> | undefined {
  return FORMS.find((f) => f.id === id);
}
