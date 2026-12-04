/** Modos de análisis (compartido entre cliente y servidor). */

export const ANALYSIS_MODES = ["auto", "summary", "executive", "data", "actions"] as const;
export type AnalysisMode = (typeof ANALYSIS_MODES)[number];

export const DEFAULT_MODE: AnalysisMode = "auto";

export const MODE_INFO: Record<AnalysisMode, { label: string; description: string }> = {
  auto: {
    label: "Automático",
    description: "La IA identifica el tipo de documento y adapta un análisis completo.",
  },
  summary: {
    label: "Solo resumen",
    description: "Resumen claro y puntos clave, sin estadísticas ni gráficos.",
  },
  executive: {
    label: "Resumen ejecutivo",
    description: "Visión para la dirección: decisiones, riesgos y recomendaciones.",
  },
  data: {
    label: "Datos y estadísticas",
    description: "Indicadores, tendencias, gráficos y cifras relevantes.",
  },
  actions: {
    label: "Tareas y acciones",
    description: "Compromisos, responsables, plazos y pasos a seguir.",
  },
};

export function parseMode(value: unknown): AnalysisMode {
  return typeof value === "string" && (ANALYSIS_MODES as readonly string[]).includes(value) ? (value as AnalysisMode) : DEFAULT_MODE;
}

/** Secciones que cada modo puede devolver. El resto se vacía en el post-procesamiento. */
export type SectionKey = "keyPoints" | "findings" | "metrics" | "insights" | "charts" | "conclusions" | "actionItems";

export const MODE_SECTIONS: Record<AnalysisMode, SectionKey[]> = {
  auto: ["keyPoints", "findings", "metrics", "insights", "charts", "conclusions", "actionItems"],
  summary: ["keyPoints", "conclusions"],
  executive: ["keyPoints", "metrics", "insights", "conclusions", "actionItems"],
  data: ["keyPoints", "metrics", "insights", "charts", "conclusions"],
  actions: ["keyPoints", "conclusions", "actionItems"],
};
