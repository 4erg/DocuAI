import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getConfig } from "./config";
import { AppError } from "./errors";

/**
 * Controles de seguridad y coste, en memoria (una sola instancia de contenedor).
 * Si se escalan varias réplicas, cada una tendrá sus propios contadores.
 */

// ---------------------------------------------------------------------------
// IP del cliente (detrás de proxy inverso)
// ---------------------------------------------------------------------------

export function getClientIp(headers: Headers): string {
  if (getConfig().trustProxy) {
    const xff = headers.get("x-forwarded-for");
    if (xff) {
      const first = xff.split(",")[0]?.trim();
      if (first) return first.slice(0, 64);
    }
    const real = headers.get("x-real-ip");
    if (real) return real.trim().slice(0, 64);
  }
  return "local";
}

// ---------------------------------------------------------------------------
// Rate limiting (ventana deslizante por IP)
// ---------------------------------------------------------------------------

const buckets = new Map<string, number[]>();

export function checkRateLimit(key: string, max: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterSec: number } {
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - hits[0])) / 1000) };
  }
  hits.push(now);
  buckets.set(key, hits);
  // Limpieza ocasional para no crecer indefinidamente.
  if (buckets.size > 10000) {
    for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
  }
  return { ok: true, retryAfterSec: 0 };
}

export function enforceAnalyzeRateLimit(ip: string): void {
  const cfg = getConfig();
  const r = checkRateLimit(`analyze:${ip}`, cfg.rateLimitMax, cfg.rateLimitWindowMinutes * 60_000);
  if (!r.ok) {
    const minutes = Math.max(1, Math.ceil(r.retryAfterSec / 60));
    throw new AppError("RATE_LIMITED", `Alcanzaste el límite de análisis permitidos. Inténtalo nuevamente en ${minutes} minuto(s).`);
  }
}

// ---------------------------------------------------------------------------
// Cupo diario global (protege el saldo de la API)
// ---------------------------------------------------------------------------

let dailyKey = "";
let dailyCount = 0;

export function consumeDailyQuota(): void {
  const max = getConfig().maxDailyAnalyses;
  if (max === 0) return; // 0 = sin límite
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dailyKey) {
    dailyKey = today;
    dailyCount = 0;
  }
  if (dailyCount >= max) {
    throw new AppError("DAILY_LIMIT", "Se alcanzó el límite diario de análisis de la aplicación. Inténtalo mañana.");
  }
  dailyCount++;
}

/** Devuelve un análisis al cupo diario cuando falla antes de consumir la API. */
export function refundDailyQuota(): void {
  if (dailyCount > 0) dailyCount--;
}

// ---------------------------------------------------------------------------
// Concurrencia
// ---------------------------------------------------------------------------

let active = 0;

export function acquireSlot(): () => void {
  const max = getConfig().maxConcurrentAnalyses;
  if (active >= max) {
    throw new AppError("BUSY", "El servidor está procesando otros documentos. Inténtalo nuevamente en unos segundos.");
  }
  active++;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      active--;
    }
  };
}

export function activeAnalyses(): number {
  return active;
}

// ---------------------------------------------------------------------------
// Deduplicación de solicitudes en curso y caché breve de resultados
// ---------------------------------------------------------------------------

const inFlight = new Set<string>();

export function hashBuffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

export function beginInFlight(key: string): () => void {
  if (inFlight.has(key)) {
    throw new AppError("DUPLICATE_REQUEST", "Este documento ya se está analizando. Espera a que finalice el análisis en curso.");
  }
  inFlight.add(key);
  return () => inFlight.delete(key);
}

interface CacheEntry<T> {
  value: T;
  expires: number;
}
const resultCache = new Map<string, CacheEntry<unknown>>();
const MAX_CACHE_ENTRIES = 50;

export function getCached<T>(key: string): T | undefined {
  const e = resultCache.get(key);
  if (!e) return undefined;
  if (Date.now() > e.expires) {
    resultCache.delete(key);
    return undefined;
  }
  return e.value as T;
}

export function setCached<T>(key: string, value: T): void {
  const minutes = getConfig().resultCacheMinutes;
  if (minutes <= 0) return;
  if (resultCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = resultCache.keys().next().value;
    if (oldest !== undefined) resultCache.delete(oldest);
  }
  resultCache.set(key, { value, expires: Date.now() + minutes * 60_000 });
}

// ---------------------------------------------------------------------------
// Acceso por contraseña (opcional, APP_PASSWORD)
// ---------------------------------------------------------------------------

export const SESSION_COOKIE = "docuai_session";

// Si no se define SESSION_SECRET, se genera uno aleatorio al iniciar
// (las sesiones se invalidan al reiniciar el contenedor).
const ephemeralSecret = randomBytes(32).toString("hex");

function sessionSecret(): string {
  const cfg = getConfig();
  return cfg.sessionSecret || ephemeralSecret;
}

export function isAuthRequired(): boolean {
  return getConfig().appPassword.length > 0;
}

export function verifyPassword(candidate: string): boolean {
  const expected = getConfig().appPassword;
  if (!expected) return true;
  const a = createHash("sha256").update(candidate, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export function createSessionToken(now = Date.now()): { token: string; maxAgeSec: number } {
  const maxAgeSec = getConfig().sessionHours * 3600;
  const exp = Math.floor(now / 1000) + maxAgeSec;
  const payload = `v1.${exp}`;
  const sig = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return { token: `${payload}.${sig}`, maxAgeSec };
}

export function verifySessionToken(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 < now) return false;
  const expected = createHmac("sha256", sessionSecret()).update(`${parts[0]}.${parts[1]}`).digest();
  let given: Buffer;
  try {
    given = Buffer.from(parts[2], "base64url");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Lee la cookie de sesión de una cabecera Cookie. */
export function readCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function isRequestAuthorized(headers: Headers): boolean {
  if (!isAuthRequired()) return true;
  return verifySessionToken(readCookie(headers.get("cookie"), SESSION_COOKIE));
}

/** Solo para tests. */
export function __resetSecurityState(): void {
  buckets.clear();
  inFlight.clear();
  resultCache.clear();
  active = 0;
  dailyCount = 0;
  dailyKey = "";
}
