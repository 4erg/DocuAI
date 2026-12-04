import "server-only";
import OpenAI from "openai";
import { getConfig } from "./config";
import { AppError } from "./errors";
import type { AnalysisMode } from "./modes";
import { buildInstructions } from "./prompts";
import { ANALYSIS_JSON_SCHEMA, RawAnalysisSchema, type RawAnalysis } from "./schema";

/**
 * Integración con OpenAI mediante la Responses API.
 * - Una sola llamada por análisis.
 * - Salida estructurada con JSON Schema estricto + validación Zod.
 * - store:false → OpenAI no conserva la respuesta para recuperarla después.
 * - La API Key solo se lee en el servidor desde process.env.
 */

export interface AiCallResult {
  analysis: RawAnalysis;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export type AiInput =
  | { kind: "text"; userMessage: string }
  | { kind: "pdf"; fileName: string; pdfBase64: string; userMessage: string };

let client: OpenAI | null = null;
let clientKey = "";

function getClient(): OpenAI {
  const cfg = getConfig();
  if (!cfg.openaiApiKey) {
    throw new AppError("AI_NOT_CONFIGURED", "El servicio de análisis no está configurado. Contacta al administrador.");
  }
  if (!client || clientKey !== cfg.openaiApiKey) {
    client = new OpenAI({ apiKey: cfg.openaiApiKey, timeout: cfg.openaiTimeoutMs, maxRetries: 1 });
    clientKey = cfg.openaiApiKey;
  }
  return client;
}

export async function callOpenAI(input: AiInput, mode: AnalysisMode, signal?: AbortSignal): Promise<AiCallResult> {
  const cfg = getConfig();
  const openai = getClient();

  const content: OpenAI.Responses.ResponseInputContent[] =
    input.kind === "pdf"
      ? [
          { type: "input_file", filename: input.fileName, file_data: `data:application/pdf;base64,${input.pdfBase64}` },
          { type: "input_text", text: input.userMessage },
        ]
      : [{ type: "input_text", text: input.userMessage }];

  let response: OpenAI.Responses.Response;
  try {
    response = await openai.responses.create(
      {
        model: cfg.openaiModel,
        instructions: buildInstructions(mode),
        input: [{ role: "user", content }],
        max_output_tokens: cfg.maxOutputTokens,
        store: false,
        text: {
          format: {
            type: "json_schema",
            name: "document_analysis",
            schema: ANALYSIS_JSON_SCHEMA,
            strict: true,
          },
        },
      },
      { signal },
    );
  } catch (err) {
    throw mapOpenAIError(err);
  }

  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason;
    if (reason === "max_output_tokens") {
      throw new AppError(
        "AI_BAD_RESPONSE",
        "El análisis superó el límite de respuesta configurado (MAX_OUTPUT_TOKENS). Aumenta el límite o usa un documento más corto.",
      );
    }
    if (reason === "content_filter") {
      throw new AppError("AI_REFUSAL", "El proveedor de IA bloqueó el análisis de este contenido por sus políticas de uso.");
    }
  }
  if (response.status === "failed") {
    throw new AppError("AI_UNAVAILABLE", "El servicio de IA no pudo completar el análisis. Inténtalo nuevamente en unos minutos.");
  }

  for (const item of response.output ?? []) {
    if (item.type === "message") {
      for (const part of item.content) {
        if (part.type === "refusal") {
          throw new AppError("AI_REFUSAL", "El modelo de IA rechazó analizar este documento.");
        }
      }
    }
  }

  const text = response.output_text;
  if (!text) throw new AppError("AI_BAD_RESPONSE", "El servicio de IA devolvió una respuesta vacía.");

  return {
    analysis: parseAnalysisJson(text),
    model: response.model ?? cfg.openaiModel,
    inputTokens: response.usage?.input_tokens,
    outputTokens: response.usage?.output_tokens,
  };
}

export function parseAnalysisJson(text: string): RawAnalysis {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AppError("AI_BAD_RESPONSE", "La respuesta del servicio de IA no tiene un formato válido.");
  }
  const parsed = RawAnalysisSchema.safeParse(json);
  if (!parsed.success) {
    throw new AppError("AI_BAD_RESPONSE", "La respuesta del servicio de IA no cumple la estructura esperada.");
  }
  return parsed.data;
}

/** Traduce errores del SDK a mensajes seguros en español. Nunca incluye la API Key. */
export function mapOpenAIError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof OpenAI.APIConnectionTimeoutError) {
    return new AppError("AI_TIMEOUT", "El servicio de IA tardó demasiado en responder. Inténtalo con un documento más corto o más tarde.");
  }
  if (err instanceof OpenAI.APIUserAbortError) {
    return new AppError("AI_TIMEOUT", "El análisis fue cancelado.");
  }
  if (err instanceof OpenAI.APIConnectionError) {
    return new AppError("AI_UNAVAILABLE", "No se pudo conectar con el servicio de IA. Verifica la conectividad del servidor.");
  }
  if (err instanceof OpenAI.APIError) {
    const code = (err.code ?? "") as string;
    switch (err.status) {
      case 401:
        return new AppError("AI_AUTH", "La credencial del servicio de IA no es válida. Contacta al administrador.");
      case 403:
        return new AppError("AI_AUTH", "La cuenta del servicio de IA no tiene permisos para este modelo u operación.");
      case 404:
        return new AppError("AI_MODEL", "El modelo de IA configurado no existe o no está disponible para esta cuenta.");
      case 429:
        if (code === "insufficient_quota") {
          return new AppError("AI_QUOTA", "La cuenta del servicio de IA no tiene saldo o cuota disponible. Contacta al administrador.");
        }
        return new AppError("AI_RATE_LIMIT", "El servicio de IA está recibiendo demasiadas solicitudes. Inténtalo en unos minutos.");
      case 400:
        if (/context|too long|maximum/i.test(err.message)) {
          return new AppError("LIMIT_EXCEEDED", "El documento es demasiado extenso para el modelo configurado.");
        }
        if (/model|json_schema|response_format|text\.format/i.test(err.message)) {
          return new AppError("AI_MODEL", "El modelo configurado no admite esta solicitud (salidas estructuradas o archivos). Revisa OPENAI_MODEL.");
        }
        return new AppError("AI_BAD_RESPONSE", "El servicio de IA rechazó la solicitud.");
      default:
        if ((err.status ?? 0) >= 500) {
          return new AppError("AI_UNAVAILABLE", "El servicio de IA no está disponible en este momento. Inténtalo más tarde.");
        }
    }
  }
  return new AppError("AI_UNAVAILABLE", "No se pudo completar el análisis con el servicio de IA.");
}
