import type { AnalysisMode } from "@/lib/modes";

/**
 * Tipos compartidos entre servidor y cliente. No contienen secretos.
 */

export type SupportedFileType = "pdf" | "docx" | "xlsx" | "xls" | "pptx" | "csv" | "txt";

export type ChartType = "bar" | "line" | "pie" | "area";

export type InsightType = "positive" | "negative" | "neutral" | "warning";

export interface Finding {
  title: string;
  description: string;
  source: string | null;
  /** "hecho" = dato explícito del documento; "interpretación" = inferencia del analista. */
  nature: "hecho" | "interpretación";
}

export interface Metric {
  label: string;
  value: number;
  unit: string | null;
  formattedValue: string;
  description: string;
  source: string | null;
  /** true si el valor se encontró en el documento o en las estadísticas calculadas por el backend. */
  verified: boolean;
}

export interface Insight {
  title: string;
  description: string;
  type: InsightType;
  source: string | null;
}

export interface ChartSeries {
  key: string;
  label: string;
}

export interface Chart {
  id: string;
  title: string;
  description: string;
  type: ChartType;
  xKey: string;
  series: ChartSeries[];
  data: Array<Record<string, string | number | null>>;
  source: string | null;
  /** "backend" = datos calculados localmente a partir del documento; "documento" = cifras citadas en el texto y verificadas. */
  origin: "backend" | "documento";
  unit: string | null;
}

export interface ActionItem {
  task: string;
  owner: string | null;
  deadline: string | null;
  priority: "alta" | "media" | "baja";
  source: string | null;
}

export interface DocumentInfo {
  fileName: string;
  fileType: SupportedFileType;
  sizeBytes: number;
  pages?: number;
  slides?: number;
  sheets?: string[];
  characters: number;
  tablesDetected: number;
  truncated: boolean;
  usedVision: boolean;
}

export interface AnalysisResult {
  title: string;
  documentType: string;
  language: string;
  topic: string;
  summary: string;
  executiveSummary: string;
  keyPoints: string[];
  findings: Finding[];
  hasStatistics: boolean;
  metrics: Metric[];
  insights: Insight[];
  charts: Chart[];
  actionItems: ActionItem[];
  conclusions: string[];
  limitations: string[];
  informationSufficient: boolean;
}

export interface AnalysisResponse {
  analysis: AnalysisResult;
  document: DocumentInfo;
  meta: {
    model: string;
    mode: AnalysisMode;
    mock: boolean;
    cached: boolean;
    durationMs: number;
    generatedAt: string;
    inputTokens?: number;
    outputTokens?: number;
  };
}

export type AnalysisStage = "validating" | "extracting" | "analyzing" | "generating" | "done";

/** Eventos NDJSON emitidos por POST /api/analyze. */
export type AnalyzeStreamEvent =
  | { type: "stage"; stage: AnalysisStage }
  | { type: "result"; data: AnalysisResponse }
  | { type: "error"; code: string; message: string };

export interface PublicAppSettings {
  maxFileSizeMb: number;
  mock: boolean;
  model: string;
  authRequired: boolean;
}
