"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Ban, FileWarning, FileX2, Loader2, Lock, ServerCrash, ShieldCheck, Sparkles } from "lucide-react";
import type { AnalysisResponse, AnalysisStage, AnalyzeStreamEvent, PublicAppSettings } from "@/types/analysis";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/upload/dropzone";
import { ModeSelector } from "@/components/upload/mode-selector";
import { ProgressSteps } from "@/components/upload/progress-steps";
import { AnalysisResults } from "@/components/analysis/results";
import { SiteHeader } from "@/components/site-header";
import { LoginForm } from "@/components/login-form";
import { getExtension, isSupportedExtension } from "@/lib/formats";
import { DEFAULT_MODE, MODE_INFO, type AnalysisMode } from "@/lib/modes";

type Status = "idle" | "selected" | "processing" | "success" | "error";

interface UiError {
  code: string;
  message: string;
}

const ERROR_TITLES: Record<string, { title: string; icon: React.ComponentType<{ className?: string }> }> = {
  UNSUPPORTED_FORMAT: { title: "Formato no compatible", icon: Ban },
  INVALID_FILE: { title: "Archivo no válido", icon: FileWarning },
  FILE_TOO_LARGE: { title: "Archivo demasiado grande", icon: FileWarning },
  EMPTY_DOCUMENT: { title: "Documento vacío", icon: FileX2 },
  SCANNED_DOCUMENT: { title: "Documento sin texto extraíble", icon: FileX2 },
  CORRUPT_FILE: { title: "Archivo dañado", icon: FileWarning },
  ENCRYPTED_FILE: { title: "Documento protegido", icon: Lock },
  NETWORK: { title: "Sin conexión con el servidor", icon: ServerCrash },
};

function errorTitle(code: string) {
  if (ERROR_TITLES[code]) return ERROR_TITLES[code];
  if (code.startsWith("AI_") || ["BUSY", "RATE_LIMITED", "DAILY_LIMIT"].includes(code)) {
    return { title: "Servicio de análisis no disponible", icon: ServerCrash };
  }
  return { title: "No se pudo completar el análisis", icon: AlertCircle };
}

function StepLabel({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
      <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">{n}</span>
      {children}
    </p>
  );
}

