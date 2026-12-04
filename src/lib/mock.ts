import type { ExtractedDocument } from "./parsers/types";
import { RawAnalysisSchema, type RawAnalysis } from "./schema";
import { round, type StatsBundle } from "./statistics";

/**
 * MODO SIMULADO: genera un análisis determinista a partir del contenido extraído,
 * sin llamar a OpenAI ni consumir saldo. Usa datos reales del documento y las
 * estadísticas calculadas, por lo que sirve para probar todo el flujo y la interfaz.
 * La salida pasa por la misma validación Zod que una respuesta real.
 */
export function generateMockAnalysis(doc: ExtractedDocument, stats: StatsBundle | null, fileName: string): RawAnalysis {
  const allText = doc.sections.map((s) => s.text).join("\n");
  const sentences = splitSentences(allText);
  const firstHeading = /^#+\s*(.+)$/m.exec(allText)?.[1] ?? doc.sections[0]?.text.split("\n")[0] ?? "";
  const title = (firstHeading.replace(/^Título:\s*/, "").trim() || fileName.replace(/\.[^.]+$/, "")).slice(0, 120);

  const keyPoints = doc.sections
    .slice(0, 6)
    .map((s) => splitSentences(s.text)[0])
    .filter((s): s is string => Boolean(s))
    .map((s) => s.slice(0, 220));

  const metrics: RawAnalysis["metrics"] = [];
  const insights: RawAnalysis["insights"] = [];
  for (const t of stats?.tables ?? []) {
    for (const c of t.columns) {
      if (!c.numeric || metrics.length >= 6) continue;
      const s = c.numeric;
      const isPercent = c.kind === "percent";
      const value = isPercent ? s.mean : s.sum;
      metrics.push({
        label: `${isPercent ? "Promedio" : "Total"} de ${c.name}`,
        value,
        unit: c.unit,
        formattedValue: formatValue(value, c.unit),
        description: `${isPercent ? "Promedio" : "Suma"} de ${s.count} valores (mín. ${formatValue(s.min, c.unit)}, máx. ${formatValue(s.max, c.unit)}).`,
        source: t.source,
      });
      if (s.changePct !== null && insights.length < 4) {
        insights.push({
          title: `${c.name}: ${s.changePct >= 0 ? "crecimiento" : "disminución"} de ${Math.abs(round(s.changePct, 1))} %`,
          description: `El valor pasó de ${formatValue(s.first, c.unit)} a ${formatValue(s.last, c.unit)} entre el primer y el último registro.`,
          type: s.changePct >= 0 ? "positive" : "negative",
          source: t.source,
        });
      }
    }
  }

  const charts: RawAnalysis["charts"] = (stats?.datasets ?? []).slice(0, 3).map((d) => ({
    title: d.title,
    description: `Datos calculados (${d.aggregation}) a partir de ${d.source}.`,
    type: d.suggestedType,
    datasetId: d.id,
    labels: [],
    series: [],
    unit: d.unit,
    source: d.source,
  }));

  // Acciones: oraciones con verbos de obligación o acuerdo.
  const actionItems: RawAnalysis["actionItems"] = sentences
    .filter((s) => /(^|\s)(debe|deberá|deben|se acordó|acordó|priorizar|responder|enviar|solicitar|realizar|implementar|plazo)(\s|$)/i.test(s))
    .slice(0, 6)
    .map((s) => ({
      task: s.slice(0, 220),
      owner: null,
      deadline: /\d+\s*(horas|días|semanas)|\d{1,2} de [a-záéíóú]+( de \d{4})?/i.exec(s)?.[0] ?? null,
      priority: /urgente|inmediat|24 horas|priorizar/i.test(s) ? ("alta" as const) : ("media" as const),
      source: null,
    }));

  const hasData = metrics.length > 0;
  const summaryBase = sentences.slice(0, 3).join(" ").slice(0, 900);
  const raw: RawAnalysis = {
    title,
    documentType: hasData ? "Documento con datos" : "Documento de texto",
    language: "Español",
    topic: title,
    summary:
      summaryBase ||
      `El archivo contiene ${stats?.tables.length ?? 0} tabla(s) con ${stats?.tables.reduce((n, t) => n + t.rowCount, 0) ?? 0} filas de datos.`,
    executiveSummary: `[SIMULADO] Resumen generado sin IA a partir de ${doc.sections.length} sección(es) y ${doc.tables.length} tabla(s) extraídas.`,
    keyPoints: keyPoints.length ? keyPoints : ["No se identificaron párrafos de texto; el contenido es principalmente tabular."],
    findings: doc.sections.slice(0, 3).map((s) => ({
      title: `Contenido de ${s.ref}`,
      description: s.text.slice(0, 240),
      source: s.ref,
      nature: "hecho" as const,
    })),
    hasStatistics: hasData,
    metrics,
    insights: insights.length
      ? insights
      : [{ title: "Análisis simulado", description: "Activa la integración con OpenAI para obtener insights reales.", type: "neutral", source: null }],
    charts,
    actionItems,
    conclusions: ["[SIMULADO] Este resultado demuestra el flujo completo sin consumir la API de OpenAI."],
    limitations: ["Modo simulado activo: el contenido fue generado localmente sin inteligencia artificial."],
    informationSufficient: true,
  };
  return RawAnalysisSchema.parse(raw);
}

function splitSentences(text: string): string[] {
  return text
    .replace(/^#+\s*/gm, "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 30 && !s.startsWith("|"));
}

function formatValue(n: number, unit: string | null): string {
  const v = round(n, 2).toLocaleString("es-PE", { maximumFractionDigits: 2 });
  if (!unit) return v;
  return unit === "%" ? `${v} %` : `${unit} ${v}`;
}
