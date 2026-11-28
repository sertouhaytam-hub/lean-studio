import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./styles/app.css";
import "./styles/visual.css";
import { App } from "./App";
import { loadWorkspace, saveProject } from "./project/storage";
import { exampleProjects } from "./project/seed";
import type { Workspace } from "./project/types";

/**
 * Loads saved projects, or on first launch creates and saves the two example
 * projects. Runs once, outside React, so development double-renders cannot
 * seed twice.
 */
function initialWorkspace(): Workspace {
  const loaded = loadWorkspace();
  if (loaded) {
    return {
      projects: loaded.projects,
      activeId: loaded.activeId,
      notice: loaded.skipped ? { text: `${loaded.skipped} saved project${loaded.skipped === 1 ? "" : "s"} could not be read and ${loaded.skipped === 1 ? "was" : "were"} skipped.`, tone: "error" } : null,
    };
  }
  const projects = exampleProjects();
  const ids = projects.map((p) => p.id);
  const saved = projects.map((p) => {
    const outcome = saveProject(p, ids, ids[0]);
    return outcome.ok ? { ...p, dirty: false, savedAt: outcome.at } : { ...p, dirty: true };
  });
  return { projects: saved, activeId: saved[0].id, notice: null };
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App initial={initialWorkspace()} />
  </StrictMode>,
);
