import "server-only";

/**
 * Configuración del servidor leída desde variables de entorno.
 * Se evalúa en cada llamada (barato) para que los tests puedan modificar process.env.
 * Nunca exponer este objeto al cliente: contiene la API Key.
 */

function int(name: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  return ["1", "true", "yes", "si", "sí", "on"].includes(raw);
}

function str(name: string, fallback: string): string {
  const raw = process.env[name]?.trim();
  return raw ? raw : fallback;
}

export function getConfig() {
  return {
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
    openaiModel: str("OPENAI_MODEL", "gpt-4.1-mini"),
    openaiTimeoutMs: int("OPENAI_TIMEOUT_SECONDS", 90, 10, 600) * 1000,
    maxFileSizeMb: int("MAX_FILE_SIZE_MB", 20, 1, 100),
    maxInputTokens: int("MAX_INPUT_TOKENS", 30000, 1000, 400000),
    maxOutputTokens: int("MAX_OUTPUT_TOKENS", 4000, 500, 32000),
    enablePdfVisionFallback: bool("ENABLE_PDF_VISION_FALLBACK", false),
    pdfVisionMaxPages: int("PDF_VISION_MAX_PAGES", 10, 1, 100),
    pdfVisionMaxSizeMb: int("PDF_VISION_MAX_SIZE_MB", 10, 1, 50),
    mockAi: bool("MOCK_AI", false),
    appPassword: process.env.APP_PASSWORD ?? "",
    sessionSecret: process.env.SESSION_SECRET ?? "",
    sessionHours: int("SESSION_HOURS", 12, 1, 24 * 30),
    rateLimitMax: int("RATE_LIMIT_MAX", 20, 1, 10000),
    rateLimitWindowMinutes: int("RATE_LIMIT_WINDOW_MINUTES", 60, 1, 24 * 60),
    maxDailyAnalyses: int("MAX_DAILY_ANALYSES", 200, 0, 1_000_000),
    maxConcurrentAnalyses: int("MAX_CONCURRENT_ANALYSES", 3, 1, 50),
    resultCacheMinutes: int("RESULT_CACHE_MINUTES", 15, 0, 24 * 60),
    trustProxy: bool("TRUST_PROXY", true),
    maxPdfPages: int("MAX_PDF_PAGES", 300, 1, 5000),
    maxRowsPerSheet: int("MAX_ROWS_PER_SHEET", 50000, 100, 1_000_000),
    maxSheets: int("MAX_SHEETS", 20, 1, 200),
    maxSlides: int("MAX_SLIDES", 200, 1, 2000),
    maxUncompressedMb: int("MAX_UNCOMPRESSED_MB", 150, 10, 2000),
    maxZipEntries: int("MAX_ZIP_ENTRIES", 5000, 50, 100000),
  };
}

export type AppConfig = ReturnType<typeof getConfig>;

/** Indica si la app está en modo simulado (sin consumo de la API de OpenAI). */
export function isMockMode(): boolean {
  return getConfig().mockAi;
}
