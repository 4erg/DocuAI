import type { ChartType } from "@/types/analysis";
import type { CellValue, ExtractedTable } from "./parsers/types";

/**
 * Cálculos estadísticos locales. La IA interpreta estos resultados en lugar de
 * calcularlos, y los gráficos usan exclusivamente estos datasets.
 */

export type ColumnKind = "number" | "currency" | "percent" | "date" | "year" | "category" | "text" | "identifier" | "empty";

export interface NumericSummary {
  count: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
  first: number;
  last: number;
  /** Variación % entre el primer y el último valor (solo si el orden es significativo). */
  changePct: number | null;
  outliers: number;
}

export interface ColumnStats {
  name: string;
  index: number;
  kind: ColumnKind;
  unit: string | null;
  nonEmpty: number;
  missing: number;
  numeric?: NumericSummary;
  distinct?: number;
  top?: Array<{ value: string; count: number }>;
  dateRange?: { from: string; to: string };
}

export interface TableStats {
  name: string;
  source: string;
  rowCount: number;
  analyzedRows: number;
  columns: ColumnStats[];
}

export interface Dataset {
  id: string;
  title: string;
  source: string;
  labels: string[];
  series: Array<{ label: string; values: number[] }>;
  suggestedType: ChartType;
  unit: string | null;
  aggregation: "suma" | "promedio" | "conteo" | "valor";
}

export interface StatsBundle {
  tables: TableStats[];
  datasets: Dataset[];
  /** Números conocidos (celdas, totales, promedios…) para verificar cifras de la IA. */
  knownNumbers: number[];
}

const MAX_DATASETS = 12;
const MAX_DATASETS_PER_TABLE = 4;
const MAX_CHART_POINTS = 40;
const MAX_KNOWN_NUMBERS = 50000;

// ---------------------------------------------------------------------------
// Parsing de valores
// ---------------------------------------------------------------------------

const CURRENCY_RE = /^(?:S\/\.?|US\$|USD|PEN|EUR|MXN|COP|CLP|ARS|BRL|GBP|R\$|\$|€|£)\s*|\s*(?:S\/\.?|USD|PEN|EUR|MXN|COP|CLP|ARS|BRL|GBP|soles|dólares|euros|€|\$)$/i;

export interface ParsedNumber {
  value: number;
  kind: "number" | "percent" | "currency";
  unit?: string;
}

/** Convierte "S/ 1,234.50", "12,5%", "(300)", "1.234.567" a número. */
export function parseNumberLike(v: CellValue): ParsedNumber | null {
  if (typeof v === "number") return Number.isFinite(v) ? { value: v, kind: "number" } : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s || s.length > 40) return null;
  let kind: ParsedNumber["kind"] = "number";
  let unit: string | undefined;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  if (s.endsWith("%")) {
    kind = "percent";
    unit = "%";
    s = s.slice(0, -1).trim();
  }
  const cur = CURRENCY_RE.exec(s);
  if (cur) {
    kind = "currency";
    unit = cur[0].trim();
    s = s.replace(CURRENCY_RE, "").trim();
    // símbolo al otro lado
    const cur2 = CURRENCY_RE.exec(s);
    if (cur2) s = s.replace(CURRENCY_RE, "").trim();
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) s = s.slice(1).trim();
  s = s.replace(/[\s ']/g, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    normalized = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    normalized = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (lastDot >= 0) {
    normalized = /^\d{1,3}(\.\d{3}){2,}$/.test(s) ? s.replace(/\./g, "") : s;
  } else normalized = s;
  if ((normalized.match(/\./g) ?? []).length > 1) return null;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return { value: negative ? -n : n, kind, unit };
}

const MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTH_WORD_RE =
  /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic|january|february|march|april|june|july|august|september|october|november|december|jan|apr|aug|dec)\b\.?(\s*(de\s*)?\d{2,4})?$/i;
