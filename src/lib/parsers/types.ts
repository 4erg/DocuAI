import type { SupportedFileType } from "@/types/analysis";

export type CellValue = string | number | boolean | Date | null;

/** Tabla extraída de cualquier formato (hoja de Excel, CSV, tabla de Word o PowerPoint). */
export interface ExtractedTable {
  name: string;
  /** Referencia de origen legible: "Hoja Ventas", "Diapositiva 3", "Tabla 1 (Word)". */
  source: string;
  headers: string[];
  rows: CellValue[][];
  /** Filas totales en el origen (puede ser mayor que rows.length si se truncó). */
  totalRows: number;
  /** Formato numérico por columna cuando el origen lo provee (Excel), p. ej. "0.00%" o "\"S/\"#,##0". */
  numberFormats?: Array<string | undefined>;
}

export interface ExtractedSection {
  /** Referencia de origen: "Página 3", "Diapositiva 2", "Hoja Ventas", "Documento". */
  ref: string;
  text: string;
}

export interface ExtractedDocument {
  fileType: SupportedFileType;
  sections: ExtractedSection[];
  tables: ExtractedTable[];
  pages?: number;
  slides?: number;
  sheets?: string[];
  warnings: string[];
  truncated: boolean;
  /** PDF sin texto extraíble (probablemente escaneado). */
  scanned?: boolean;
}

export interface ParserLimits {
  maxPdfPages: number;
  maxRowsPerSheet: number;
  maxSheets: number;
  maxSlides: number;
  maxUncompressedBytes: number;
}

/** Límite de caracteres extraídos por documento (protege memoria y tokens). */
export const MAX_EXTRACTED_CHARS = 2_000_000;
