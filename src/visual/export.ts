/**
 * Exports a visual as SVG or PNG. Fonts are embedded so the file looks the same
 * on a computer without them; interactive-only marks (data-export="skip") are
 * left out.
 */
import plex400 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2?url";
import plex600 from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2?url";

const NS = "http://www.w3.org/2000/svg";
let fontCss: Promise<string> | null = null;

async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function embeddedFonts(): Promise<string> {
  if (!fontCss) {
    fontCss = Promise.all([toDataUrl(plex400), toDataUrl(plex600)])
      .then(([regular, semibold]) =>
        [
          `@font-face{font-family:'IBM Plex Sans';font-weight:400;src:url(${regular}) format('woff2')}`,
          // Diagrams ask for 600 and 700; both use the semibold face, as in the app.
          `@font-face{font-family:'IBM Plex Sans';font-weight:600 700;src:url(${semibold}) format('woff2')}`,
        ].join(""),
      )
      .catch(() => "");
  }
  return fontCss;
}

/** Standalone SVG markup of the whole drawing (not just the zoomed view). */
export async function svgMarkup(svg: SVGSVGElement, size: { w: number; h: number }, title: string, withFonts = true): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", NS);
  clone.setAttribute("viewBox", `0 0 ${size.w} ${size.h}`);
  clone.setAttribute("width", String(Math.round(size.w)));
  clone.setAttribute("height", String(Math.round(size.h)));
  clone.removeAttribute("class");
  clone.removeAttribute("style");
  clone.removeAttribute("role");
  clone.querySelectorAll("[data-export='skip']").forEach((el) => el.remove());
  clone.querySelectorAll("[tabindex]").forEach((el) => el.removeAttribute("tabindex"));
  const titleEl = document.createElementNS(NS, "title");
  titleEl.textContent = title;
  clone.insertBefore(titleEl, clone.firstChild);
  if (withFonts) {
    const css = await embeddedFonts();
    if (css) {
      const style = document.createElementNS(NS, "style");
      style.textContent = css;
      clone.insertBefore(style, clone.firstChild);
    }
  }
  return new XMLSerializer().serializeToString(clone);
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportSvg(svg: SVGSVGElement, size: { w: number; h: number }, title: string, fileName: string): Promise<void> {
  download(new Blob([await svgMarkup(svg, size, title)], { type: "image/svg+xml" }), `${fileName}.svg`);
}

export async function exportPng(svg: SVGSVGElement, size: { w: number; h: number }, title: string, fileName: string, scale = 2): Promise<void> {
  const markup = await svgMarkup(svg, size, title);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(size.w * scale);
    canvas.height = Math.round(size.h * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot draw images.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The PNG could not be created.");
    download(blob, `${fileName}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Data URL for showing a saved SVG snapshot safely in an <img> (scripts never run there). */
export function svgDataUrl(markup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}
