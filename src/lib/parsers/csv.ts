import { decodeText } from "../validation";
import type { CellValue, ExtractedDocument, ParserLimits } from "./types";

const DELIMITERS = [",", ";", "\t", "|"];

/** Detecta el delimitador más consistente en las primeras líneas. */
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ",";
  let bestScore = -1;
  for (const d of DELIMITERS) {
    const counts = lines.map((l) => splitCsvLine(l, d).length);
    if (counts.length === 0) continue;
    const first = counts[0];
    if (first < 2) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 100 + first;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function splitCsvLine(line: string, d: string): string[] {
  return parseCsv(line, d, 1)[0] ?? [];
}

/** Parser CSV con soporte de comillas (RFC 4180) y saltos de línea dentro de campos. */
export function parseCsv(text: string, delimiter: string, maxRows = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") inQuotes = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      if (rows.length >= maxRows) return rows;
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.some((v) => v.trim() !== "")) rows.push(row);
  }
  return rows;
}

export function parseCsvFile(buf: Buffer, limits: ParserLimits): ExtractedDocument {
  const text = decodeText(buf);
  const delimiter = detectDelimiter(text);
  const all = parseCsv(text, delimiter, limits.maxRowsPerSheet + 2);
  const warnings: string[] = [];
  if (all.length === 0) {
    return { fileType: "csv", sections: [], tables: [], warnings, truncated: false };
  }
  const width = Math.max(...all.slice(0, 50).map((r) => r.length));
  const headers = padRow(all[0], width).map((h, i) => h.trim() || `Columna ${i + 1}`);
  let body = all.slice(1);
  let truncated = false;
  if (body.length > limits.maxRowsPerSheet) {
    body = body.slice(0, limits.maxRowsPerSheet);
    truncated = true;
    warnings.push(`El CSV se truncó a ${limits.maxRowsPerSheet.toLocaleString("es")} filas.`);
  }
  const rows: CellValue[][] = body.map((r) => padRow(r, width).map((v) => (v.trim() === "" ? null : v.trim())));
  return {
    fileType: "csv",
    sections: [],
    tables: [{ name: "CSV", source: "Archivo CSV", headers, rows, totalRows: body.length }],
    sheets: ["CSV"],
    warnings,
    truncated,
  };
}

function padRow(r: string[], width: number): string[] {
  const out = r.slice(0, width);
  while (out.length < width) out.push("");
  return out;
}
