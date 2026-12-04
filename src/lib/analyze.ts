import "server-only";
import type { AnalysisResponse, AnalysisStage, DocumentInfo } from "@/types/analysis";
import { getConfig } from "./config";
import { buildDocumentContent } from "./content";
import { AppError } from "./errors";
import { generateMockAnalysis } from "./mock";
import { DEFAULT_MODE, type AnalysisMode } from "./modes";
import { callOpenAI, type AiCallResult } from "./openai";
import { extractDocument, isEmptyDocument } from "./parsers";
import { extractNumbers, postprocessAnalysis } from "./postprocess";
import { buildUserMessage, VISION_USER_MESSAGE } from "./prompts";
import { consumeDailyQuota, getCached, hashBuffer, refundDailyQuota, setCached, beginInFlight } from "./security";
import { computeStatistics } from "./statistics";
import { validateFile } from "./validation";

export interface RunAnalysisOptions {
  fileName: string;
  buffer: Buffer;
  mode?: AnalysisMode;
  onStage?: (stage: AnalysisStage) => void;
  signal?: AbortSignal;
}

export async function runAnalysis({ fileName, buffer, mode = DEFAULT_MODE, onStage, signal }: RunAnalysisOptions): Promise<AnalysisResponse> {
  const started = Date.now();
  const cfg = getConfig();
  const stage = (s: AnalysisStage) => onStage?.(s);

  // 1) Validación (formato real, tamaño, límites de descompresión)
  stage("validating");
  const safeName = sanitizeFileName(fileName);
  const validated = validateFile(safeName, buffer, {
    maxFileSizeBytes: cfg.maxFileSizeMb * 1024 * 1024,
    maxUncompressedBytes: cfg.maxUncompressedMb * 1024 * 1024,
    maxZipEntries: cfg.maxZipEntries,
  });

  // Caché por contenido: evita pagar dos veces el mismo análisis.
  const cacheKey = `${hashBuffer(buffer)}:${mode}:${cfg.openaiModel}:${cfg.mockAi ? "mock" : "real"}`;
  const cached = getCached<AnalysisResponse>(cacheKey);
  if (cached) {
    stage("done");
    return {
      ...cached,
      document: { ...cached.document, fileName: safeName },
      meta: { ...cached.meta, cached: true, durationMs: Date.now() - started },
    };
  }
  const endInFlight = beginInFlight(cacheKey);

  try {
    // 2) Extracción
    stage("extracting");
    const doc = await extractDocument(
      buffer,
      validated.fileType,
      {
        maxPdfPages: cfg.maxPdfPages,
        maxRowsPerSheet: cfg.maxRowsPerSheet,
        maxSheets: cfg.maxSheets,
        maxSlides: cfg.maxSlides,
        maxUncompressedBytes: cfg.maxUncompressedMb * 1024 * 1024,
      },
      validated.zipEntries,
    );

    let useVision = false;
    if (doc.fileType === "pdf" && doc.scanned && isEmptyDocument(doc)) {
      const pages = doc.pages ?? 0;
      if (!cfg.enablePdfVisionFallback) {
        throw new AppError(
          "SCANNED_DOCUMENT",
          "El PDF no contiene texto extraíble (parece un documento escaneado o una imagen). Usa un PDF con texto seleccionable.",
        );
      }
      if (pages > cfg.pdfVisionMaxPages || buffer.length > cfg.pdfVisionMaxSizeMb * 1024 * 1024) {
        throw new AppError(
          "SCANNED_DOCUMENT",
          `El PDF parece escaneado y excede los límites de lectura visual (${cfg.pdfVisionMaxPages} páginas / ${cfg.pdfVisionMaxSizeMb} MB).`,
        );
      }
      useVision = true;
    } else if (isEmptyDocument(doc)) {
      throw new AppError("EMPTY_DOCUMENT", "El documento no contiene texto ni datos que puedan analizarse.");
    }

    const stats = doc.tables.length ? computeStatistics(doc.tables) : null;
    const content = buildDocumentContent(doc, stats, safeName, cfg.maxInputTokens);

    const extraLimitations: string[] = [...doc.warnings];
    if (content.truncated) {
      extraLimitations.push(
        "El documento es extenso: se analizó una selección representativa del contenido dentro del límite de procesamiento configurado.",
      );
    }
    if (doc.tables.some((t) => t.totalRows > 25)) {
      extraLimitations.push("En tablas grandes la IA recibió estadísticas calculadas y una muestra de filas, no todas las filas.");
    }
    if (doc.scanned && !useVision && doc.fileType === "pdf") {
      extraLimitations.push("Parte del PDF tiene poco texto extraíble; algunas páginas podrían ser imágenes no analizadas.");
    }

    // 3) Análisis con IA (una sola llamada)
    stage("analyzing");
    let ai: AiCallResult;
    if (cfg.mockAi) {
      ai = { analysis: generateMockAnalysis(doc, stats, safeName), model: "simulado" };
    } else {
      consumeDailyQuota();
      try {
        ai = await callOpenAI(
          useVision
            ? { kind: "pdf", fileName: safeName, pdfBase64: buffer.toString("base64"), userMessage: VISION_USER_MESSAGE }
            : { kind: "text", userMessage: buildUserMessage(content.text, []) },
          mode,
          signal,
        );
      } catch (err) {
        if (err instanceof AppError && ["AI_NOT_CONFIGURED", "AI_AUTH", "AI_UNAVAILABLE"].includes(err.code)) refundDailyQuota();
        throw err;
      }
    }

    // 4) Validación y preparación de resultados
    stage("generating");
    const textForVerification = doc.sections.map((s) => s.text).join("\n");
    const analysis = postprocessAnalysis(ai.analysis, {
      stats,
      textNumbers: extractNumbers(textForVerification),
      extraLimitations,
      visionMode: useVision,
      mode,
    });

    const document: DocumentInfo = {
      fileName: safeName,
      fileType: validated.fileType,
      sizeBytes: buffer.length,
      pages: doc.pages,
      slides: doc.slides,
      sheets: doc.sheets,
      characters: doc.sections.reduce((n, s) => n + s.text.length, 0),
      tablesDetected: doc.tables.length,
      truncated: content.truncated,
      usedVision: useVision,
    };

    const result: AnalysisResponse = {
      analysis,
      document,
      meta: {
        model: ai.model,
        mode,
        mock: cfg.mockAi,
        cached: false,
        durationMs: Date.now() - started,
        generatedAt: new Date().toISOString(),
        inputTokens: ai.inputTokens,
        outputTokens: ai.outputTokens,
      },
    };
    setCached(cacheKey, result);
    stage("done");
    return result;
  } finally {
    endInFlight();
  }
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "documento";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_").trim().slice(-150);
  return cleaned || "documento";
}
