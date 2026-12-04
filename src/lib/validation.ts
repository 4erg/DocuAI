import type { SupportedFileType } from "@/types/analysis";
import { AppError } from "./errors";
import { getExtension, isSupportedExtension } from "./formats";
import { assertZipLimits, indexEntries, isZip, listZipEntries, type ZipEntry } from "./zip";

const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export interface ValidationLimits {
  maxFileSizeBytes: number;
  maxUncompressedBytes: number;
  maxZipEntries: number;
}

export interface ValidatedFile {
  fileType: SupportedFileType;
  zipEntries?: ZipEntry[];
}

/** Valida nombre, tamaño y contenido real (firma) del archivo. */
export function validateFile(fileName: string, buf: Buffer, limits: ValidationLimits): ValidatedFile {
  const ext = getExtension(fileName);
  if (!isSupportedExtension(ext)) {
    throw new AppError(
      "UNSUPPORTED_FORMAT",
      "Formato no compatible. Usa PDF, Word (.docx), Excel (.xlsx, .xls), PowerPoint (.pptx), CSV o TXT.",
    );
  }
  if (buf.length === 0) throw new AppError("EMPTY_DOCUMENT", "El archivo está vacío.");
  if (buf.length > limits.maxFileSizeBytes) {
    throw new AppError(
      "FILE_TOO_LARGE",
      `El archivo supera el tamaño máximo permitido (${Math.round(limits.maxFileSizeBytes / 1024 / 1024)} MB).`,
    );
  }

  const mismatch = () =>
    new AppError("INVALID_FILE", `El contenido del archivo no corresponde a un archivo .${ext} válido.`);

  switch (ext) {
    case "pdf": {
      const head = buf.subarray(0, 1024).toString("latin1");
      if (!head.includes("%PDF-")) throw mismatch();
      return { fileType: "pdf" };
    }
    case "docx":
    case "xlsx":
    case "pptx":
    case "xls": {
      if (startsWith(buf, OLE_SIGNATURE)) {
        if (ext === "xls") return { fileType: "xls" };
        // Un .docx/.xlsx/.pptx con contenedor OLE es un documento Office cifrado con contraseña.
        throw new AppError("ENCRYPTED_FILE", "El documento está protegido con contraseña. Quita la protección e inténtalo nuevamente.");
      }
      if (!isZip(buf)) throw mismatch();
      const entries = listZipEntries(buf);
      assertZipLimits(entries, {
        maxEntries: limits.maxZipEntries,
        maxTotalUncompressedBytes: limits.maxUncompressedBytes,
        maxRatio: 200,
      });
      const names = indexEntries(entries);
      if (!names.has("[Content_Types].xml")) throw mismatch();
      const marker: Record<string, string> = {
        docx: "word/document.xml",
        xlsx: "xl/workbook.xml",
        xls: "xl/workbook.xml", // .xls que en realidad es un .xlsx renombrado
        pptx: "ppt/presentation.xml",
      };
      if (!names.has(marker[ext])) throw mismatch();
      return { fileType: ext === "xls" ? "xlsx" : ext, zipEntries: entries };
    }
    case "csv":
    case "txt": {
      if (looksBinary(buf)) throw mismatch();
      return { fileType: ext };
    }
  }
  throw mismatch();
}

function startsWith(buf: Buffer, sig: Buffer): boolean {
  return buf.length >= sig.length && buf.subarray(0, sig.length).equals(sig);
}

/** Heurística: un archivo de texto no contiene bytes NUL ni demasiados caracteres de control. */
export function looksBinary(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  // UTF-16 con BOM se acepta como texto.
  if (sample.length >= 2 && ((sample[0] === 0xff && sample[1] === 0xfe) || (sample[0] === 0xfe && sample[1] === 0xff))) {
    return false;
  }
  let control = 0;
  for (const b of sample) {
    if (b === 0) return true;
    if (b < 9 || (b > 13 && b < 32)) control++;
  }
  return sample.length > 0 && control / sample.length > 0.1;
}

/** Decodifica texto detectando BOM / UTF-8 inválido (fallback windows-1252). */
export function decodeText(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf.subarray(2));
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}