const QUARTER_RE = /^(q|t|trim(estre)?\.?\s*|quarter\s*|semestre\s*|s)\s*[1-4](\s*[-/]?\s*\d{2,4})?$|^[1-4]\s*(º|°|er|do|ro|to)?\s*(trimestre|semestre)(\s*\d{2,4})?$/i;

/** Etiquetas ordinales (meses, trimestres, años) cuyo orden de aparición importa. */
export function isOrdinalLabel(s: string): boolean {
  const t = s.trim();
  return MONTH_WORD_RE.test(t) || QUARTER_RE.test(t) || /^(19|20)\d{2}$/.test(t);
}

export function parseDateLike(v: CellValue): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return mkDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return mkDate(+m[3], +m[2], +m[1]); // formato latino dd/mm/aaaa
  m = /^(\d{4})[/-](\d{1,2})$/.exec(s);
  if (m) return mkDate(+m[1], +m[2], 1);
  return null;
}

function mkDate(y: number, mo: number, d: number): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCMonth() === mo - 1 ? date : null;
}

// ---------------------------------------------------------------------------
// Clasificación de columnas
// ---------------------------------------------------------------------------

const ID_NAME_RE = /^(id|código|codigo|cod\.?|dni|ruc|nro\.?|n°|nº|número|numero|teléfono|telefono|celular|cuenta|sku|item|#)$|\b(id|dni|ruc|teléfono|telefono|código postal)\b/i;

interface ColumnValues {
  kind: ColumnKind;
  unit: string | null;
  numbers: Array<number | null>;
  dates: Array<Date | null>;
  labels: string[];
}

function formatUnit(numberFormat: string | undefined): { kind: "percent" | "currency" | null; unit: string | null } {
  if (!numberFormat) return { kind: null, unit: null };
  if (numberFormat.includes("%")) return { kind: "percent", unit: "%" };
  const cur = /\[\$([^\]-]+)|"(S\/\.?|US\$|\$|€|£)"|(S\/\.?|US\$|\$|€|£)/.exec(numberFormat);
  if (cur) return { kind: "currency", unit: (cur[1] ?? cur[2] ?? cur[3]).trim() };
  return { kind: null, unit: null };
}

function classifyColumn(name: string, values: CellValue[], numberFormat?: string): ColumnValues {
  const nonEmpty = values.filter((v) => v !== null && v !== "");
  const labels = values.map((v) => (v === null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim()));
  const empty: ColumnValues = { kind: "empty", unit: null, numbers: [], dates: [], labels };
  if (nonEmpty.length === 0) return empty;

  const dates = values.map(parseDateLike);
  const dateCount = dates.filter(Boolean).length;
  if (dateCount / nonEmpty.length >= 0.8) return { kind: "date", unit: null, numbers: [], dates, labels };

  const parsed = values.map(parseNumberLike);
  const numCount = parsed.filter(Boolean).length;
  if (numCount / nonEmpty.length >= 0.8) {
    const nums = parsed.map((p) => (p ? p.value : null));
    const ints = nums.filter((n): n is number => n !== null);
    if (ID_NAME_RE.test(name.trim())) return { kind: "identifier", unit: null, numbers: nums, dates: [], labels };
    if (ints.length && ints.every((n) => Number.isInteger(n) && n >= 1900 && n <= 2100) && /año|year|periodo|período|ejercicio/i.test(name)) {
      return { kind: "year", unit: null, numbers: nums, dates: [], labels };
    }
    const fmt = formatUnit(numberFormat);
    const percentVotes = parsed.filter((p) => p?.kind === "percent").length;
    const currencyVotes = parsed.filter((p) => p?.kind === "currency").length;
    if (fmt.kind === "percent") {
      // Excel guarda porcentajes como fracción (0.25 = 25 %): se expresan en puntos porcentuales.
      return { kind: "percent", unit: "%", numbers: nums.map((n) => (n === null ? null : round(n * 100, 6))), dates: [], labels };
    }
    if (percentVotes > numCount / 2 || /(%|porcentaje|tasa|ratio)/i.test(name)) {
      return { kind: "percent", unit: "%", numbers: nums, dates: [], labels };
    }
    if (fmt.kind === "currency") return { kind: "currency", unit: fmt.unit, numbers: nums, dates: [], labels };
    if (currencyVotes > numCount / 2) {
      const unit = parsed.find((p) => p?.kind === "currency")?.unit ?? null;
      return { kind: "currency", unit, numbers: nums, dates: [], labels };
    }
    return { kind: "number", unit: null, numbers: nums, dates: [], labels };
  }

  const distinct = new Set(labels.filter(Boolean)).size;
  const avgLen = labels.filter(Boolean).reduce((a, l) => a + l.length, 0) / Math.max(nonEmpty.length, 1);
  if (avgLen <= 60 && (distinct <= 50 || distinct <= nonEmpty.length * 0.5)) {
    return { kind: "category", unit: null, numbers: [], dates: [], labels };
  }
  return { kind: "text", unit: null, numbers: [], dates: [], labels };
}

// ---------------------------------------------------------------------------
// Estadísticos
// ---------------------------------------------------------------------------

export function round(n: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function summarize(values: number[], ordered: boolean): NumericSummary | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((a, b) => a + b, 0);
  const mean = sum / values.length;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const variance = values.length > 1 ? values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1) : 0;
  const stdDev = Math.sqrt(variance);
  // Valores atípicos por rango intercuartílico.
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
  const iqr = q(0.75) - q(0.25);
  const outliers = values.length >= 8 && iqr > 0 ? values.filter((v) => v < q(0.25) - 1.5 * iqr || v > q(0.75) + 1.5 * iqr).length : 0;
  const first = values[0];
  const last = values[values.length - 1];
  return {
    count: values.length,
    sum: round(sum, 4),
    mean: round(mean, 4),
    median: round(median, 4),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdDev: round(stdDev, 4),
    first,
    last,
    changePct: ordered && first !== 0 && values.length >= 2 ? round(((last - first) / Math.abs(first)) * 100, 2) : null,
    outliers,
  };
}

