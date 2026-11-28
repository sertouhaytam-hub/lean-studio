/**
 * Builds a standalone HTML report (charts included as SVG) that opens in any
 * browser and prints cleanly. Uses the same ReportView as the app.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportView } from "../components/ReportView";
import { PHASES } from "../tools/catalog";
import type { PhaseKey } from "../tools/types";
import type { Project } from "../project/types";
import { changedColumns } from "../project/staleness";
import { dateTimeLabel } from "./format";

const CSS = `
body{margin:0;background:#fff;color:#111A2E;font:14px/1.5 'IBM Plex Sans','Segoe UI',system-ui,-apple-system,sans-serif}
main{max-width:900px;margin:0 auto;padding:40px 32px 64px}
h1,h2,h3{font-weight:600;margin:0}
h1{font-size:26px;letter-spacing:-.01em}h2{font-size:19px;margin-top:36px;padding-top:16px;border-top:2px solid #0E1C3A}
h3{font-size:15px;margin-top:22px}.meta{color:#5D6878}
.evidence{border:1px solid #DADFE6;border-radius:8px;padding:16px 18px;margin-top:12px;break-inside:avoid}
.headline{color:#3E4A5C;margin:2px 0 10px}.stale{color:#92400E;font-weight:600}
.stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));border:1px solid #E5E9EE;border-radius:8px;overflow:hidden;margin:0 0 12px}
.stat{margin:0;padding:10px 14px;box-shadow:-1px 0 0 #E5E9EE,0 -1px 0 #E5E9EE}.stat__label{font-size:12px;color:#5D6878}.stat__value{margin:0;font-size:17px;font-weight:500;font-variant-numeric:tabular-nums}
.chart{margin:12px 0}.chart__svg{width:100%;height:auto}.chart__caption{font-size:13px;font-weight:600}.chart__img{width:100%;height:auto;border:1px solid #E5E9EE;border-radius:6px}
.callout{background:#F8F9FB;border-left:3px solid #C6CDD7;padding:10px 12px}
table{width:100%;border-collapse:collapse;margin:8px 0;font-size:13px;font-variant-numeric:tabular-nums}caption{text-align:left;font-size:12.5px;font-weight:600;padding-bottom:4px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #EEF1F4;vertical-align:top}thead th{color:#5D6878;font-size:12px;font-weight:500;border-bottom:1px solid #DADFE6}
tbody th{font-weight:500}th.num,td.num{text-align:right}.notes{color:#5D6878;font-size:12.5px;padding-left:18px}
.gates{list-style:none;padding:0}.gates li::before{content:'☐ ';}.gates li.done::before{content:'☑ ';}
@media print{main{padding:0}.evidence{border-color:#bbb}}
`;

function escape(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function buildReportHtml(project: Project, phases: PhaseKey[]): string {
  const generated = dateTimeLabel(new Date().toISOString());
  const title = phases.length === 1 ? `${PHASES[phases[0]].name} phase report` : "Project report";
  const sections = phases.map((k) => {
    const info = PHASES[k];
    const items = project.evidence.filter((e) => e.phase === k);
    const gates = info.gates.map((g, i) => `<li class="${project.gates[`${k}:${i}`] ? "done" : ""}">${escape(g)}</li>`).join("");
    const body = items.length
      ? items.map((e) => {
          const stale = changedColumns(project.dataset, e.versions);
          return `<section class="evidence"><h3>${escape(e.tool)}</h3><p class="headline">${escape(e.note)}. Saved ${escape(dateTimeLabel(e.savedAt))}.</p>${
            stale.length ? `<p class="stale">Needs rerun: ${escape(stale.join(", "))} changed after this was saved.</p>` : ""
          }${renderToStaticMarkup(createElement(ReportView, { report: e.report }))}</section>`;
        }).join("")
      : `<p class="meta">Nothing saved to this phase yet.</p>`;
    return `<h2>${escape(info.name)}</h2><p class="meta">${escape(info.purpose)}. Deliverable: ${escape(info.deliverable)}</p><h3>Tollgate</h3><ul class="gates">${gates}</ul>${body}`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(project.name)}: ${title}</title><style>${CSS}</style></head><body><main><h1>${escape(project.name)}</h1><p class="meta">${title}, generated ${escape(generated)}${project.dataset ? `. Data: ${escape(project.dataset.name)}` : ""}</p>${sections.join("")}</main></body></html>`;
}

export function downloadFile(fileName: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileName(name: string): string {
  return name.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "project";
}
