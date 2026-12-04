import type { AnalysisResult, Chart, ChartType, Metric } from "@/types/analysis";
import { MODE_SECTIONS, type AnalysisMode } from "./modes";
import { LIMITS, type RawAnalysis } from "./schema";
import { parseNumberLike, round, type Dataset, type StatsBundle } from "./statistics";

/**
 * Post-procesamiento de la respuesta de la IA:
 * - Recorta listas y textos a límites razonables y elimina caracteres de control.
 * - Sustituye los gráficos que referencian datasets por los datos reales calculados.
 * - Verifica que las cifras de métricas y gráficos existan en el documento o en las
 *   estadísticas. Los gráficos con cifras no verificables se descartan.
 */

const MULTIPLIERS: Array<[RegExp, number]> = [
  [/^\s*(mil\s+millones|billion|bn)\b/i, 1e9],
  [/^\s*(millones|millón|millon|mill\.?|mm|million|m)\b/i, 1e6],
  [/^\s*(mil|miles|k|thousand)\b/i, 1e3],
];

/** Extrae todos los números que aparecen en un texto, con interpretaciones alternativas. */
export function extractNumbers(text: string, limit = 100000): number[] {
  const out = new Set<number>();
  const re = /\d[\d.,]*\d|\d/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.size < limit) {
    const token = m[0];
    const candidates: number[] = [];
    const p = parseNumberLike(token);
    if (p) candidates.push(p.value);
    // Interpretación alternativa de separadores (1.234 → 1234 ; 1,5 → 1.5)
    if (/^\d{1,3}\.\d{3}$/.test(token)) candidates.push(Number(token.replace(".", "")));
    if (/^\d{1,3},\d{3}$/.test(token)) candidates.push(Number(token.replace(",", ".")));
    const after = text.slice(re.lastIndex, re.lastIndex + 16);
    for (const c of candidates) {
      out.add(round(c, 4));
      for (const [mr, mult] of MULTIPLIERS) {
        if (mr.test(after)) {
          out.add(round(c * mult, 4));
          break;
        }
      }
    }
  }
  return [...out];
}

export function isKnownNumber(value: number, known: Set<number> | number[]): boolean {
  if (!Number.isFinite(value)) return false;
  const list = Array.isArray(known) ? known : [...known];
  const targets = [value, value * 100, value / 100];
  for (const k of list) {
    for (const t of targets) {
      const tol = Math.max(Math.abs(k) * 0.005, 0.011);
      if (Math.abs(k - t) <= tol) return true;
    }
  }
  return false;
}

function clean(s: string, max: number = LIMITS.textField): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .trim()
    .slice(0, max);
}

function cleanNullable(s: string | null, max: number = LIMITS.shortField): string | null {
  if (s === null) return null;
  const c = clean(s, max);
  return c ? c : null;
}

function cleanList(list: string[], max: number): string[] {
  return list.map((s) => clean(s, 1000)).filter(Boolean).slice(0, max);
}

function datasetToChart(ds: Dataset, title: string, description: string, type: ChartType, index: number): Chart {
  let chartType = type;
  const positive = ds.series.every((s) => s.values.every((v) => v >= 0));
  // Gráfico circular solo con una serie, pocas categorías y valores positivos.
  if (chartType === "pie" && (ds.series.length > 1 || ds.labels.length > 8 || !positive)) chartType = "bar";
  const series = ds.series.slice(0, LIMITS.chartSeries).map((s, i) => ({ key: `s${i}`, label: clean(s.label, 80) }));
  const data = ds.labels.slice(0, LIMITS.chartPoints).map((label, r) => {
    const row: Record<string, string | number | null> = { label: clean(label, 80) };
    ds.series.slice(0, LIMITS.chartSeries).forEach((s, i) => {
      row[`s${i}`] = s.values[r] ?? null;
    });
    return row;
  });
  return {
    id: `chart-${index}`,
    title: clean(title || ds.title, 150),
    description: clean(description, 500),
    type: chartType,
    xKey: "label",
    series,
    data,
    source: ds.source,
    origin: "backend",
    unit: ds.unit,
  };
}

export interface PostprocessContext {
  stats: StatsBundle | null;
  /** Números presentes en el texto del documento. */
  textNumbers: number[];
  extraLimitations: string[];
  /** En lectura visual (PDF escaneado) no hay texto para verificar cifras. */
  visionMode?: boolean;
  /** Modo de análisis: las secciones no incluidas en el modo se vacían. */
  mode?: AnalysisMode;
}

