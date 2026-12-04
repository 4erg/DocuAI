import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { validateFile } from "@/lib/validation";
import { listZipEntries, readZipEntry } from "@/lib/zip";
import { VALIDATION_LIMITS, buildZip, sample } from "./helpers";

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return (e as AppError).code;
  }
  return "OK";
}

const OOXML_MIN = (marker: string) =>
  buildZip([
    { name: "[Content_Types].xml", data: Buffer.from("<Types/>") },
    { name: marker, data: Buffer.from("<x/>") },
  ]);

describe("validación de archivos", () => {
  it("acepta los archivos de ejemplo", () => {
    for (const f of ["estudio-mercado.pdf", "informe-gestion.docx", "reporte-financiero.xlsx", "reporte-financiero.xls", "plan-estrategico.pptx", "ventas-2025.csv", "acta-reunion.txt"]) {
      expect(code(() => validateFile(f, sample(f), VALIDATION_LIMITS)), f).toBe("OK");
    }
  });

  it("rechaza extensiones no compatibles", () => {
    expect(code(() => validateFile("malware.exe", Buffer.from("MZ"), VALIDATION_LIMITS))).toBe("UNSUPPORTED_FORMAT");
    expect(code(() => validateFile("sin-extension", Buffer.from("hola"), VALIDATION_LIMITS))).toBe("UNSUPPORTED_FORMAT");
  });

  it("rechaza archivos demasiado grandes y vacíos", () => {
    const big = Buffer.alloc(1024 + 1, 0x41);
    expect(code(() => validateFile("a.txt", big, { ...VALIDATION_LIMITS, maxFileSizeBytes: 1024 }))).toBe("FILE_TOO_LARGE");
    expect(code(() => validateFile("a.txt", Buffer.alloc(0), VALIDATION_LIMITS))).toBe("EMPTY_DOCUMENT");
  });

  it("verifica el tipo real (firma) y no solo la extensión", () => {
    expect(code(() => validateFile("falso.pdf", Buffer.from("esto no es un pdf"), VALIDATION_LIMITS))).toBe("INVALID_FILE");
    expect(code(() => validateFile("falso.docx", sample("estudio-mercado.pdf"), VALIDATION_LIMITS))).toBe("INVALID_FILE");
    expect(code(() => validateFile("binario.txt", Buffer.from([0x4d, 0x5a, 0x00, 0x01, 0x02]), VALIDATION_LIMITS))).toBe("INVALID_FILE");
    // Un .xlsx renombrado a .docx no tiene word/document.xml
    expect(code(() => validateFile("renombrado.docx", sample("reporte-financiero.xlsx"), VALIDATION_LIMITS))).toBe("INVALID_FILE");
    expect(code(() => validateFile("ok.pptx", OOXML_MIN("ppt/presentation.xml"), VALIDATION_LIMITS))).toBe("OK");
  });

  it("detecta documentos Office cifrados (contenedor OLE con extensión OOXML)", () => {
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512)]);
    expect(code(() => validateFile("secreto.docx", ole, VALIDATION_LIMITS))).toBe("ENCRYPTED_FILE");
  });

  it("bloquea ZIP bombs por tamaño descomprimido declarado", () => {
    const bomb = buildZip([
      { name: "[Content_Types].xml", data: Buffer.from("<Types/>") },
      { name: "word/document.xml", data: Buffer.alloc(20 * 1024 * 1024, 0) },
    ]);
    expect(bomb.length).toBeLessThan(100 * 1024);
    expect(code(() => validateFile("bomba.docx", bomb, { ...VALIDATION_LIMITS, maxUncompressedBytes: 10 * 1024 * 1024 }))).toBe("LIMIT_EXCEEDED");
  });

  it("bloquea ratios de compresión anómalos", () => {
    const bomb = buildZip([
      { name: "[Content_Types].xml", data: Buffer.from("<Types/>") },
      { name: "xl/workbook.xml", data: Buffer.alloc(30 * 1024 * 1024, 0) },
    ]);
    expect(code(() => validateFile("bomba.xlsx", bomb, VALIDATION_LIMITS))).toBe("LIMIT_EXCEEDED");
  });

  it("bloquea demasiadas entradas internas", () => {
    const entries = Array.from({ length: 60 }, (_, i) => ({ name: `f${i}.xml`, data: Buffer.from("x") }));
    const zip = buildZip([{ name: "[Content_Types].xml", data: Buffer.from("x") }, ...entries]);
    expect(code(() => validateFile("muchos.pptx", zip, { ...VALIDATION_LIMITS, maxZipEntries: 50 }))).toBe("LIMIT_EXCEEDED");
  });

  it("el lector ZIP aplica el límite real aunque el tamaño declarado mienta", () => {
    const liar = buildZip([{ name: "a.xml", data: Buffer.alloc(5 * 1024 * 1024, 0), declaredSize: 10 }]);
    const [entry] = listZipEntries(liar);
    expect(entry.uncompressedSize).toBe(10);
    expect(code(() => readZipEntry(liar, entry, 1024 * 1024))).toBe("LIMIT_EXCEEDED");
  });

  it("rechaza ZIP corrupto", () => {
    const corrupt = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(100)]);
    expect(code(() => validateFile("roto.xlsx", corrupt, VALIDATION_LIMITS))).toBe("CORRUPT_FILE");
  });
});
