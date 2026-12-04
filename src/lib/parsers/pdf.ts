import { getDocumentProxy } from "unpdf";
import { AppError } from "../errors";
import { normalizeWhitespace } from "./text";
import { MAX_EXTRACTED_CHARS, type ExtractedDocument, type ExtractedSection, type ParserLimits } from "./types";

/** Promedio mínimo de caracteres por página para considerar que el PDF tiene texto real. */
const MIN_CHARS_PER_PAGE = 25;

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
}

export async function parsePdf(buf: Buffer, limits: ParserLimits): Promise<ExtractedDocument> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(new Uint8Array(buf), {
      // Endurecimiento: sin fuentes del sistema; errores no bloqueantes.
      useSystemFonts: false,
      stopAtErrors: false,
      verbosity: 0,
    });
  } catch (err) {
    const name = (err as { name?: string })?.name ?? "";
    if (name === "PasswordException") {
      throw new AppError("ENCRYPTED_FILE", "El PDF está protegido con contraseña. Quita la protección e inténtalo nuevamente.");
    }
    throw new AppError("CORRUPT_FILE", "No se pudo leer el PDF. El archivo podría estar dañado.");
  }

  const totalPages = pdf.numPages;
  const pagesToRead = Math.min(totalPages, limits.maxPdfPages);
  const warnings: string[] = [];
  let truncated = false;
  if (totalPages > pagesToRead) {
    truncated = true;
    warnings.push(`Solo se procesaron las primeras ${pagesToRead} de ${totalPages} páginas.`);
  }

  const sections: ExtractedSection[] = [];
  let chars = 0;
  try {
    for (let i = 1; i <= pagesToRead; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items as TextItemLike[]) {
        if (typeof item.str !== "string") continue;
        text += item.str;
        text += item.hasEOL ? "\n" : item.str && !item.str.endsWith(" ") ? " " : "";
      }
      page.cleanup();
      text = normalizeWhitespace(text);
      if (text) {
        sections.push({ ref: `Página ${i}`, text });
        chars += text.length;
      }
      if (chars > MAX_EXTRACTED_CHARS) {
        truncated = true;
        warnings.push(`El texto se truncó en la página ${i} por superar el límite de procesamiento.`);
        break;
      }
    }
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }

  const scanned = chars / Math.max(pagesToRead, 1) < MIN_CHARS_PER_PAGE;
  return {
    fileType: "pdf",
    sections: scanned && chars < 50 ? [] : sections,
    tables: [],
    pages: totalPages,
    warnings,
    truncated,
    scanned,
  };
}