export function postprocessAnalysis(raw: RawAnalysis, ctx: PostprocessContext): AnalysisResult {
  const known = [...new Set<number>([...(ctx.stats?.knownNumbers ?? []), ...ctx.textNumbers])];
  const datasets = new Map((ctx.stats?.datasets ?? []).map((d) => [d.id, d]));
  const limitations = cleanList(raw.limitations, LIMITS.limitations);
  const allowed = new Set(MODE_SECTIONS[ctx.mode ?? "auto"]);

  // ---- Métricas ----
  const metrics: Metric[] = raw.metrics
    .filter((m) => Number.isFinite(m.value) && clean(m.label))
    .slice(0, LIMITS.metrics)
    .map((m) => ({
      label: clean(m.label, 120),
      value: m.value,
      unit: cleanNullable(m.unit, 20),
      formattedValue: clean(m.formattedValue, 60) || String(m.value),
      description: clean(m.description, 400),
      source: cleanNullable(m.source),
      verified: !ctx.visionMode && isKnownNumber(m.value, known),
    }));
  if (allowed.has("metrics") && metrics.some((m) => !m.verified)) {
    limitations.push(
      ctx.visionMode
        ? "Las cifras provienen de una lectura visual del documento y deben verificarse."
        : "Algunos indicadores no pudieron verificarse automáticamente contra el documento (marcados como «Verificar»).",
    );
  }

  // ---- Gráficos ----
  const charts: Chart[] = [];
  let droppedCharts = 0;
  const usedDatasets = new Set<string>();
  for (const c of raw.charts) {
    if (charts.length >= LIMITS.charts) break;
    if (c.datasetId) {
      const ds = datasets.get(c.datasetId.trim());
      if (!ds || usedDatasets.has(ds.id)) {
        droppedCharts++;
        continue;
      }
      usedDatasets.add(ds.id);
      charts.push(datasetToChart(ds, c.title, c.description, c.type, charts.length));
      continue;
    }
    // Gráfico con datos propuestos por la IA: validar forma y cifras.
    const labels = c.labels.slice(0, LIMITS.chartPoints);
    const series = c.series.slice(0, LIMITS.chartSeries).filter((s) => s.values.length === labels.length);
    if (labels.length < 2 || series.length === 0) {
      droppedCharts++;
      continue;
    }
    const values = series.flatMap((s) => s.values);
    const verifiedRatio = values.filter((v) => isKnownNumber(v, known)).length / values.length;
    if (ctx.visionMode || verifiedRatio < 0.9) {
      droppedCharts++;
      continue;
    }
    const pseudo: Dataset = {
      id: "inline",
      title: c.title,
      source: c.source ?? "Documento",
      labels,
      series,
      suggestedType: c.type,
      unit: c.unit,
      aggregation: "valor",
    };
    const chart = datasetToChart(pseudo, c.title, c.description, c.type, charts.length);
    charts.push({ ...chart, origin: "documento", source: cleanNullable(c.source) });
  }
  if (allowed.has("charts") && droppedCharts > 0) {
    limitations.push("Se omitieron gráficos cuyos datos no pudieron verificarse contra el documento.");
  }

  limitations.push(...ctx.extraLimitations);

  const keep = <T,>(key: Parameters<typeof allowed.has>[0], list: T[]): T[] => (allowed.has(key) ? list : []);
  const finalMetrics = keep("metrics", metrics);
  const finalCharts = keep("charts", charts);

  return {
    title: clean(raw.title, 200) || "Documento analizado",
    documentType: clean(raw.documentType, 100) || "Documento",
    language: clean(raw.language, 40) || "Español",
    topic: clean(raw.topic, 300),
    summary: clean(raw.summary),
    executiveSummary: clean(raw.executiveSummary),
    keyPoints: keep("keyPoints", cleanList(raw.keyPoints, LIMITS.keyPoints)),
    findings: keep("findings", raw.findings).slice(0, LIMITS.findings).map((f) => ({
      title: clean(f.title, 200),
      description: clean(f.description, 1000),
      source: cleanNullable(f.source),
      nature: f.nature,
    })),
    hasStatistics: finalMetrics.length > 0 || finalCharts.length > 0,
    metrics: finalMetrics,
    insights: keep("insights", raw.insights).slice(0, LIMITS.insights).map((i) => ({
      title: clean(i.title, 200),
      description: clean(i.description, 1000),
      type: i.type,
      source: cleanNullable(i.source),
    })),
    charts: finalCharts,
    actionItems: keep("actionItems", raw.actionItems)
      .filter((t) => clean(t.task))
      .slice(0, LIMITS.actionItems)
      .map((t) => ({
        task: clean(t.task, 500),
        owner: cleanNullable(t.owner, 120),
        deadline: cleanNullable(t.deadline, 120),
        priority: t.priority,
        source: cleanNullable(t.source),
      })),
    conclusions: keep("conclusions", cleanList(raw.conclusions, LIMITS.conclusions)),
    limitations: [...new Set(limitations)].slice(0, LIMITS.limitations + 4),
    informationSufficient: raw.informationSufficient,
  };
}
