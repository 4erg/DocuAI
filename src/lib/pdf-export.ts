import type { jsPDF as JsPDF } from "jspdf";
import type { AnalysisResponse, Insight } from "@/types/analysis";
import { FILE_TYPE_LABEL, formatBytes } from "./formats";
import { MODE_INFO } from "./modes";

/**
 * Generación directa de PDF (sin diálogo de impresión) con jsPDF.
 * - buildAnalysisPdf: maqueta el informe; funciona en navegador y en Node (tests).
 * - downloadAnalysisPdf: captura los gráficos visibles como imágenes y descarga el archivo.
 * jsPDF se carga de forma diferida para no aumentar la carga inicial de la página.
 */

/** Paleta categórica (misma que la interfaz), en hex para el PDF. */
export const PDF_SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

const BLUE = "#2563eb";
const TEXT = "#1e293b";
const MUTED = "#64748b";
const BORDER = "#e2e8f0";
const SOFT_BLUE = "#eef4ff";

const INSIGHT_LABEL: Record<Insight["type"], { label: string; color: string }> = {
  positive: { label: "Positivo", color: "#047857" },
  negative: { label: "Negativo", color: "#b91c1c" },
  warning: { label: "Atención", color: "#b45309" },
  neutral: { label: "Neutral", color: "#475569" },
};

const PRIORITY_COLOR = { alta: "#b91c1c", media: "#b45309", baja: "#475569" } as const;

/** Las fuentes estándar de PDF usan Latin-1: se sustituyen caracteres fuera de ese rango. */
export function pdfSafe(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[•●▪‣]/g, "-")
    .replace(/€/g, "EUR")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/[→⇒]/g, "->")
    .replace(/≈/g, "~")
    .replace(/[   ]/g, " ")
    .normalize("NFC")
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa1-\xff]/g, "");
}

export type ChartImages = Record<string, { dataUrl: string; width: number; height: number }>;