// ---------------------------------------------------------------------------
// Análisis de tablas
// ---------------------------------------------------------------------------

export function computeStatistics(tables: ExtractedTable[]): StatsBundle {
  const tableStats: TableStats[] = [];
  const datasets: Dataset[] = [];
  const known = new Set<number>();
  const addKnown = (n: number | null | undefined) => {
    if (typeof n === "number" && Number.isFinite(n) && known.size < MAX_KNOWN_NUMBERS) known.add(round(n, 4));
  };

  for (const table of tables) {
    const cols = table.headers.map((h, c) =>
      classifyColumn(h, table.rows.map((r) => r[c] ?? null), table.numberFormats?.[c]),
    );
    const dateCol = cols.findIndex((c) => c.kind === "date");
    const ordinalCol = cols.findIndex(
      (c) => (c.kind === "category" || c.kind === "year") && c.labels.filter(Boolean).length > 0 && c.labels.filter(Boolean).every(isOrdinalLabel),
    );
    const ordered = dateCol >= 0 || ordinalCol >= 0;

    const columns: ColumnStats[] = cols.map((cv, idx) => {
      const name = table.headers[idx];
      const nonEmpty = cv.labels.filter(Boolean).length;
      const stats: ColumnStats = { name, index: idx, kind: cv.kind, unit: cv.unit, nonEmpty, missing: table.rows.length - nonEmpty };
      if (cv.kind === "number" || cv.kind === "currency" || cv.kind === "percent") {
        const nums = cv.numbers.filter((n): n is number => n !== null);
        stats.numeric = summarize(nums, ordered);
        nums.forEach(addKnown);
        const s = stats.numeric;
        if (s) [s.sum, s.mean, s.median, s.min, s.max, s.changePct, s.count].forEach(addKnown);
      } else if (cv.kind === "category" || cv.kind === "year") {
        const counts = countBy(cv.labels.filter(Boolean));
        stats.distinct = counts.length;
        stats.top = counts.slice(0, 8);
        counts.forEach((c) => addKnown(c.count));
      } else if (cv.kind === "date") {
        const ds = cv.dates.filter((d): d is Date => d !== null).map((d) => d.getTime());
        if (ds.length) {
          stats.dateRange = {
            from: new Date(Math.min(...ds)).toISOString().slice(0, 10),
            to: new Date(Math.max(...ds)).toISOString().slice(0, 10),
          };
        }
      }
      return stats;
    });
    addKnown(table.totalRows);

    tableStats.push({ name: table.name, source: table.source, rowCount: table.totalRows, analyzedRows: table.rows.length, columns });

    // ---- Datasets para gráficos ----
    const numericCols = columns.filter((c) => c.numeric && (c.kind === "number" || c.kind === "currency" || c.kind === "percent"));
    const perTable: Dataset[] = [];
    // Grupos de columnas compatibles: mismo tipo/unidad y magnitud comparable (un solo eje, sin escalas mezcladas).
    const numericGroups = groupCompatible(numericCols);
    const groupNumeric = () => numericGroups[0] ?? [];

    if (dateCol >= 0 && numericCols.length) {
      const ds = timeSeriesDataset(table, cols[dateCol].dates, groupNumeric(), cols);
      if (ds) perTable.push(ds);
    }

    const categoryCols = columns.filter((c) => (c.kind === "category" || c.kind === "year") && (c.distinct ?? 0) >= 2 && (c.distinct ?? 0) <= 30);
    for (const cat of categoryCols) {
      if (perTable.length >= MAX_DATASETS_PER_TABLE) break;
      if (numericCols.length) {
        // Un dataset por cada grupo compatible (p. ej. montos y porcentajes por separado).
        for (const group of numericGroups) {
          if (perTable.length >= MAX_DATASETS_PER_TABLE) break;
          const ds = categoryDataset(table, cat, group, cols);
          if (ds) perTable.push(ds);
        }
      } else {
        const counts = (cat.top ?? []).length ? countBy(cols[cat.index].labels.filter(Boolean)).slice(0, 12) : [];
        if (counts.length >= 2) {
          perTable.push({
            id: "",
            title: `Registros por ${cat.name}`,
            source: table.source,
            labels: counts.map((c) => c.value),
            series: [{ label: "Cantidad", values: counts.map((c) => c.count) }],
            suggestedType: counts.length <= 6 ? "pie" : "bar",
            unit: null,
            aggregation: "conteo",
          });
        }
      }
    }
    datasets.push(...perTable.slice(0, MAX_DATASETS_PER_TABLE));
  }

  const finalDatasets = datasets.slice(0, MAX_DATASETS).map((d, i) => ({ ...d, id: `ds${i + 1}` }));
  for (const d of finalDatasets) d.series.forEach((s) => s.values.forEach(addKnown));
  return { tables: tableStats, datasets: finalDatasets, knownNumbers: [...known] };
}

