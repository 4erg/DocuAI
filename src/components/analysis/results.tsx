"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  FileJson,
  FileSearch,
  Gauge,
  Info,
  Lightbulb,
  ListChecks,
  Printer,
  RotateCcw,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { AnalysisResponse, Insight } from "@/types/analysis";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AnalysisChart } from "@/components/charts/analysis-chart";
import { analysisToMarkdown, baseName, downloadText } from "@/lib/export";
import { FILE_TYPE_LABEL, formatBytes } from "@/lib/formats";
import { cn } from "@/lib/utils";

function Section({
  icon: Icon,
  title,
  children,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("animate-fade-up print-break-avoid gap-3 shadow-xs ring-foreground/8", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-accent text-primary">
            <Icon className="size-4" aria-hidden />
          </span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function SourceTag({ source }: { source: string | null }) {
  if (!source) return null;
  return <span className="ml-1 whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{source}</span>;
}

const INSIGHT_STYLE: Record<Insight["type"], { icon: React.ComponentType<{ className?: string }>; className: string; label: string }> = {
  positive: { icon: TrendingUp, className: "text-emerald-700 bg-emerald-50", label: "Positivo" },
  negative: { icon: TrendingDown, className: "text-red-700 bg-red-50", label: "Negativo" },
  warning: { icon: AlertTriangle, className: "text-amber-700 bg-amber-50", label: "Atención" },
  neutral: { icon: Info, className: "text-slate-700 bg-slate-100", label: "Neutral" },
};

export function AnalysisResults({ result, onReset }: { result: AnalysisResponse; onReset: () => void }) {
  const { analysis: a, document: d, meta } = result;
  const [copied, setCopied] = useState(false);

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

  const name = baseName(d.fileName);

  return (
    <section aria-labelledby="results-title" className="flex flex-col gap-5">
      {/* Barra de acciones */}
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
          <h2 id="results-title" className="text-lg font-semibold text-foreground">
            Resultados del análisis
          </h2>
          {meta.mock && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">Simulado</Badge>}
          {meta.cached && <Badge variant="secondary">Desde caché</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copySummary}>
            {copied ? <Check /> : <ClipboardCopy />}
            {copied ? "Copiado" : "Copiar resumen"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadText(analysisToMarkdown(result), `${name}.md`, "text/markdown")}>
            <FileDown /> Markdown
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadText(JSON.stringify(result, null, 2), `${name}.json`, "application/json")}>
            <FileJson /> JSON
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer /> Imprimir / PDF
          </Button>
          <Button size="sm" onClick={onReset}>
            <RotateCcw /> Analizar otro
          </Button>
        </div>
      </div>

      {/* 1. Información del documento */}
      <Card className="animate-fade-up gap-4 shadow-xs ring-foreground/8">
        <CardContent className="flex flex-col gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-primary">{a.documentType}</p>
            <h3 className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">{a.title}</h3>
            {a.topic && <p className="mt-1 text-sm text-muted-foreground">Tema central: {a.topic}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <InfoItem label="Archivo" value={d.fileName} />
            <InfoItem label="Formato" value={`${FILE_TYPE_LABEL[d.fileType]} · ${formatBytes(d.sizeBytes)}`} />
            <InfoItem
              label="Extensión"
              value={
                d.pages
                  ? `${d.pages} página(s)`
                  : d.slides
                    ? `${d.slides} diapositiva(s)`
                    : d.sheets?.length
                      ? `${d.sheets.length} hoja(s)`
                      : `${d.characters.toLocaleString("es")} caracteres`
              }
            />
            <InfoItem label="Idioma" value={a.language} />
          </dl>
          {!a.informationSufficient && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              La información disponible en el documento es insuficiente para un análisis completo.
            </p>
          )}
        </CardContent>
      </Card>

      {/* 2. Resumen ejecutivo */}
      <Section icon={Sparkles} title="Resumen ejecutivo">
        <p className="text-[15px] leading-relaxed font-medium text-foreground">{a.executiveSummary}</p>
        {a.summary && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{a.summary}</p>}
      </Section>

      {/* 3. Puntos clave */}
      {a.keyPoints.length > 0 && (
        <Section icon={ListChecks} title="Puntos clave">
          <ul className="grid gap-2">
            {a.keyPoints.map((k, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-primary">
                  {i + 1}
                </span>
                <span>{k}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* 4. Indicadores */}
      {a.metrics.length > 0 && (
        <Section icon={Gauge} title="Indicadores">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                        <span className="cursor-help rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800" tabIndex={0}>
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

      {/* 5. Gráficos */}
      {a.charts.length > 0 && (
        <div className={cn("grid gap-5", a.charts.length > 1 && "lg:grid-cols-2")}>
          {a.charts.map((c) => (
            <Section key={c.id} icon={BarChart3} title={c.title}>
              {c.description && <p className="mb-2 text-sm text-muted-foreground">{c.description}</p>}
              <AnalysisChart chart={c} />
              <p className="mt-2 text-xs text-muted-foreground">
                Fuente: {c.source ?? "Documento"} · {c.origin === "backend" ? "datos calculados a partir del documento" : "cifras citadas en el documento"}
              </p>
            </Section>
          ))}
        </div>
      )}

      {/* 6. Insights y hallazgos */}
      {(a.insights.length > 0 || a.findings.length > 0) && (
        <Section icon={Lightbulb} title="Insights y hallazgos">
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

      {/* 7. Conclusiones */}
      {a.conclusions.length > 0 && (
        <Section icon={Target} title="Conclusiones">
          <ul className="grid gap-2">
            {a.conclusions.map((c, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* 8. Limitaciones */}
      {a.limitations.length > 0 && (
        <Section icon={AlertTriangle} title="Limitaciones del análisis" className="bg-muted/30">
          <ul className="grid list-disc gap-1.5 pl-5 text-sm text-muted-foreground">
            {a.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </Section>
      )}

      <p className="text-center text-xs text-muted-foreground">
        Generado el {new Date(meta.generatedAt).toLocaleString("es")} · Modelo: {meta.model}
        {meta.mock ? " (modo simulado, sin IA)" : ""} · {(meta.durationMs / 1000).toFixed(1)} s. Verifica la información antes de tomar decisiones.
      </p>
    </section>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium text-foreground" title={value}>
        {value}
      </dd>
    </div>
  );
}