export async function buildAnalysisPdf(r: AnalysisResponse, images: ChartImages = {}): Promise<JsPDF> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const a = r.analysis;
  const d = r.document;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  const CW = W - M * 2;
  const BOTTOM = H - 54;
  let y = M;

  doc.setProperties({ title: pdfSafe(a.title), subject: "Análisis de documento", creator: "DocuAI" });

  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      y = M;
    }
  };

  const font = (size: number, style: "normal" | "bold" = "normal", color = TEXT) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color);
  };

  const lines = (s: string, width: number) => doc.splitTextToSize(pdfSafe(s), width) as string[];

  const paragraph = (s: string, opts: { size?: number; style?: "normal" | "bold"; color?: string; x?: number; width?: number; gap?: number } = {}) => {
    const size = opts.size ?? 10;
    const lh = size * 1.45;
    const x = opts.x ?? M;
    font(size, opts.style ?? "normal", opts.color ?? TEXT);
    for (const line of lines(s, opts.width ?? CW - (x - M))) {
      ensure(lh);
      doc.text(line, x, y + size);
      y += lh;
    }
    y += opts.gap ?? 4;
  };

  const heading = (title: string) => {
    ensure(60);
    y += 14;
    doc.setFillColor(BLUE);
    doc.roundedRect(M, y + 1, 4, 14, 1.5, 1.5, "F");
    font(13, "bold");
    doc.text(pdfSafe(title), M + 12, y + 12);
    y += 22;
    doc.setDrawColor(BORDER);
    doc.setLineWidth(0.6);
    doc.line(M, y, M + CW, y);
    y += 10;
  };

  const bulletList = (items: string[], numbered = false) => {
    items.forEach((item, i) => {
      font(10);
      const ls = lines(item, CW - 20);
      ensure(14.5 * Math.min(ls.length, 2));
      if (numbered) {
        doc.setFillColor(BLUE);
        doc.circle(M + 6, y + 6.5, 6, "F");
        font(7.5, "bold", "#ffffff");
        doc.text(String(i + 1), M + 6, y + 9, { align: "center" });
      } else {
        doc.setFillColor(BLUE);
        doc.circle(M + 5, y + 6.5, 1.8, "F");
      }
      font(10);
      ls.forEach((l) => {
        ensure(14.5);
        doc.text(l, M + 20, y + 10);
        y += 14.5;
      });
      y += 3;
    });
  };

  // ---------------------------------------------------------------- Portada
  doc.setFillColor(BLUE);
  doc.rect(0, 0, W, 6, "F");
  font(9, "bold", BLUE);
  doc.text("DocuAI", M, y + 4);
  font(9, "normal", MUTED);
  doc.text("  ·  Analizador inteligente de documentos", M + doc.getTextWidth("DocuAI") + 2, y + 4);
  y += 22;

  const chip = `${MODE_INFO[r.meta.mode]?.label ?? "Análisis"}  ·  ${a.documentType}`;
  font(9, "bold", BLUE);
  doc.text(pdfSafe(chip).toUpperCase(), M, y + 8);
  y += 16;
  paragraph(a.title, { size: 20, style: "bold", gap: 2 });
  if (a.topic) paragraph(`Tema central: ${a.topic}`, { size: 10, color: MUTED, gap: 2 });
  const extent = d.pages ? `${d.pages} página(s)` : d.slides ? `${d.slides} diapositiva(s)` : d.sheets?.length ? `${d.sheets.length} hoja(s)` : "";
  paragraph(
    [d.fileName, `${FILE_TYPE_LABEL[d.fileType]} · ${formatBytes(d.sizeBytes)}`, extent, new Date(r.meta.generatedAt).toLocaleString("es")]
      .filter(Boolean)
      .join("  ·  "),
    { size: 8.5, color: MUTED, gap: 8 },
  );
  if (r.meta.mock) paragraph("SIMULADO: generado sin inteligencia artificial.", { size: 9, style: "bold", color: "#b45309" });
  if (!a.informationSufficient) paragraph("La información disponible es insuficiente para un análisis completo.", { size: 9, color: "#b45309" });

  // ---------------------------------------------------------------- Resumen
  heading(r.meta.mode === "executive" ? "Resumen ejecutivo" : "Resumen");
  {
    font(10.5, "bold");
    const ls = lines(a.executiveSummary, CW - 28);
    const boxH = ls.length * 15 + 18;
    ensure(Math.min(boxH, 200));
    if (y + boxH <= BOTTOM) {
      doc.setFillColor(SOFT_BLUE);
      doc.roundedRect(M, y, CW, boxH, 4, 4, "F");
      doc.setFillColor(BLUE);
      doc.rect(M, y, 3, boxH, "F");
      let ty = y + 9;
      ls.forEach((l) => {
        doc.text(l, M + 16, ty + 10.5);
        ty += 15;
      });
      y += boxH + 10;
    } else {
      paragraph(a.executiveSummary, { size: 10.5, style: "bold" });
    }
  }
  if (a.summary) a.summary.split(/\n+/).forEach((p) => paragraph(p, { size: 10, color: "#334155", gap: 6 }));

  if (a.keyPoints.length) {
    heading("Puntos clave");
    bulletList(a.keyPoints, true);
  }

  // ---------------------------------------------------------------- Tareas
  if (a.actionItems.length) {
    heading("Tareas y acciones");
    for (const t of a.actionItems) {
      font(10);
      const ls = lines(t.task, CW - 22);
      ensure(ls.length * 14 + 18);
      doc.setDrawColor("#93b4f5");
      doc.setLineWidth(1);
      doc.roundedRect(M, y + 2, 10, 10, 2, 2, "S");
      ls.forEach((l) => {
        doc.text(l, M + 20, y + 10);
        y += 14;
      });
      const meta = [t.owner ? `Responsable: ${t.owner}` : "", t.deadline ? `Plazo: ${t.deadline}` : "", t.source ?? ""].filter(Boolean).join("   ·   ");
      font(8.5, "bold", PRIORITY_COLOR[t.priority]);
      const pr = `Prioridad ${t.priority}`;
      doc.text(pr, M + 20, y + 8);
      if (meta) {
        font(8.5, "normal", MUTED);
        doc.text(pdfSafe(`   ·   ${meta}`), M + 20 + doc.getTextWidth(pr), y + 8, { maxWidth: CW - 30 - doc.getTextWidth(pr) });
      }
      y += 18;
    }
  }

  // ---------------------------------------------------------------- Indicadores
  if (a.metrics.length) {
    heading("Indicadores");
    const gap = 10;
    const colW = (CW - gap) / 2;
    for (let i = 0; i < a.metrics.length; i += 2) {
      const pair = a.metrics.slice(i, i + 2);
      const heights = pair.map((m) => {
        font(8.5);
        return 50 + lines(m.description, colW - 20).length * 11 + (m.source || !m.verified ? 12 : 0);
      });
      const h = Math.max(...heights);
      ensure(h + gap);
      pair.forEach((m, j) => {
        const x = M + j * (colW + gap);
        doc.setDrawColor(BORDER);
        doc.setFillColor("#f8fafc");
        doc.setLineWidth(0.8);
        doc.roundedRect(x, y, colW, h, 5, 5, "FD");
        font(8.5, "normal", MUTED);
        doc.text(lines(m.label, colW - 20)[0] ?? "", x + 10, y + 16);
        font(17, "bold");
        doc.text(lines(m.formattedValue, colW - 20)[0] ?? "", x + 10, y + 38);
        font(8.5, "normal", MUTED);
        let ty = y + 52;
        lines(m.description, colW - 20).forEach((l) => {
          doc.text(l, x + 10, ty);
          ty += 11;
        });
        const tags = [m.source ?? "", m.verified ? "" : "VERIFICAR"].filter(Boolean).join("  ·  ");
        if (tags) {
          font(7.5, "bold", m.verified ? MUTED : "#b45309");
          doc.text(pdfSafe(tags), x + 10, ty + 2);
        }
      });
      y += h + gap;
    }
  }

  // ---------------------------------------------------------------- Gráficos
  if (a.charts.length) {
    // Evita dejar el título de la sección solo al final de la página.
    ensure(Object.keys(images).length ? 320 : 140);
    heading("Gráficos");
    for (const c of a.charts) {
      const img = images[c.id];
      const imgH = img ? Math.min(240, (CW * img.height) / img.width) : 0;
      ensure(30 + imgH + 40);
      paragraph(c.title, { size: 11, style: "bold", gap: 0 });
      if (c.description) paragraph(c.description, { size: 8.5, color: MUTED, gap: 2 });
      if (img) {
        const imgW = (imgH * img.width) / img.height;
        doc.addImage(img.dataUrl, "PNG", M + (CW - imgW) / 2, y + 4, imgW, imgH);
        y += imgH + 10;
        // Leyenda (en la interfaz es HTML y no forma parte de la imagen)
        const legend = c.type === "pie" ? c.data.map((row) => String(row[c.xKey] ?? "")) : c.series.map((s) => s.label);
        if (legend.length > 1) {
          let lx = M;
          font(8.5, "normal", TEXT);
          legend.slice(0, 12).forEach((label, i) => {
            const text = pdfSafe(label);
            const w = doc.getTextWidth(text) + 22;
            if (lx + w > M + CW) {
              lx = M;
              y += 13;
            }
            doc.setFillColor(PDF_SERIES_COLORS[i % PDF_SERIES_COLORS.length]);
            doc.rect(lx, y + 1, 8, 8, "F");
            doc.text(text, lx + 12, y + 8.5);
            lx += w;
          });
          y += 16;
        }
      } else {
        // Sin imagen: tabla de datos
        const cols = [c.xKey, ...c.series.map((s) => s.key)];
        const headers = ["Categoría", ...c.series.map((s) => s.label)];
        const colW = CW / cols.length;
        const row = (cells: string[], bold = false) => {
          ensure(15);
          font(8.5, bold ? "bold" : "normal", bold ? MUTED : TEXT);
          cells.forEach((cell, i) => doc.text(lines(cell, colW - 8)[0] ?? "", M + i * colW + 4, y + 10));
          y += 15;
          doc.setDrawColor(BORDER);
          doc.line(M, y, M + CW, y);
        };
        row(headers, true);
        c.data.forEach((dr) => row(cols.map((k) => (typeof dr[k] === "number" ? (dr[k] as number).toLocaleString("es-PE") : String(dr[k] ?? "")))));
        y += 6;
      }
      paragraph(`Fuente: ${c.source ?? "Documento"} · ${c.origin === "backend" ? "datos calculados a partir del documento" : "cifras citadas en el documento"}`, {
        size: 7.5,
        color: MUTED,
        gap: 12,
      });
    }
  }

  // ---------------------------------------------------------------- Insights
  if (a.insights.length || a.findings.length) {
    heading("Insights y hallazgos");
    const block = (tag: string, tagColor: string, title: string, desc: string, source: string | null) => {
      font(9.5);
      const ls = lines(desc + (source ? `  (${source})` : ""), CW - 16);
      ensure(32 + Math.min(ls.length, 3) * 13);
      font(7.5, "bold", tagColor);
      doc.text(pdfSafe(tag.toUpperCase()), M, y + 8);
      y += 12;
      paragraph(title, { size: 10.5, style: "bold", gap: 1 });
      font(9.5, "normal", "#475569");
      ls.forEach((l) => {
        ensure(13);
        doc.text(l, M, y + 9.5);
        y += 13;
      });
      y += 10;
    };
    a.insights.forEach((i) => block(INSIGHT_LABEL[i.type].label, INSIGHT_LABEL[i.type].color, i.title, i.description, i.source));
    a.findings.forEach((f) => block(f.nature === "hecho" ? "Hallazgo · Hecho" : "Hallazgo · Interpretación", BLUE, f.title, f.description, f.source));
  }

  if (a.conclusions.length) {
    heading(r.meta.mode === "executive" ? "Recomendaciones" : "Conclusiones");
    bulletList(a.conclusions);
  }

  if (a.limitations.length) {
    heading("Limitaciones del análisis");
    font(9, "normal", MUTED);
    a.limitations.forEach((l) => paragraph(`- ${l}`, { size: 9, color: MUTED, gap: 2 }));
  }

  // ---------------------------------------------------------------- Pie de página
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(BORDER);
    doc.setLineWidth(0.6);
    doc.line(M, H - 36, W - M, H - 36);
    font(7.5, "normal", MUTED);
    const left = pdfSafe(`DocuAI · Modelo: ${r.meta.mock ? "simulado" : r.meta.model} · Generado por IA: verifique la información antes de tomar decisiones.`);
    doc.text(left, M, H - 24, { maxWidth: CW - 70 });
    doc.text(`Página ${p} de ${pages}`, W - M, H - 24, { align: "right" });
  }

  return doc;
}

