import { decodeText } from "../validation";
import { MAX_EXTRACTED_CHARS, type ExtractedDocument } from "./types";

export function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseText(buf: Buffer): ExtractedDocument {
  let text = normalizeWhitespace(decodeText(buf));
  let truncated = false;
  if (text.length > MAX_EXTRACTED_CHARS) {
    text = text.slice(0, MAX_EXTRACTED_CHARS);
    truncated = true;
  }
  return {
    fileType: "txt",
    sections: text ? [{ ref: "Documento", text }] : [],
    tables: [],
    warnings: truncated ? ["El texto se truncó por superar el límite de procesamiento."] : [],
    truncated,
  };
}
