import { describe, expect, it } from "vitest";
import { extractDocument, isEmptyDocument } from "@/lib/parsers";
import { detectDelimiter, parseCsv } from "@/lib/parsers/csv";
import { validateFile } from "@/lib/validation";
import { LIMITS, VALIDATION_LIMITS, sample } from "./helpers";

async function extract(name: string) {
  const buf = sample(name);
  const v = validateFile(name, buf, VALIDATION_LIMITS);
  return extractDocument(buf, v.fileType, LIMITS, v.zipEntries);
}

describe("extracción de documentos", () => {
  it("PDF: extrae texto con referencia de página", async () => {
    const doc = await extract("estudio-mercado.pdf");
    expect(doc.pages).toBe(2);
    expect(doc.scanned).toBe(false);
    expect(doc.sections.map((s) => s.ref)).toEqual(["Página 1", "Página 2"]);
    expect(doc.sections[0].text).toContain("consumo de café");
    expect(doc.sections[1].text).toContain("Jóvenes de 18 a 25 años");
  });

  it("Word: conserva títulos y detecta tablas", async () => {
    const doc = await extract("informe-gestion.docx");
    const text = doc.sections[0].text;
    expect(text).toContain("# Informe anual de gestión 2024");
    expect(text).toContain("## Resultados principales");
    expect(text).toContain("[Tabla 1]");
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].headers).toEqual(["Indicador", "2023", "2024"]);
    expect(doc.tables[0].rows[0]).toEqual(["Usuarios atendidos", "12500", "15800"]);
  });

  it("Excel .xlsx: hojas, encabezados, números y formatos", async () => {
    const doc = await extract("reporte-financiero.xlsx");
    expect(doc.sheets).toEqual(["Ventas", "Clientes"]);
    const ventas = doc.tables.find((t) => t.name === "Ventas")!;
    expect(ventas.headers).toEqual(["Mes", "Ventas", "Costos", "Margen"]);
    expect(ventas.rows).toHaveLength(6);
    expect(ventas.rows[0][1]).toBe(12000);
    expect(ventas.numberFormats?.[3]).toContain("%");
    expect(ventas.numberFormats?.[1]).toContain("S/");
  });

  it("Excel .xls (BIFF8): se lee igual que xlsx", async () => {
    const doc = await extract("reporte-financiero.xls");
    expect(doc.fileType).toBe("xls");
    expect(doc.tables.map((t) => t.name)).toEqual(["Ventas", "Clientes"]);
    expect(doc.tables[1].rows).toHaveLength(4);
  });

  it("PowerPoint: orden de diapositivas, títulos, tablas y notas", async () => {
    const doc = await extract("plan-estrategico.pptx");
    expect(doc.slides).toBe(4);
    expect(doc.sections.map((s) => s.ref)).toEqual(["Diapositiva 1", "Diapositiva 2", "Diapositiva 3", "Diapositiva 4"]);
    expect(doc.sections[0].text).toContain("Título: Plan estratégico 2025");
    expect(doc.sections[1].text).toContain("Notas del orador: Enfatizar");
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].source).toBe("Diapositiva 3");
    expect(doc.tables[0].rows).toHaveLength(4);
  });

  it("CSV: detecta delimitador y filas", async () => {
    const doc = await extract("ventas-2025.csv");
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].headers[3]).toBe("Ventas (S/)");
    expect(doc.tables[0].rows).toHaveLength(36);
  });

  it("CSV con punto y coma, comillas y saltos de línea", () => {
    const text = 'Nombre;Monto;Nota\n"Pérez; Juan";"1.234,50";"línea 1\nlínea 2"\nAna;300;ok';
    expect(detectDelimiter(text)).toBe(";");
    const rows = parseCsv(text, ";");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual(["Pérez; Juan", "1.234,50", "línea 1\nlínea 2"]);
  });

  it("TXT: texto normalizado", async () => {
    const doc = await extract("acta-reunion.txt");
    expect(doc.sections[0].text).toContain("S/ 320,000");
    expect(isEmptyDocument(doc)).toBe(false);
  });

  it("TXT en Windows-1252 se decodifica correctamente", async () => {
    const buf = Buffer.from("Informe de gestión año 2024", "latin1");
    const doc = await extractDocument(buf, "txt", LIMITS);
    expect(doc.sections[0].text).toBe("Informe de gestión año 2024");
  });

  it("documento vacío se detecta", async () => {
    const doc = await extractDocument(Buffer.from("   \n\n  "), "txt", LIMITS);
    expect(isEmptyDocument(doc)).toBe(true);
  });
});