// ---------------------------------------------------------------------------
// Navegador: captura de gráficos y descarga
// ---------------------------------------------------------------------------

const STYLE_PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "fill-opacity", "stroke-opacity", "font-size", "font-family", "font-weight", "text-anchor"];

/** Convierte el SVG de Recharts en PNG, resolviendo variables CSS en estilos en línea. */
async function svgToPng(svg: SVGSVGElement, scale = 2): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = [svg, ...svg.querySelectorAll("*")];
  const dst = [clone, ...clone.querySelectorAll("*")];
  // El PDF siempre es claro: se resuelven los colores con el tema claro aunque la página esté en oscuro.
  // Es síncrono, así que el navegador no llega a pintar el cambio.
  const hadLight = svg.classList.contains("theme-light");
  svg.classList.add("theme-light");
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const target = dst[i] as Element;
    STYLE_PROPS.forEach((p) => {
      const v = cs.getPropertyValue(p);
      if (v) target.setAttribute(p, v);
    });
  });
  if (!hadLight) svg.classList.remove("theme-light");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(rect.width));
  clone.setAttribute("height", String(rect.height));
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("svg"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(rect.width * scale);
    canvas.height = Math.round(rect.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL("image/png"), width: rect.width, height: rect.height };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function area(el: Element): number {
  const r = el.getBoundingClientRect();
  return r.width * r.height;
}

export async function downloadAnalysisPdf(r: AnalysisResponse, fileName: string): Promise<void> {
  const images: ChartImages = {};
  for (const c of r.analysis.charts) {
    // El SVG principal del gráfico (no los iconos de la leyenda, que también usan .recharts-surface).
    const candidates = [...document.querySelectorAll<SVGSVGElement>(`[data-chart-id="${CSS.escape(c.id)}"] svg.recharts-surface`)];
    const svg = candidates.sort((x, y) => area(y) - area(x))[0];
    if (svg) {
      const png = await svgToPng(svg);
      if (png) images[c.id] = png;
    }
  }
  const doc = await buildAnalysisPdf(r, images);
  doc.save(fileName);
}