/** Magnitud máxima permitida entre series de un mismo gráfico. */
const MAX_SCALE_RATIO = 20;

function magnitude(c: ColumnStats): number {
  const n = c.numeric!;
  return Math.max(Math.abs(n.max), Math.abs(n.min), 1e-9);
}

/** Agrupa columnas numéricas por tipo/unidad y magnitud comparable (máx. 3 por grupo). */
export function groupCompatible(cols: ColumnStats[]): ColumnStats[][] {
  const groups: ColumnStats[][] = [];
  for (const c of cols) {
    const target = groups.find((g) => {
      if (g.length >= 3 || g[0].kind !== c.kind || g[0].unit !== c.unit) return false;
      const mags = [...g, c].map(magnitude);
      return Math.max(...mags) / Math.min(...mags) <= MAX_SCALE_RATIO;
    });
    if (target) target.push(c);
    else groups.push([c]);
  }
  return groups;
}

function countBy(labels: string[]): Array<{ value: string; count: number }> {
  const m = new Map<string, number>();
  for (const l of labels) m.set(l, (m.get(l) ?? 0) + 1);
  return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
}

function categoryDataset(table: ExtractedTable, cat: ColumnStats, numeric: ColumnStats[], cols: ColumnValues[]): Dataset | null {
  const labels = cols[cat.index].labels;
  const isPercent = numeric[0].kind === "percent";
  const order: string[] = [];
  const acc = new Map<string, { sums: number[]; counts: number[] }>();
  labels.forEach((label, r) => {
    if (!label) return;
    let a = acc.get(label);
    if (!a) {
      a = { sums: numeric.map(() => 0), counts: numeric.map(() => 0) };
      acc.set(label, a);
      order.push(label);
    }
    numeric.forEach((c, i) => {
      const v = cols[c.index].numbers[r];
      if (v !== null && v !== undefined) {
        a.sums[i] += v;
        a.counts[i] += 1;
      }
    });
  });
  if (order.length < 2) return null;
  const ordinal = order.every(isOrdinalLabel);
  const repeated = order.length < labels.filter(Boolean).length;
  let rows = order.map((label) => {
    const a = acc.get(label)!;
    return { label, values: a.sums.map((s, i) => (isPercent ? (a.counts[i] ? round(s / a.counts[i], 2) : 0) : round(s, 2))) };
  });
  if (!ordinal) rows = rows.sort((x, y) => y.values[0] - x.values[0]);
  rows = rows.slice(0, ordinal ? MAX_CHART_POINTS : 12);
  const allPositive = rows.every((r) => r.values.every((v) => v >= 0));
  const aggregation: Dataset["aggregation"] = !repeated ? "valor" : isPercent ? "promedio" : "suma";
  const seriesNames = numeric.map((c) => c.name);
  return {
    id: "",
    title: `${seriesNames.join(", ")} por ${cat.name}`,
    source: table.source,
    labels: rows.map((r) => r.label),
    series: numeric.map((c, i) => ({ label: c.name, values: rows.map((r) => r.values[i]) })),
    suggestedType: ordinal ? (numeric.length === 1 ? "area" : "line") : numeric.length === 1 && rows.length <= 6 && allPositive && !isPercent ? "pie" : "bar",
    unit: numeric[0].unit,
    aggregation,
  };
}

