import { runAnalysis } from "@/lib/analyze";
import { getConfig } from "@/lib/config";
import { AppError, toAppError } from "@/lib/errors";
import { parseMode, type AnalysisMode } from "@/lib/modes";
import { acquireSlot, enforceAnalyzeRateLimit, getClientIp, isRequestAuthorized } from "@/lib/security";
import type { AnalyzeStreamEvent } from "@/types/analysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Margen para la codificación multipart sobre el tamaño del archivo. */
const MULTIPART_OVERHEAD = 1024 * 1024;

function jsonError(err: AppError, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(
    { error: { code: err.code, message: err.message } },
    { status: err.status, headers: { "Cache-Control": "no-store", ...extraHeaders } },
  );
}

function logEvent(data: Record<string, unknown>) {
  // Solo metadatos: nunca contenido del documento ni de la respuesta de la IA.
  console.info(JSON.stringify({ ts: new Date().toISOString(), ...data }));
}

export async function POST(request: Request): Promise<Response> {
  const cfg = getConfig();

  if (!isRequestAuthorized(request.headers)) {
    return jsonError(new AppError("UNAUTHORIZED", "Tu sesión expiró o no tienes acceso. Ingresa la contraseña nuevamente."));
  }

  const ip = getClientIp(request.headers);
  try {
    enforceAnalyzeRateLimit(ip);
  } catch (err) {
    return jsonError(toAppError(err), { "Retry-After": "60" });
  }

  const maxBytes = cfg.maxFileSizeMb * 1024 * 1024;
  const contentLength = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return jsonError(new AppError("NO_FILE", "No se recibió ningún archivo."));
  }
  if (contentLength > maxBytes + MULTIPART_OVERHEAD) {
    return jsonError(new AppError("FILE_TOO_LARGE", `El archivo supera el tamaño máximo permitido (${cfg.maxFileSizeMb} MB).`));
  }

  let release: () => void;
  try {
    release = acquireSlot();
  } catch (err) {
    return jsonError(toAppError(err), { "Retry-After": "10" });
  }

  let file: File;
  let mode: AnalysisMode;
  try {
    const form = await request.formData();
    mode = parseMode(form.get("mode"));
    const value = form.get("file");
    if (!(value instanceof File)) throw new AppError("NO_FILE", "No se recibió ningún archivo.");
    if (value.size > maxBytes) {
      throw new AppError("FILE_TOO_LARGE", `El archivo supera el tamaño máximo permitido (${cfg.maxFileSizeMb} MB).`);
    }
    file = value;
  } catch (err) {
    release();
    const appErr = err instanceof AppError ? err : new AppError("INVALID_FILE", "No se pudo leer el archivo enviado.");
    return jsonError(appErr);
  }

  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AnalyzeStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // cliente desconectado
        }
      };
      const started = Date.now();
      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const result = await runAnalysis({
          fileName: file.name,
          buffer,
          mode,
          signal: abort.signal,
          onStage: (stage) => send({ type: "stage", stage }),
        });
        send({ type: "result", data: result });
        logEvent({
          event: "analysis_ok",
          fileType: result.document.fileType,
          mode,
          sizeBytes: result.document.sizeBytes,
          durationMs: Date.now() - started,
          mock: result.meta.mock,
          cached: result.meta.cached,
          inputTokens: result.meta.inputTokens,
          outputTokens: result.meta.outputTokens,
        });
      } catch (err) {
        const appErr = toAppError(err);
        if (appErr.code === "INTERNAL") {
          // Se registra el tipo de error, no el contenido.
          console.error(JSON.stringify({ event: "analysis_internal_error", name: (err as Error)?.name, message: (err as Error)?.message?.slice(0, 200) }));
        }
        logEvent({ event: "analysis_error", code: appErr.code, durationMs: Date.now() - started });
        send({ type: "error", code: appErr.code, message: appErr.message });
      } finally {
        release();
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
