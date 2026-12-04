import mammoth from "mammoth";
import { AppError } from "../errors";
import { decodeEntities, stripTagsRaw, tableToText } from "./markup";
import { normalizeWhitespace } from "./text";
import { MAX_EXTRACTED_CHARS, type ExtractedDocument, type ExtractedTable } from "./types";

/**
 * Extrae texto de .docx conservando títulos, listas y tablas.
 * Se usa convertToHtml (no extractRawText) para poder reconocer las tablas.
 * Las imágenes se descartan para no cargar base64 en memoria.
 */
export async function parseWord(buf: Buffer): Promise<ExtractedDocument> {
  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: buf },
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })), ignoreEmptyParagraphs: true },
    );
    html = result.value;
  } catch {
    throw new AppError("CORRUPT_FILE", "No se pudo leer el documento Word. El archivo podría estar dañado.");
  }
  return htmlToDocument(html);
}

export function htmlToDocument(html: string): ExtractedDocument {
  const tables: ExtractedTable[] = [];
  let tableIndex = 0;

  // 1) Tablas → placeholder textual + tabla estructurada.
  let body = html.replace(/<table[\s\S]*?<\/table>/gi, (tableHtml) => {
    tableIndex++;
    const rows = [...tableHtml.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) =>
      [...m[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => stripTagsRaw(c[1])),
    );
    const nonEmpty = rows.filter((r) => r.some((c) => c));
    if (nonEmpty.length === 0) return "\n";
    const width = Math.max(...nonEmpty.map((r) => r.length));
    if (nonEmpty.length >= 2 && width >= 2) {
      const headers = nonEmpty[0].map((h, i) => decodeEntities(h) || `Columna ${i + 1}`);
      tables.push({
        name: `Tabla ${tableIndex}`,
        source: `Tabla ${tableIndex}`,
        headers,
        rows: nonEmpty.slice(1).map((r) => r.map((c) => (c === "" ? null : decodeEntities(c)))),
        totalRows: nonEmpty.length - 1,
      });
    }
    return `\n\n[Tabla ${tableIndex}]\n${tableToText(nonEmpty)}\n\n`;
  });

  // 2) Estructura → texto.
  body = body
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => `\n\n${"#".repeat(Number(level))} ${stripTagsRaw(inner)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => `\n- ${stripTagsRaw(inner)}`)
    .replace(/<\/(p|ul|ol|div)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");

  let text = normalizeWhitespace(decodeEntities(body));
  let truncated = false;
  if (text.length > MAX_EXTRACTED_CHARS) {
    text = text.slice(0, MAX_EXTRACTED_CHARS);
    truncated = true;
  }
  return {
    fileType: "docx",
    sections: text ? [{ ref: "Documento", text }] : [],
    tables,
    warnings: truncated ? ["El texto se truncó por superar el límite de procesamiento."] : [],
    truncated,
  };
}
