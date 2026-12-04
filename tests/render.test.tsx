import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { AnalysisChart } from "@/components/charts/analysis-chart";
import { AnalysisResults } from "@/components/analysis/results";
import { TooltipProvider } from "@/components/ui/tooltip";
import { analysisToMarkdown } from "@/lib/export";
import type { AnalysisResponse, Chart, ChartType } from "@/types/analysis";

const chart = (type: ChartType, series = 1): Chart => ({
  id: `c-${type}`,
  title: `Gráfico ${type}`,
  description: "",
  type,
  xKey: "label",
  series: Array.from({ length: series }, (_, i) => ({ key: `s${i}`, label: `Serie ${i + 1}` })),
  data: ["Enero", "Febrero", "Marzo"].map((label, r) => {
    const row: Record<string, string | number> = { label };
    for (let i = 0; i < series; i++) row[`s${i}`] = (r + 1) * 1000 + i * 100;
    return row;
  }),
  source: "Hoja Ventas",
  origin: "backend",
  unit: "S/",
});

describe("renderizado de gráficos", () => {
  it.each(["bar", "line", "area", "pie"] as const)("renderiza un gráfico %s como SVG", (type) => {
    const html = renderToString(<AnalysisChart chart={chart(type, type === "pie" ? 1 : 2)} />);
    expect(html).toContain("<svg");
    expect(html).toContain("recharts");
  });
});

const response: AnalysisResponse = {
  analysis: {
    title: "Reporte <b>financiero</b>",
    documentType: "Reporte",
    language: "Español",
    topic: "Ventas",
    summary: "Resumen del documento.",
    executiveSummary: "Las ventas crecieron 75 %.",
    keyPoints: ["Punto 1"],
    findings: [{ title: "Hallazgo", description: "Desc", source: "Página 1", nature: "hecho" }],
    hasStatistics: true,
    metrics: [{ label: "Ventas", value: 99500, unit: "S/", formattedValue: "S/ 99,500", description: "Total", source: "Hoja Ventas", verified: false }],
    insights: [{ title: "Crecimiento", description: "Sube", type: "positive", source: null }],
    charts: [chart("bar")],
    actionItems: [{ task: "Enviar el informe", owner: "Finanzas", deadline: "30 de abril", priority: "alta", source: "Página 2" }],
    conclusions: ["Conclusión"],
    limitations: ["Limitación"],
    informationSufficient: true,
  },
  document: { fileName: "r.xlsx", fileType: "xlsx", sizeBytes: 2048, sheets: ["Ventas"], characters: 0, tablesDetected: 1, truncated: false, usedVision: false },
  meta: { model: "simulado", mode: "auto", mock: true, cached: false, durationMs: 1200, generatedAt: new Date().toISOString() },
};

describe("renderizado de resultados", () => {
  it("muestra todas las secciones y escapa HTML del modelo", () => {
    const html = renderToString(
      <TooltipProvider>
        <AnalysisResults result={response} onReset={() => {}} onReanalyze={() => {}} />
      </TooltipProvider>,
    );
    for (const s of ["Resumen", "Puntos clave", "Tareas y acciones", "Enviar el informe", "30 de abril", "Indicadores", "Insights y hallazgos", "Conclusiones", "Limitaciones del análisis", "Simulado", "Verificar", "Exportar", "Analizar con otro modo", "Automático"]) {
      expect(html).toContain(s);
    }
    expect(html).not.toContain("<b>financiero</b>");
    expect(html).toContain("&lt;b&gt;financiero&lt;/b&gt;");
  });

  it("no muestra secciones estadísticas vacías", () => {
    const textOnly: AnalysisResponse = { ...response, analysis: { ...response.analysis, metrics: [], charts: [], hasStatistics: false } };
    const html = renderToString(
      <TooltipProvider>
        <AnalysisResults result={textOnly} onReset={() => {}} />
      </TooltipProvider>,
    );
    expect(html).not.toContain("Indicadores");
    expect(html).not.toContain("<svg class=\"recharts");
  });

  it("exporta Markdown escapando el contenido", () => {
    const md = analysisToMarkdown(response);
    expect(md).toContain("# Reporte \\<b\\>financiero\\</b\\>");
    expect(md).toContain("## Indicadores");
    expect(md).toContain("(verificar)");
    expect(md).toContain("- [ ] Enviar el informe");
    expect(md).toContain("Modo de análisis:** Automático");
  });
});
