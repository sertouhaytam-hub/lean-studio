import type { Dispatch, FC } from "react";
import type { Action } from "../project/reducer";
import type { Project } from "../project/types";
import type { Report } from "../tools/types";

export interface FormProps<T> {
  value: T;
  onChange: (value: T) => void;
  project: Project;
  dispatch: Dispatch<Action>;
}

export interface FormDef<T> {
  id: string;
  /** Starting value for a project that has none yet. */
  initial: (project: Project) => T;
  Component: FC<FormProps<T>>;
  /** Snapshot saved as phase evidence. Throw a StatsError when there is nothing worth saving yet. */
  summarize: (value: T, project: Project) => Report;
  /** Forms that only change settings or data (rules, split) are not saved as evidence. */
  savable?: boolean;
}
