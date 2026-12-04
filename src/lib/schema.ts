import { z } from "zod";

/**
 * Esquema de la respuesta "cruda" del modelo. Se valida con Zod y se envía a
 * OpenAI como JSON Schema estricto (Structured Outputs). Ambos deben mantenerse
 * sincronizados: hay un test que lo verifica.
 *
 * Los límites de cantidad (máx. hallazgos, gráficos, etc.) se aplican en el
 * post-procesamiento recortando listas, para no rechazar respuestas válidas.
 */

const nullableString = z.string().nullable();

export const RawAnalysisSchema = z.object({
  title: z.string(),
  documentType: z.string(),
  language: z.string(),
  topic: z.string(),
  summary: z.string(),
  executiveSummary: z.string(),
  keyPoints: z.array(z.string()),
  findings: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      source: nullableString,
      nature: z.enum(["hecho", "interpretación"]),
    }),
  ),
  hasStatistics: z.boolean(),
  metrics: z.array(
    z.object({
      label: z.string(),
      value: z.number(),
      unit: nullableString,
      formattedValue: z.string(),
      description: z.string(),
      source: nullableString,
    }),
  ),
  insights: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      type: z.enum(["positive", "negative", "neutral", "warning"]),
      source: nullableString,
    }),
  ),
  charts: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      type: z.enum(["bar", "line", "pie", "area"]),
      datasetId: nullableString,
      labels: z.array(z.string()),
      series: z.array(z.object({ label: z.string(), values: z.array(z.number()) })),
      unit: nullableString,
      source: nullableString,
    }),
  ),
  actionItems: z.array(
    z.object({
      task: z.string(),
      owner: nullableString,
      deadline: nullableString,
      priority: z.enum(["alta", "media", "baja"]),
      source: nullableString,
    }),
  ),
  conclusions: z.array(z.string()),
  limitations: z.array(z.string()),
  informationSufficient: z.boolean(),
});

export type RawAnalysis = z.infer<typeof RawAnalysisSchema>;

// ---------------------------------------------------------------------------
// JSON Schema estricto para la Responses API (text.format = json_schema).
// En modo strict: todas las propiedades son requeridas y additionalProperties=false.
// ---------------------------------------------------------------------------

const S = { type: "string" } as const;
const NS = { type: ["string", "null"] } as const;
const B = { type: "boolean" } as const;
const N = { type: "number" } as const;
const arr = (items: object) => ({ type: "array", items });
const obj = (properties: Record<string, object>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const ANALYSIS_JSON_SCHEMA = obj({
  title: S,
  documentType: S,
  language: S,
  topic: S,
  summary: S,
  executiveSummary: S,
  keyPoints: arr(S),
  findings: arr(
    obj({ title: S, description: S, source: NS, nature: { type: "string", enum: ["hecho", "interpretación"] } }),
  ),
  hasStatistics: B,
  metrics: arr(obj({ label: S, value: N, unit: NS, formattedValue: S, description: S, source: NS })),
  insights: arr(
    obj({
      title: S,
      description: S,
      type: { type: "string", enum: ["positive", "negative", "neutral", "warning"] },
      source: NS,
    }),
  ),
  charts: arr(
    obj({
      title: S,
      description: S,
      type: { type: "string", enum: ["bar", "line", "pie", "area"] },
      datasetId: NS,
      labels: arr(S),
      series: arr(obj({ label: S, values: arr(N) })),
      unit: NS,
      source: NS,
    }),
  ),
  actionItems: arr(
    obj({ task: S, owner: NS, deadline: NS, priority: { type: "string", enum: ["alta", "media", "baja"] }, source: NS }),
  ),
  conclusions: arr(S),
  limitations: arr(S),
  informationSufficient: B,
}) as Record<string, unknown>;

export const LIMITS = {
  keyPoints: 8,
  findings: 8,
  metrics: 8,
  insights: 6,
  charts: 4,
  conclusions: 6,
  actionItems: 12,
  limitations: 8,
  chartPoints: 40,
  chartSeries: 4,
  textField: 4000,
  shortField: 300,
} as const;
