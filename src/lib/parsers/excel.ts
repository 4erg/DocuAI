import * as XLSX from "xlsx";
import { AppError } from "../errors";
import type { CellValue, ExtractedDocument, ExtractedSection, ExtractedTable, ParserLimits } from "./types";

/**
 * Extrae hojas de cálculo (.xlsx / .xls) con SheetJS.
 * - Conserva valores numéricos, fechas y formatos numéricos (porcentaje/moneda).
 * - Limita hojas y filas leídas (sheetRows) para acotar memoria.
 * - No evalúa fórmulas: usa los valores calculados guardados en el archivo.
 */
export function parseExcel(buf: Buffer, fileType: "xlsx" | "xls", limits: ParserLimits): ExtractedDocument {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, {
      type: "buffer",
      cellDates: true,
      cellNF: true,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      sheetRows: limits.maxRowsPerSheet + 1,
    });
  } catch (err) {
    const msg = String((err as Error)?.message ?? "").toLowerCase();
    if (msg.includes("password") || msg.includes("encrypt")) {
      throw new AppError("ENCRYPTED_FILE", "La hoja de cálculo está protegida con contraseña. Quita la protección e inténtalo nuevamente.");
    }
    throw new AppError("CORRUPT_FILE", "No se pudo leer la hoja de cálculo. El archivo podría estar dañado.");
  }

  const warnings: string[] = [];
  let truncated = false;
  const allSheets = wb.SheetNames;
  const sheetNames = allSheets.slice(0, limits.maxSheets);
  if (allSheets.length > sheetNames.length) {
    truncated = true;
    warnings.push(`Solo se procesaron ${sheetNames.length} de ${allSheets.length} hojas.`);
  }

  const tables: ExtractedTable[] = [];
  const sections: ExtractedSection[] = [];

  for (const name of sheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const fullRange = XLSX.utils.decode_range((ws["!fullref"] as string | undefined) ?? ws["!ref"]);

    const matrix = XLSX.utils.sheet_to_json<CellValue[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });

    // Detecta la fila de encabezados: primera fila con ≥2 celdas no vacías entre las 15 primeras.
    let headerIdx = matrix.findIndex((r, i) => i < 15 && r.filter((c) => c !== null && c !== "").length >= 2);
    if (headerIdx < 0) headerIdx = matrix.findIndex((r) => r.some((c) => c !== null && c !== ""));
    if (headerIdx < 0) continue;

    const width = Math.max(...matrix.slice(headerIdx, headerIdx + 200).map((r) => r.length), 1);
    const headerRow = matrix[headerIdx];
    const headers = Array.from({ length: width }, (_, c) => {
      const h = headerRow[c];
      return h === null || h === undefined || h === "" ? `Columna ${c + 1}` : cellToString(h);
    });

    const body = matrix
      .slice(headerIdx + 1)
      .filter((r) => r.some((c) => c !== null && c !== ""))
      .map((r) => Array.from({ length: width }, (_, c) => normalizeCell(r[c])));

    // Formato numérico por columna: el de la primera celda de datos con formato.
    const numberFormats: Array<string | undefined> = headers.map((_, c) => {
      for (let r = headerIdx + 1; r < Math.min(matrix.length, headerIdx + 30); r++) {
        const cell = ws[XLSX.utils.encode_cell({ r: range.s.r + r, c: range.s.c + c })] as XLSX.CellObject | undefined;
        if (cell && cell.t === "n" && typeof cell.z === "string" && cell.z !== "General") return cell.z;
      }
      return undefined;
    });

    const totalRows = Math.max(fullRange.e.r - range.s.r - headerIdx, body.length);
    if (totalRows > body.length) {
      truncated = true;
      warnings.push(`La hoja "${name}" se truncó a ${body.length.toLocaleString("es")} filas.`);
    }

    // Hojas de una sola columna o sin datos se tratan como texto.
    if (width < 2 || body.length === 0) {
      const lines = [headers.join(" "), ...body.map((r) => r.filter((c) => c !== null).map(cellToString).join(" "))]
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length) sections.push({ ref: `Hoja ${name}`, text: lines.join("\n").slice(0, 20000) });
      continue;
    }

    tables.push({ name, source: `Hoja ${name}`, headers, rows: body, totalRows, numberFormats });
  }

  return { fileType, sections, tables, sheets: allSheets, warnings, truncated };
}

function normalizeCell(v: unknown): CellValue {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" ? null : t;
  }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean" || v instanceof Date) return v;
  return String(v);
}

export function cellToString(v: CellValue): string {
  if (v === null) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return String(v);
}
