import type { AnalysisResponse } from "@/types/analysis";
import { FILE_TYPE_LABEL, formatBytes } from "./formats";
import { MODE_INFO } from "./modes";

/** Escapa caracteres con significado en Markdown para evitar inyección de formato/enlaces. */
function md(s: string): string {
  return s.replace(/([\\`*_[\]<>|#])/g, "\\$1");
}

export function analysisToMarkdown(r: AnalysisResponse): string {
  const a = r.analysis;
  const d = r.document;
  const out: string[] = [];
  out.push(`# ${md(a.title)}`, "");
  out.push(`- **Archivo:** ${md(d.fileName)} (${FILE_TYPE_LABEL[d.fileType]}, ${formatBytes(d.sizeBytes)})`);
  out.push(`- **Tipo de documento:** ${md(a.documentType)}`);
  out.push(`- **Modo de análisis:** ${MODE_INFO[r.meta.mode]?.label ?? r.meta.mode}`);
  if (a.topic) out.push(`- **Tema central:** ${md(a.topic)}`);
  out.push(`- **Generado:** ${new Date(r.meta.generatedAt).toLocaleString("es")} · Modelo: ${md(r.meta.model)}${r.meta.mock ? " (SIMULADO)" : ""}`, "");

  out.push("## Resumen ejecutivo", "", md(a.executiveSummary), "");
  out.push("## Resumen", "", md(a.summary), "");
  if (a.keyPoints.length) out.push("## Puntos clave", "", ...a.keyPoints.map((p) => `- ${md(p)}`), "");

  if (a.actionItems.length) {
    out.push("## Tareas y acciones", "");
    for (const t of a.actionItems) {
      const meta = [`prioridad ${t.priority}`, t.owner ? `responsable: ${md(t.owner)}` : "", t.deadline ? `plazo: ${md(t.deadline)}` : "", t.source ? md(t.source) : ""]
        .filter(Boolean)
        .join(" · ");
      out.push(`- [ ] ${md(t.task)} _(${meta})_`);
    }
    out.push("");
  }

  if (a.metrics.length) {
    out.push("## Indicadores", "", "| Indicador | Valor | Descripción | Fuente |", "|---|---|---|---|");
    for (const m of a.metrics) {
      out.push(`| ${md(m.label)} | ${md(m.formattedValue)}${m.verified ? "" : " (verificar)"} | ${md(m.description)} | ${md(m.source ?? "—")} |`);
    }
    out.push("");
  }

  if (a.charts.length) {
    out.push("## Datos de gráficos", "");
    for (const c of a.charts) {
      out.push(`### ${md(c.title)}`, "");
      if (c.description) out.push(md(c.description), "");
      out.push(`| ${["Categoría", ...c.series.map((s) => md(s.label))].join(" | ")} |`);
      out.push(`|${["---", ...c.series.map(() => "---")].join("|")}|`);
      for (const row of c.data) {
        out.push(`| ${[md(String(row[c.xKey] ?? "")), ...c.series.map((s) => String(row[s.key] ?? ""))].join(" | ")} |`);
      }
      out.push("");
    }
  }

  if (a.insights.length || a.findings.length) {
    out.push("## Insights y hallazgos", "");
    for (const i of a.insights) out.push(`- **${md(i.title)}**: ${md(i.description)}${i.source ? ` _(${md(i.source)})_` : ""}`);
    for (const f of a.findings) {
      out.push(`- **${md(f.title)}** [${f.nature}]: ${md(f.description)}${f.source ? ` _(${md(f.source)})_` : ""}`);
    }
    out.push("");
  }
  if (a.conclusions.length) out.push("## Conclusiones", "", ...a.conclusions.map((c) => `- ${md(c)}`), "");
  if (a.limitations.length) out.push("## Limitaciones del análisis", "", ...a.limitations.map((l) => `- ${md(l)}`), "");
  out.push("---", "_Análisis generado con DocuAI. Verifique la información antes de tomar decisiones._");
  return out.join("\n");
}

export function downloadText(content: string, fileName: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function baseName(fileName: string): string {
  return (fileName.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 60) || "documento") + "_analisis";
}
