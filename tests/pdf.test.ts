import { describe, expect, it } from "vitest";
import { buildAnalysisPdf, pdfSafe } from "@/lib/pdf-export";
import { parsePdf } from "@/lib/parsers/pdf";
import type { AnalysisResponse } from "@/types/analysis";
import { LIMITS } from "./helpers";

const response: AnalysisResponse = {
  analysis: {
    title: "Informe de gestión año 2024 – Región Señor",
    documentType: "Informe",
    language: "Español",
    topic: "Atención al ciudadano",
    summary: "Primer párrafo del resumen.\nSegundo párrafo con más detalle.",
    executiveSummary: "La gestión mejoró: los usuarios atendidos crecieron 26,4 % y el tiempo bajó de 9 a 6 días.",
    keyPoints: Array.from({ length: 8 }, (_, i) => `Punto clave número ${i + 1} con información relevante del documento analizado.`),
    findings: [{ title: "Brecha regional", description: "Persisten brechas en zonas alejadas.", source: "Página 2", nature: "interpretación" }],
    hasStatistics: true,
    metrics: [
      { label: "Usuarios atendidos", value: 15800, unit: null, formattedValue: "15,800", description: "Total 2024", source: "Tabla 1", verified: true },
      { label: "Satisfacción", value: 86, unit: "%", formattedValue: "86 %", description: "Encuesta anual", source: null, verified: false },
    ],
    insights: [{ title: "Mejora sostenida", description: "Indicadores al alza.", type: "positive", source: null }],
    charts: [
      {
        id: "chart-0",
        title: "Usuarios por año",
        description: "",
        type: "bar",
        xKey: "label",
        series: [{ key: "s0", label: "Usuarios" }],
        data: [
          { label: "2023", s0: 12500 },
          { label: "2024", s0: 15800 },
        ],
        source: "Tabla 1",
        origin: "backend",
        unit: null,
      },
    ],
    actionItems: [{ task: "Ampliar la cobertura en regiones alejadas", owner: "Operaciones", deadline: "30 de junio", priority: "alta", source: "Página 3" }],
    conclusions: ["La institución mejoró sus indicadores."],
    limitations: ["Análisis basado en un único documento."],
    informationSufficient: true,
  },
  document: { fileName: "informe.docx", fileType: "docx", sizeBytes: 2505, characters: 900, tablesDetected: 1, truncated: false, usedVision: false },
  meta: { model: "gpt-4.1-mini", mode: "auto", mock: false, cached: false, durationMs: 4000, generatedAt: new Date().toISOString() },
};

describe("exportación directa a PDF", () => {
  it("genera un PDF válido con todas las secciones y caracteres en español", async () => {
    const doc = await buildAnalysisPdf(response);
    const buf = Buffer.from(doc.output("arraybuffer"));
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");

    const parsed = await parsePdf(buf, LIMITS);
    const text = parsed.sections.map((s) => s.text).join("\n");
    for (const s of [
      "Informe de gestión año 2024 - Región Señor",
      "Resumen",
      "Puntos clave",
      "Tareas y acciones",
      "Ampliar la cobertura",
      "Prioridad alta",
      "Indicadores",
      "15,800",
      "VERIFICAR",
      "Usuarios por año",
      "Insights y hallazgos",
      "Conclusiones",
      "Limitaciones del análisis",
    ]) {
      expect(text, s).toContain(s);
    }
    expect(text).toMatch(/Página 1 de \d/);
  });

  it("sin imagen del gráfico incluye la tabla de datos", async () => {
    const doc = await buildAnalysisPdf(response);
    const parsed = await parsePdf(Buffer.from(doc.output("arraybuffer")), LIMITS);
    const text = parsed.sections.map((s) => s.text).join("\n");
    expect(text).toContain("Categoría");
    expect(text).toContain("12,500");
  });

  it("pdfSafe convierte caracteres fuera de Latin-1", () => {
    expect(pdfSafe("“Hola” – ≥ 5 … €")).toBe('"Hola" - >= 5 ... EUR');
    expect(pdfSafe("áéíóú ñ ¿¡ ü")).toBe("áéíóú ñ ¿¡ ü");
    expect(pdfSafe("emoji 🚀 fuera")).toBe("emoji  fuera");
  });
});
