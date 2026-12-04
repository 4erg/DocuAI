"use client";

import { AlignLeft, BarChart3, Briefcase, ListTodo, Wand2 } from "lucide-react";
import { ANALYSIS_MODES, MODE_INFO, type AnalysisMode } from "@/lib/modes";
import { cn } from "@/lib/utils";

export const MODE_ICONS: Record<AnalysisMode, React.ComponentType<{ className?: string }>> = {
  auto: Wand2,
  summary: AlignLeft,
  executive: Briefcase,
  data: BarChart3,
  actions: ListTodo,
};

export function ModeSelector({ value, onChange, disabled }: { value: AnalysisMode; onChange: (m: AnalysisMode) => void; disabled?: boolean }) {
  const move = (dir: 1 | -1) => {
    const i = ANALYSIS_MODES.indexOf(value);
    onChange(ANALYSIS_MODES[(i + dir + ANALYSIS_MODES.length) % ANALYSIS_MODES.length]);
  };
  return (
    <div
      role="radiogroup"
      aria-label="Tipo de análisis"
      className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          move(1);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      {ANALYSIS_MODES.map((m) => {
        const Icon = MODE_ICONS[m];
        const selected = m === value;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(m)}
            className={cn(
              "flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-all outline-none",
              "hover:border-primary/40 hover:bg-accent/30 focus-visible:ring-3 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-60",
              selected && "border-primary bg-accent/50 ring-1 ring-primary/30",
              m === "auto" && "sm:col-span-2 lg:col-span-1",
            )}
          >
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-medium text-foreground">
                {MODE_INFO[m].label}
                {m === "auto" && <span className="rounded bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">Recomendado</span>}
              </span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{MODE_INFO[m].description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
