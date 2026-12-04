"use client";

import { Check, Loader2 } from "lucide-react";
import type { AnalysisStage } from "@/types/analysis";
import { cn } from "@/lib/utils";

export const STAGES: Array<{ id: AnalysisStage; label: string }> = [
  { id: "validating", label: "Validando documento" },
  { id: "extracting", label: "Extrayendo contenido" },
  { id: "analyzing", label: "Analizando información" },
  { id: "generating", label: "Generando resultados" },
  { id: "done", label: "Análisis completado" },
];

/**
 * Muestra las etapas reales que informa el servidor. La duración de cada etapa no
 * se puede medir, por eso cada paso activo usa un indicador indeterminado.
 */
export function ProgressSteps({ stage, uploading }: { stage: AnalysisStage | null; uploading: boolean }) {
  const current = stage ? STAGES.findIndex((s) => s.id === stage) : -1;
  return (
    <div className="animate-fade-up rounded-xl border bg-card p-5 shadow-xs" role="status" aria-live="polite">
      {uploading && current < 0 && (
        <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden /> Enviando documento…
        </p>
      )}
      <ol className="grid gap-3 sm:grid-cols-5 sm:gap-2">
        {STAGES.map((s, i) => {
          const done = i < current || (s.id === "done" && current === STAGES.length - 1);
          const active = i === current && s.id !== "done";
          return (
            <li key={s.id} className="flex items-center gap-2.5 sm:flex-col sm:text-center">
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition-colors",
                  done && "border-primary bg-primary text-primary-foreground",
                  active && "border-primary bg-accent text-primary",
                  !done && !active && "bg-muted text-muted-foreground",
                )}
                aria-hidden
              >
                {done ? <Check className="size-4" /> : active ? <Loader2 className="size-4 animate-spin" /> : i + 1}
              </span>
              <span className={cn("text-sm", active ? "font-medium text-foreground" : done ? "text-foreground" : "text-muted-foreground")}>
                {s.label}
                {active && <span className="sr-only"> (en curso)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full w-1/3 animate-[indeterminate_1.4s_ease-in-out_infinite] rounded-full bg-primary" />
      </div>
    </div>
  );
}