export function DocuAiApp({ settings, initiallyAuthorized }: { settings: PublicAppSettings; initiallyAuthorized: boolean }) {
  const [authorized, setAuthorized] = useState(initiallyAuthorized);
  const [status, setStatus] = useState<Status>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<AnalysisMode>(DEFAULT_MODE);
  const [stage, setStage] = useState<AnalysisStage | null>(null);
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  useEffect(() => {
    if (status === "success") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [status]);

  const selectFile = useCallback(
    (f: File) => {
      setResult(null);
      setStage(null);
      const ext = getExtension(f.name);
      const reject = (e: UiError) => {
        setFile(null);
        setError(e);
        setStatus("error");
      };
      if (!isSupportedExtension(ext)) {
        return reject({ code: "UNSUPPORTED_FORMAT", message: "Usa PDF, Word (.docx), Excel (.xlsx, .xls), PowerPoint (.pptx), CSV o TXT." });
      }
      if (f.size > settings.maxFileSizeMb * 1024 * 1024) {
        return reject({ code: "FILE_TOO_LARGE", message: `El archivo supera el tamaño máximo permitido (${settings.maxFileSizeMb} MB).` });
      }
      if (f.size === 0) return reject({ code: "EMPTY_DOCUMENT", message: "El archivo está vacío." });
      setError(null);
      setFile(f);
      setStatus("selected");
    },
    [settings.maxFileSizeMb],
  );

  const reset = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    setFile(null);
    setResult(null);
    setError(null);
    setStage(null);
    setStatus("idle");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const analyze = useCallback(
    async (modeOverride?: AnalysisMode) => {
      if (!file || inFlight.current) return; // evita solicitudes duplicadas
      const runMode = modeOverride ?? mode;
      if (modeOverride) setMode(modeOverride);
      const controller = new AbortController();
      inFlight.current = controller;
      setStatus("processing");
      setStage(null);
      setError(null);
      setResult(null);
      window.scrollTo({ top: 0, behavior: "smooth" });

      const fail = (e: UiError) => {
        if (e.code === "UNAUTHORIZED") setAuthorized(false);
        setError(e);
        setStatus("error");
      };

      try {
        const body = new FormData();
        body.append("file", file);
        body.append("mode", runMode);
        const res = await fetch("/api/analyze", { method: "POST", body, signal: controller.signal });
        const contentType = res.headers.get("content-type") ?? "";
        if (!res.ok || !contentType.includes("ndjson") || !res.body) {
          let payload: { error?: UiError } = {};
          try {
            payload = await res.json();
          } catch {
            // respuesta no JSON (p. ej. 413 del proxy)
          }
          if (res.status === 413 && !payload.error) {
            fail({ code: "FILE_TOO_LARGE", message: "El servidor rechazó el archivo por su tamaño." });
          } else {
            fail(payload.error ?? { code: "INTERNAL", message: `El servidor respondió con un error (${res.status}).` });
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finished = false;
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line) continue;
            const event = JSON.parse(line) as AnalyzeStreamEvent;
            if (event.type === "stage") setStage(event.stage);
            else if (event.type === "result") {
              setResult(event.data);
              setStage("done");
              setStatus("success");
              finished = true;
            } else if (event.type === "error") {
              fail({ code: event.code, message: event.message });
              finished = true;
            }
          }
        }
        if (!finished) fail({ code: "NETWORK", message: "La conexión se interrumpió antes de recibir el resultado. Inténtalo nuevamente." });
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        fail({ code: "NETWORK", message: "No se pudo contactar al servidor. Verifica tu conexión e inténtalo nuevamente." });
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [file, mode],
  );

  const processing = status === "processing";
  const showResults = status === "success" && result;

  return (
    <>
      <SiteHeader mock={settings.mock} showLogout={settings.authRequired && authorized} onLogout={() => setAuthorized(false)} />
      <main className={`mx-auto flex w-full flex-1 flex-col gap-6 px-4 pb-16 sm:px-6 ${showResults ? "max-w-6xl pt-6" : "max-w-3xl pt-10 sm:pt-14"}`}>
        {!authorized ? (
          <LoginForm onSuccess={() => setAuthorized(true)} />
        ) : showResults ? (
          <AnalysisResults result={result} onReset={reset} onReanalyze={file ? (m) => void analyze(m) : undefined} />
        ) : (
          <>
            <div className="no-print text-center">
              <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Comprende tus documentos en segundos</h1>
              <p className="mx-auto mt-3 max-w-xl text-pretty text-base text-muted-foreground">
                Sube un documento y obtén resúmenes, hallazgos e información relevante mediante inteligencia artificial.
              </p>
            </div>

            <section className="no-print overflow-hidden rounded-2xl border bg-card shadow-sm" aria-label="Nuevo análisis">
              {settings.mock && (
                <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <AlertCircle className="size-4 shrink-0" aria-hidden />
                  <span>
                    <strong className="font-medium">Modo simulado activo:</strong> resultados generados localmente sin IA, sin consumo de la API.
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-7 p-5 sm:p-7">
                <div>
                  <StepLabel n={1}>Elige el documento</StepLabel>
                  <Dropzone file={file} disabled={processing} maxFileSizeMb={settings.maxFileSizeMb} onSelect={selectFile} onClear={reset} />
                </div>

                <div>
                  <StepLabel n={2}>¿Qué quieres obtener?</StepLabel>
                  <ModeSelector value={mode} onChange={setMode} disabled={processing} />
                </div>

                {processing && <ProgressSteps stage={stage} uploading={!stage} />}

                {status === "error" && error && <ErrorPanel error={error} onRetry={file ? () => void analyze() : undefined} onReset={reset} />}
              </div>

              <div className="flex flex-col-reverse items-stretch gap-3 border-t bg-muted/40 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
                  El contenido necesario se procesa mediante OpenAI. Los archivos no se almacenan.
                </p>
                <Button size="lg" className="h-10 px-5 sm:min-w-52" disabled={!file || processing} onClick={() => void analyze()}>
                  {processing ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {processing ? "Analizando…" : `Analizar · ${MODE_INFO[mode].label}`}
                </Button>
              </div>
            </section>
          </>
        )}
      </main>
      <footer className="no-print border-t bg-card/60 py-5 text-center text-xs text-muted-foreground">
        DocuAI · Analizador inteligente de documentos · Los resultados generados por IA pueden contener errores.
      </footer>
    </>
  );
}

function ErrorPanel({ error, onRetry, onReset }: { error: UiError; onRetry?: () => void; onReset: () => void }) {
  const { title, icon: Icon } = errorTitle(error.code);
  const retryable = onRetry && (error.code.startsWith("AI_") || ["NETWORK", "BUSY", "INTERNAL"].includes(error.code));
  return (
    <Alert variant="destructive" className="animate-fade-up" role="alert">
      <Icon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{error.message}</p>
        <div className="mt-3 flex gap-2">
          {retryable && (
            <Button size="sm" variant="outline" onClick={onRetry}>
              Reintentar
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onReset}>
            Elegir otro archivo
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
