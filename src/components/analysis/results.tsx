"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  FileJson,
  FileSearch,
  Gauge,
  Info,
  FileText,
  Lightbulb,
  ListChecks,
  Loader2,
  ListTodo,
  Printer,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import type { AnalysisResponse, Insight, ActionItem } from "@/types/analysis";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AnalysisChart } from "@/components/charts/analysis-chart";
import { MODE_ICONS } from "@/components/upload/mode-selector";
import { analysisToMarkdown, baseName, downloadText } from "@/lib/export";
import { FILE_TYPE_LABEL, formatBytes } from "@/lib/formats";
import { ANALYSIS_MODES, MODE_INFO, type AnalysisMode } from "@/lib/modes";
import { cn } from "@/lib/utils";

type IconType = React.ComponentType<{ className?: string }>;

// ---------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------

function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("rounded-2xl border bg-card shadow-sm", className)}>{children}</div>;
}

function PanelTitle({ children }: { children: React.ReactNode }) {
  return <p className="px-4 pt-4 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>;
}

function Section({ id, icon: Icon, title, count, children }: { id: string; icon: IconType; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section id={id} className="print-break-avoid scroll-mt-24 border-t px-5 py-6 sm:px-8" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="mb-4 flex items-center gap-2.5 text-base font-semibold text-foreground">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        {title}
        {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function SourceTag({ source }: { source: string | null }) {
  if (!source) return null;
  return <span className="ml-1 whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{source}</span>;
}

function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn(className, "animate-spin")} />;
}

function SidebarAction({ icon: Icon, label, onClick, active, strong }: { icon: IconType; label: string; onClick: () => void; active?: boolean; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40",
        active && "text-emerald-700 dark:text-emerald-400",
        strong && "font-medium text-primary",
      )}
    >
      <Icon className={cn("size-4 shrink-0", strong ? "text-primary" : "text-muted-foreground")} aria-hidden />
      {label}
    </button>
  );
}

const INSIGHT_STYLE: Record<Insight["type"], { icon: IconType; className: string; label: string }> = {
  positive: { icon: TrendingUp, className: "text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-500/15", label: "Positivo" },
  negative: { icon: TrendingDown, className: "text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-500/15", label: "Negativo" },
  warning: { icon: AlertTriangle, className: "text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15", label: "Atención" },
  neutral: { icon: Info, className: "text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-500/20", label: "Neutral" },
};

const PRIORITY_STYLE: Record<ActionItem["priority"], string> = {
  alta: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
  media: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  baja: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/20 dark:text-slate-300 dark:border-slate-500/30",
};

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------

interface ResultsProps {
  result: AnalysisResponse;
  onReset: () => void;
  /** Vuelve a analizar el mismo archivo con otro modo (si el archivo sigue disponible). */
  onReanalyze?: (mode: AnalysisMode) => void;
}

