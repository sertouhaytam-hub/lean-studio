/**
 * The live renderer: zoom (buttons or Ctrl + scroll), drag-to-pan on the
 * background, hover and focus tooltips, and SVG/PNG export.
 */
import { ReactNode, RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TipApi } from "../../components/charts/scale";
import type { PhaseTheme } from "../../theme/phases";
import { exportPng, exportSvg } from "../export";
import type { VisualDef, VisualState } from "../types";

interface Props {
  def: VisualDef;
  state: VisualState;
  setState: (s: VisualState) => void;
  theme: PhaseTheme;
  svgRef: RefObject<SVGSVGElement>;
  fileName: string;
  onError: (message: string) => void;
  rules: boolean[];
}

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function VisualCanvas({ def, state, setState, theme, svgRef, fileName, onError, rules }: Props) {
  const size = def.size(state);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: size.w, h: size.h });
  const [tipState, setTipState] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pan = useRef<{ x: number; y: number; view: View } | null>(null);

  // Fit the drawing whenever the tool or its size changes.
  useEffect(() => setView({ x: 0, y: 0, w: size.w, h: size.h }), [def.id, size.w, size.h]);

  const zoom = size.w / view.w;

  const zoomBy = useCallback(
    (factor: number, center?: { x: number; y: number }) => {
      setView((v) => {
        const w = Math.min(size.w * 1.5, Math.max(size.w / 8, v.w / factor));
        const h = (w * size.h) / size.w;
        const cx = center?.x ?? v.x + v.w / 2;
        const cy = center?.y ?? v.y + v.h / 2;
        return { x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w, h };
      });
    },
    [size.w, size.h],
  );

  const toPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, [svgRef]);

  // Ctrl/Cmd + wheel zooms around the pointer. Registered natively so preventDefault works.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, toPoint(e.clientX, e.clientY));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [svgRef, zoomBy, toPoint]);

  const tip: TipApi = useMemo(
    () => ({
      show(at, content) {
        const box = wrapRef.current?.getBoundingClientRect();
        if (!box) return;
        let cx: number;
        let cy: number;
        if ("clientX" in at) {
          cx = at.clientX;
          cy = at.clientY;
        } else {
          const b = at.getBoundingClientRect();
          cx = b.left + b.width / 2;
          cy = b.top;
        }
        setTipState({ x: cx - box.left, y: cy - box.top, content });
      },
      hide() {
        setTipState(null);
      },
    }),
    [],
  );

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || (e.target as Element).getAttribute("data-pan") !== "true") return;
    pan.current = { x: e.clientX, y: e.clientY, view };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = pan.current;
    if (!p) return;
    const scale = p.view.w / e.currentTarget.clientWidth;
    setView({ ...p.view, x: p.view.x - (e.clientX - p.x) * scale, y: p.view.y - (e.clientY - p.y) * scale });
  };
  const endPan = () => {
    pan.current = null;
  };

  const runExport = async (kind: "svg" | "png") => {
    const svg = svgRef.current;
    if (!svg) return;
    setBusy(true);
    try {
      if (kind === "svg") await exportSvg(svg, size, def.name, fileName);
      else await exportPng(svg, size, def.name, fileName);
    } catch (err) {
      onError(err instanceof Error ? `Export failed: ${err.message}` : "Export failed.");
    } finally {
      setBusy(false);
    }
  };

  const Render = def.Render;
  return (
    <div className="vcanvas" ref={wrapRef}>
      <div className="vcanvas__bar" role="toolbar" aria-label="Visual controls">
        <button type="button" className="vbtn" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">−</button>
        <span className="vcanvas__zoom" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <button type="button" className="vbtn" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">+</button>
        <button type="button" className="vbtn vbtn--text" onClick={() => setView({ x: 0, y: 0, w: size.w, h: size.h })}>Fit</button>
        <span className="vcanvas__hint">Ctrl + scroll to zoom. Drag the background to pan.</span>
        <span className="spacer" />
        <button type="button" className="vbtn vbtn--text" disabled={busy} onClick={() => runExport("svg")}>Export SVG</button>
        <button type="button" className="vbtn vbtn--text" disabled={busy} onClick={() => runExport("png")}>Export PNG</button>
      </div>
      <div className="vcanvas__stage">
        <svg
          ref={svgRef}
          className="vcanvas__svg"
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          style={{ aspectRatio: `${size.w} / ${size.h}` }}
          role="group"
          aria-label={`${def.name} diagram`}
          onPointerDownCapture={() => setTipState(null)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onPointerLeave={() => tip.hide()}
        >
          <rect data-pan="true" x={-size.w} y={-size.h} width={size.w * 3} height={size.h * 3} fill="#ffffff" />
          <Render state={state} setState={setState} tip={tip} theme={theme} toPoint={toPoint} rules={rules} />
        </svg>
        {tipState && (
          <div className="vtip" role="tooltip" style={{ left: tipState.x, top: tipState.y }}>
            {tipState.content}
          </div>
        )}
      </div>
    </div>
  );
}