function timeSeriesDataset(table: ExtractedTable, dates: Array<Date | null>, numeric: ColumnStats[], cols: ColumnValues[]): Dataset | null {
  if (!numeric.length) return null;
  const valid = dates.map((d, r) => ({ d, r })).filter((x): x is { d: Date; r: number } => x.d !== null);
  if (valid.length < 2) return null;
  const times = valid.map((x) => x.d.getTime());
  const spanDays = (Math.max(...times) - Math.min(...times)) / 86400000;
  const granularity: "day" | "month" | "year" = spanDays > 365 * 3 ? "year" : spanDays > 62 ? "month" : "day";
  const keyOf = (d: Date) =>
    granularity === "year"
      ? `${d.getUTCFullYear()}`
      : granularity === "month"
        ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
        : d.toISOString().slice(0, 10);
  const labelOf = (key: string) => {
    if (granularity === "month") {
      const [y, m] = key.split("-");
      return `${MONTHS_ES[Number(m) - 1]} ${y}`;
    }
    return key;
  };
  const isPercent = numeric[0].kind === "percent";
  const acc = new Map<string, { sums: number[]; counts: number[] }>();
  for (const { d, r } of valid) {
    const key = keyOf(d);
    const a = acc.get(key) ?? { sums: numeric.map(() => 0), counts: numeric.map(() => 0) };
    numeric.forEach((c, i) => {
      const v = cols[c.index].numbers[r];
      if (v !== null && v !== undefined) {
        a.sums[i] += v;
        a.counts[i] += 1;
      }
    });
    acc.set(key, a);
  }
  let keys = [...acc.keys()].sort();
  if (keys.length < 2) return null;
  if (keys.length > MAX_CHART_POINTS) keys = keys.slice(-MAX_CHART_POINTS);
  const repeated = keys.length < valid.length;
  const gLabel = granularity === "year" ? "año" : granularity === "month" ? "mes" : "día";
  return {
    id: "",
    title: `${numeric.map((c) => c.name).join(", ")} por ${gLabel}`,
    source: table.source,
    labels: keys.map(labelOf),
    series: numeric.map((c, i) => ({
      label: c.name,
      values: keys.map((k) => {
        const a = acc.get(k)!;
        return isPercent ? (a.counts[i] ? round(a.sums[i] / a.counts[i], 2) : 0) : round(a.sums[i], 2);
      }),
    })),
    suggestedType: numeric.length === 1 ? "area" : "line",
    unit: numeric[0].unit,
    aggregation: !repeated ? "valor" : isPercent ? "promedio" : "suma",
  };
}

