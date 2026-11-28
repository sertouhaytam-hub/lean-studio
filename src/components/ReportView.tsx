/**
 * Draws any Report in the order the design calls for: key numbers first, then
 * the charts and a plain-language reading, then the full tables and notes.
 */
import { Chart } from "./charts/Charts";
import type { Report } from "../tools/types";
import { svgDataUrl } from "../visual/export";

/** A formatted number: 7.875, 1,234, −0.42, 6.4%, < 0.001, 3.2e-5, or a dash for "none". */
const NUMBER = /^(?:[<>≤≥]\s?)?[-+−]?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?\s?%?$|^[—–-]$/i;

/** Columns whose cells are all numbers are right-aligned, so the digits line up. */
function numericColumns(columns: string[], rows: string[][]): boolean[] {
  return columns.map((_, j) => j > 0 && rows.length > 0 && rows.every((r) => NUMBER.test(String(r[j] ?? "").trim())) && rows.some((r) => /\d/.test(String(r[j] ?? ""))));
}

export function ReportView({ report }: { report: Report }) {
  return (
    <div className="report">
      {report.stats && report.stats.length > 0 && (
        <dl className="stat-grid">
          {report.stats.map((s) => (
            <div key={s.label} className={`stat${s.tone ? ` stat--${s.tone}` : ""}`}>
              <dt className="stat__label">{s.label}</dt>
              <dd className="stat__value">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {report.figures?.map((f, i) => (
        <figure key={`fig-${i}`} className="chart">
          <img className="chart__img" src={svgDataUrl(f.svg)} alt={f.title} />
          <figcaption className="chart__caption">{f.title}</figcaption>
        </figure>
      ))}
      {report.charts?.map((c, i) => <Chart key={`${c.kind}-${i}`} spec={c} />)}
      {report.reading && <p className="callout callout--info">{report.reading}</p>}
      {report.tables?.map((t, i) => {
        const numeric = numericColumns(t.columns, t.rows);
        return (
          <div key={i} className="table-wrap">
            <table className="table">
              {t.caption && <caption>{t.caption}</caption>}
              <thead>
                <tr>{t.columns.map((c, j) => <th key={j} scope="col" className={numeric[j] ? "num" : undefined}>{c}</th>)}</tr>
              </thead>
              <tbody>
                {t.rows.map((r, j) => (
                  <tr key={j} className={t.highlightRow === j ? "is-top" : undefined}>
                    {r.map((cell, k) => (k === 0 ? <th key={k} scope="row">{cell}</th> : <td key={k} className={numeric[k] ? "num" : undefined}>{cell}</td>))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {report.notes && report.notes.length > 0 && (
        <ul className="notes">
          {report.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </div>
  );
}
