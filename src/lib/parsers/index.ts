import type { SupportedFileType } from "@/types/analysis";
import { parseCsvFile } from "./csv";
import { parseExcel } from "./excel";
import { parsePdf } from "./pdf";
import { parsePowerPoint } from "./powerpoint";
import { parseText } from "./text";
import type { ExtractedDocument, ParserLimits } from "./types";
import { parseWord } from "./word";
import type { ZipEntry } from "../zip";

export type { ExtractedDocument, ExtractedTable, ParserLimits, CellValue } from "./types";

export async function extractDocument(
  buf: Buffer,
  fileType: SupportedFileType,
  limits: ParserLimits,
  zipEntries?: ZipEntry[],
): Promise<ExtractedDocument> {
  switch (fileType) {
    case "pdf":
      return parsePdf(buf, limits);
    case "docx":
      return parseWord(buf);
    case "xlsx":
    case "xls":
      return parseExcel(buf, fileType, limits);
    case "pptx":
      return parsePowerPoint(buf, limits, zipEntries);
    case "csv":
      return parseCsvFile(buf, limits);
    case "txt":
      return parseText(buf);
  }
}

/** true si el documento no tiene contenido aprovechable. */
export function isEmptyDocument(doc: ExtractedDocument): boolean {
  const textChars = doc.sections.reduce((n, s) => n + s.text.trim().length, 0);
  const tableCells = doc.tables.reduce((n, t) => n + t.rows.length, 0);
  return textChars < 3 && tableCells === 0;
}