// ---------------------------------------------------------------------------
// Representación textual para el prompt
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(round(n, 4));
}

export function statsToText(bundle: StatsBundle): string {
  const lines: string[] = [];
  for (const t of bundle.tables) {
    lines.push(`## ${t.source} — ${t.rowCount} filas${t.analyzedRows < t.rowCount ? ` (analizadas ${t.analyzedRows})` : ""}`);
    for (const c of t.columns) {
      if (c.kind === "empty") continue;
      const unit = c.unit ? ` [${c.unit}]` : "";
      if (c.numeric) {
        const s = c.numeric;
        lines.push(
          `- ${c.name} (${c.kind}${unit}): n=${s.count}, suma=${fmt(s.sum)}, promedio=${fmt(s.mean)}, mediana=${fmt(s.median)}, mín=${fmt(s.min)}, máx=${fmt(s.max)}, desv.est=${fmt(s.stdDev)}` +
            (s.changePct !== null ? `, primero=${fmt(s.first)}, último=${fmt(s.last)}, variación=${fmt(s.changePct)}%` : "") +
            (s.outliers ? `, atípicos=${s.outliers}` : "") +
            (c.missing ? `, vacíos=${c.missing}` : ""),
        );
      } else if (c.top) {
        lines.push(`- ${c.name} (${c.kind}): ${c.distinct} valores distintos; más frecuentes: ${c.top.slice(0, 5).map((x) => `${x.value} (${x.count})`).join(", ")}`);
      } else if (c.dateRange) {
        lines.push(`- ${c.name} (fecha): desde ${c.dateRange.from} hasta ${c.dateRange.to}`);
      } else {
        lines.push(`- ${c.name} (${c.kind})`);
      }
    }
  }
  if (bundle.datasets.length) {
    lines.push("", "## Datasets calculados disponibles para gráficos (usar su id en datasetId)");
    for (const d of bundle.datasets) {
      const preview = d.labels
        .slice(0, 12)
        .map((l, i) => `${l}: ${d.series.map((s) => fmt(s.values[i])).join(" / ")}`)
        .join("; ");
      lines.push(
        `- ${d.id}: "${d.title}" (${d.source}; agregación: ${d.aggregation}; tipo sugerido: ${d.suggestedType}${d.unit ? `; unidad: ${d.unit}` : ""}; series: ${d.series.map((s) => s.label).join(", ")}) → ${preview}${d.labels.length > 12 ? "; …" : ""}`,
      );
    }
  }
  return lines.join("\n");
}