export function AnalysisResults({ result, onReset, onReanalyze }: ResultsProps) {
  const { analysis: a, document: d, meta } = result;
  const [copied, setCopied] = useState(false);
  const [pdfState, setPdfState] = useState<"idle" | "working" | "error">("idle");
  const name = baseName(d.fileName);

  const downloadPdf = async () => {
    if (pdfState === "working") return;
    setPdfState("working");
    try {
      const { downloadAnalysisPdf } = await import("@/lib/pdf-export");
      await downloadAnalysisPdf(result, `${name}.pdf`);
      setPdfState("idle");
    } catch {
      setPdfState("error");
    }
  };
  const ModeIcon = MODE_ICONS[meta.mode] ?? Sparkles;

  const copySummary = async () => {
    const text = [a.title, "", a.executiveSummary, "", a.summary, "", ...a.keyPoints.map((k) => `• ${k}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const extent = d.pages
    ? `${d.pages} página(s)`
    : d.slides
      ? `${d.slides} diapositiva(s)`
      : d.sheets?.length
        ? `${d.sheets.length} hoja(s)`
        : `${d.characters.toLocaleString("es")} caracteres`;

  const toc: Array<{ id: string; label: string; show: boolean }> = [
    { id: "resumen", label: "Resumen", show: true },
    { id: "puntos", label: "Puntos clave", show: a.keyPoints.length > 0 },
    { id: "tareas", label: "Tareas y acciones", show: a.actionItems.length > 0 },
    { id: "indicadores", label: "Indicadores", show: a.metrics.length > 0 },
    { id: "graficos", label: "Gráficos", show: a.charts.length > 0 },
    { id: "insights", label: "Insights y hallazgos", show: a.insights.length + a.findings.length > 0 },
    { id: "conclusiones", label: "Conclusiones", show: a.conclusions.length > 0 },
    { id: "limitaciones", label: "Limitaciones", show: a.limitations.length > 0 },
  ];

  return (
    <div className="animate-fade-up flex flex-col gap-4">
      {/* Barra superior */}
      <div className="no-print flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onReset} className="-ml-2 text-muted-foreground">
          <ArrowLeft /> Nuevo análisis
        </Button>
        <div className="flex items-center gap-1">
          {/* Acciones compactas en móvil (en escritorio están en la barra lateral) */}
          <div className="flex items-center gap-0.5 lg:hidden">
            <Button variant="ghost" size="icon-sm" onClick={downloadPdf} disabled={pdfState === "working"} aria-label="Descargar PDF">
              {pdfState === "working" ? <Loader2 className="animate-spin" /> : <FileText />}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={copySummary} aria-label="Copiar resumen">
              {copied ? <Check /> : <ClipboardCopy />}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => downloadText(analysisToMarkdown(result), `${name}.md`, "text/markdown")} aria-label="Descargar Markdown">
              <FileDown />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => window.print()} aria-label="Imprimir o guardar PDF">
              <Printer />
            </Button>
          </div>
          {meta.mock && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">Simulado</Badge>}
          {meta.cached && <Badge variant="secondary">Desde caché</Badge>}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px] print:block">
        {/* ------------------------------------------------------------------ */}
        {/* Panel del documento                                                */}
        {/* ------------------------------------------------------------------ */}
        <Panel className="min-w-0 overflow-hidden">
          <header className="px-5 pt-6 pb-6 sm:px-8 sm:pt-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <ModeIcon className="size-3.5" aria-hidden />
                {MODE_INFO[meta.mode]?.label ?? "Análisis"}
              </span>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{a.documentType}</span>
            </div>
            <h2 id="results-title" className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-[28px] sm:leading-tight">
              {a.title}
            </h2>
            {a.topic && <p className="mt-1.5 text-sm text-muted-foreground">Tema central: {a.topic}</p>}
            <p className="mt-3 text-xs text-muted-foreground">
              {d.fileName} · {FILE_TYPE_LABEL[d.fileType]} · {formatBytes(d.sizeBytes)} · {extent} · {new Date(meta.generatedAt).toLocaleString("es")}
            </p>
            {!a.informationSufficient && (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                La información disponible en el documento es insuficiente para un análisis completo en este modo.
              </p>
            )}
          </header>

          <Section id="resumen" icon={Sparkles} title={meta.mode === "executive" ? "Resumen ejecutivo" : "Resumen"}>
            <div className="rounded-xl border-l-4 border-primary bg-accent/40 px-4 py-3">
              <p className="text-[15px] leading-relaxed font-medium text-foreground">{a.executiveSummary}</p>
            </div>
            {a.summary && <p className="mt-4 whitespace-pre-line text-sm leading-7 text-foreground/80">{a.summary}</p>}
          </Section>

          {a.keyPoints.length > 0 && (
            <Section id="puntos" icon={ListChecks} title="Puntos clave" count={a.keyPoints.length}>
              <ol className="grid gap-2.5">
                {a.keyPoints.map((k, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                      {i + 1}
                    </span>
                    <span>{k}</span>
                  </li>
                ))}
              </ol>
            </Section>
          )}

          {a.actionItems.length > 0 && (
            <Section id="tareas" icon={ListTodo} title="Tareas y acciones" count={a.actionItems.length}>
              <ul className="divide-y rounded-xl border">
                {a.actionItems.map((t, i) => (
                  <li key={i} className="flex gap-3 px-4 py-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border-2 border-primary/40" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-relaxed text-foreground">{t.task}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className={cn("rounded border px-1.5 py-0.5 font-medium capitalize", PRIORITY_STYLE[t.priority])}>Prioridad {t.priority}</span>
                        {t.owner && <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">Responsable: {t.owner}</span>}
                        {t.deadline && <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">Plazo: {t.deadline}</span>}
                        <SourceTag source={t.source} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {a.metrics.length > 0 && (
            <Section id="indicadores" icon={Gauge} title="Indicadores" count={a.metrics.length}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {a.metrics.map((m, i) => (
                  <div key={i} className="flex flex-col gap-1 rounded-xl border bg-gradient-to-b from-card to-muted/40 p-4">
                    <p className="text-xs font-medium text-muted-foreground">{m.label}</p>
                    <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{m.formattedValue}</p>
                    {m.description && <p className="text-xs leading-snug text-muted-foreground">{m.description}</p>}
                    <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
                      <SourceTag source={m.source} />
                      {!m.verified && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="cursor-help rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" tabIndex={0}>
                              Verificar
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>Esta cifra no se encontró literalmente en el documento ni en los cálculos del sistema.</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {a.charts.length > 0 && (
            <Section id="graficos" icon={BarChart3} title="Gráficos" count={a.charts.length}>
              <div className={cn("grid gap-4", a.charts.length > 1 && "xl:grid-cols-2")}>
                {a.charts.map((c) => (
                  <figure key={c.id} data-chart-id={c.id} className="print-break-avoid rounded-xl border p-4">
                    <figcaption className="mb-1">
                      <p className="text-sm font-medium text-foreground">{c.title}</p>
                      {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                    </figcaption>
                    <AnalysisChart chart={c} />
                    <p className="mt-2 text-xs text-muted-foreground">
                      Fuente: {c.source ?? "Documento"} · {c.origin === "backend" ? "datos calculados a partir del documento" : "cifras citadas en el documento"}
                    </p>
                  </figure>
                ))}
              </div>
            </Section>
          )}

          {(a.insights.length > 0 || a.findings.length > 0) && (
            <Section id="insights" icon={Lightbulb} title="Insights y hallazgos" count={a.insights.length + a.findings.length}>
              <div className="grid gap-3 md:grid-cols-2">
                {a.insights.map((ins, i) => {
                  const st = INSIGHT_STYLE[ins.type];
                  const Icon = st.icon;
                  return (
                    <div key={`i${i}`} className="flex gap-3 rounded-xl border p-4">
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", st.className)}>
                        <Icon className="size-4" aria-hidden />
                        <span className="sr-only">{st.label}</span>
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{ins.title}</p>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {ins.description}
                          <SourceTag source={ins.source} />
                        </p>
                      </div>
                    </div>
                  );
                })}
                {a.findings.map((f, i) => (
                  <div key={`f${i}`} className="flex gap-3 rounded-xl border p-4">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                      <FileSearch className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        {f.title}
                        <Badge variant={f.nature === "hecho" ? "secondary" : "outline"} className="text-[10px]">
                          {f.nature === "hecho" ? "Hecho" : "Interpretación"}
                        </Badge>
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        {f.description}
                        <SourceTag source={f.source} />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {a.conclusions.length > 0 && (
            <Section id="conclusiones" icon={Target} title={meta.mode === "executive" ? "Recomendaciones" : "Conclusiones"}>
              <ul className="grid gap-2.5">
                {a.conclusions.map((c, i) => (
                  <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {a.limitations.length > 0 && (
            <Section id="limitaciones" icon={AlertTriangle} title="Limitaciones del análisis">
              <ul className="grid list-disc gap-1.5 rounded-xl bg-muted/50 py-3 pr-4 pl-9 text-sm text-muted-foreground">
                {a.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </Section>
          )}

          <footer className="border-t bg-muted/30 px-5 py-3 text-xs text-muted-foreground sm:px-8">
            Generado con DocuAI · Modelo: {meta.model}
            {meta.mock ? " (modo simulado, sin IA)" : ""} · {(meta.durationMs / 1000).toFixed(1)} s · Verifica la información antes de tomar decisiones.
          </footer>
        </Panel>

        {/* ------------------------------------------------------------------ */}
        {/* Barra lateral                                                      */}
        {/* ------------------------------------------------------------------ */}
        <aside className="no-print flex min-w-0 flex-col gap-4 lg:sticky lg:top-20" aria-label="Acciones del análisis">
          <Panel className="pb-2">
            <PanelTitle>Exportar</PanelTitle>
            <div className="px-1.5">
              <SidebarAction
                icon={pdfState === "working" ? Spinner : FileText}
                label={pdfState === "working" ? "Generando PDF…" : pdfState === "error" ? "Error al generar PDF · reintentar" : "Descargar PDF"}
                onClick={downloadPdf}
                strong
              />
              <SidebarAction icon={copied ? Check : ClipboardCopy} label={copied ? "Resumen copiado" : "Copiar resumen"} onClick={copySummary} active={copied} />
              <SidebarAction icon={FileDown} label="Descargar Markdown" onClick={() => downloadText(analysisToMarkdown(result), `${name}.md`, "text/markdown")} />
              <SidebarAction icon={FileJson} label="Descargar JSON" onClick={() => downloadText(JSON.stringify(result, null, 2), `${name}.json`, "application/json")} />
              <SidebarAction icon={Printer} label="Imprimir" onClick={() => window.print()} />
            </div>
          </Panel>

          {onReanalyze && (
            <Panel className="pb-2">
              <PanelTitle>Analizar con otro modo</PanelTitle>
              <div className="px-1.5">
                {ANALYSIS_MODES.filter((m) => m !== meta.mode).map((m) => (
                  <SidebarAction key={m} icon={MODE_ICONS[m]} label={MODE_INFO[m].label} onClick={() => onReanalyze(m)} />
                ))}
              </div>
            </Panel>
          )}

          <Panel className="hidden pb-2 lg:block">
            <PanelTitle>Contenido</PanelTitle>
            <nav className="px-1.5">
              {toc
                .filter((t) => t.show)
                .map((t) => (
                  <a key={t.id} href={`#${t.id}`} className="block rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                    {t.label}
                  </a>
                ))}
            </nav>
          </Panel>

          <Panel className="pb-3">
            <PanelTitle>Detalles</PanelTitle>
            <dl className="grid gap-2 px-4 text-sm">
              <Detail label="Archivo" value={d.fileName} wrap />
              <Detail label="Formato" value={`${FILE_TYPE_LABEL[d.fileType]} · ${formatBytes(d.sizeBytes)}`} />
              <Detail label="Extensión" value={extent} />
              <Detail label="Idioma" value={a.language} />
              <Detail label="Modelo" value={meta.mock ? "Simulado" : meta.model} />
              <Detail label="Duración" value={`${(meta.durationMs / 1000).toFixed(1)} s`} />
            </dl>
          </Panel>

          <Button onClick={onReset} size="lg" className="h-10">
            <UploadCloud /> Analizar otro documento
          </Button>
        </aside>
      </div>
    </div>
  );
}

function Detail({ label, value, wrap = false }: { label: string; value: string; wrap?: boolean }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 text-right font-medium text-foreground", wrap ? "break-all" : "truncate")} title={value}>
        {value}
      </dd>
    </div>
  );
}
