import { cellToString } from "./parsers/excel";
import type { ExtractedDocument, ExtractedTable } from "./parsers/types";
import { tableToText } from "./parsers/markup";
import { statsToText, type StatsBundle } from "./statistics";

/** Estimación conservadora de tokens (español ≈ 3.5 caracteres por token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/** Tokens reservados para instrucciones del sistema y esquema. */
const RESERVED_TOKENS = 2500;
const SAMPLE_HEAD_ROWS = 20;
const SAMPLE_TAIL_ROWS = 5;

export interface BuiltContent {
  text: string;
  estimatedTokens: number;
  truncated: boolean;
}

/** Neutraliza intentos de cerrar/abrir el delimitador de datos no confiables. */
export function neutralizeDelimiters(text: string): string {
  return text.replace(/<\s*\/?\s*documento[_\s-]*no[_\s-]*confiable[^>]*>/gi, "[etiqueta eliminada]");
}

function tableSample(t: ExtractedTable): string {
  const rows = t.rows.map((r) => r.map(cellToString));
  let sample: string[][];
  if (rows.length > SAMPLE_HEAD_ROWS + SAMPLE_TAIL_ROWS) {
    sample = [...rows.slice(0, SAMPLE_HEAD_ROWS), t.headers.map(() => "…"), ...rows.slice(-SAMPLE_TAIL_ROWS)];
  } else sample = rows;
  const note = t.totalRows > sample.length ? ` (muestra de ${Math.min(rows.length, SAMPLE_HEAD_ROWS + SAMPLE_TAIL_ROWS)} de ${t.totalRows} filas)` : "";
  return `### ${t.source}${t.source.includes(t.name) ? "" : ` – ${t.name}`}${note}\n${tableToText([t.headers, ...sample], sample.length + 1)}`;
}

export function buildDocumentContent(
  doc: ExtractedDocument,
  stats: StatsBundle | null,
  fileName: string,
  maxInputTokens: number,
): BuiltContent {
  const budgetChars = Math.max(2000, (maxInputTokens - RESERVED_TOKENS) * 3.5);
  let truncated = doc.truncated;

  const header = [
    `Archivo: ${fileName.slice(0, 200)}`,
    `Tipo: ${doc.fileType.toUpperCase()}`,
    doc.pages ? `Páginas: ${doc.pages}` : "",
    doc.slides ? `Diapositivas: ${doc.slides}` : "",
    doc.sheets?.length ? `Hojas: ${doc.sheets.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const parts: string[] = [header];

  if (stats && stats.tables.length) {
    parts.push(`\n# Estadísticas calculadas por el sistema (exactas, usar como fuente de cifras)\n${statsToText(stats)}`);
  }

  // Muestras de tablas: limitadas a ~35% del presupuesto.
  if (doc.tables.length) {
    const tableBudget = budgetChars * 0.35;
    const samples: string[] = [];
    let used = 0;
    for (const t of doc.tables) {
      const s = tableSample(t);
      if (used + s.length > tableBudget) {
        truncated = true;
        break;
      }
      samples.push(s);
      used += s.length;
    }
    if (samples.length) parts.push(`\n# Muestras de tablas\n${samples.join("\n\n")}`);
  }

  // Texto por secciones: si no cabe, se reparte el presupuesto entre todas las secciones
  // para mantener la cobertura de todo el documento.
  const usedSoFar = parts.join("\n").length;
  const textBudget = Math.max(1000, budgetChars - usedSoFar);
  const totalText = doc.sections.reduce((n, s) => n + s.text.length + s.ref.length + 4, 0);
  if (doc.sections.length) {
    let rendered: string[];
    if (totalText <= textBudget) {
      rendered = doc.sections.map((s) => `[${s.ref}]\n${s.text}`);
    } else {
      truncated = true;
      const quota = Math.max(200, Math.floor(textBudget / doc.sections.length) - 20);
      rendered = [];
      let used = 0;
      for (const s of doc.sections) {
        const t = s.text.length > quota ? `${s.text.slice(0, quota)} […]` : s.text;
        const block = `[${s.ref}]\n${t}`;
        if (used + block.length > textBudget) break;
        rendered.push(block);
        used += block.length;
      }
    }
    parts.push(`\n# Contenido\n${rendered.join("\n\n")}`);
  }

  const text = neutralizeDelimiters(parts.join("\n"));
  return { text, estimatedTokens: estimateTokens(text) + RESERVED_TOKENS, truncated };
}
