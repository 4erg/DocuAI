import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __resetSecurityState,
  acquireSlot,
  beginInFlight,
  checkRateLimit,
  consumeDailyQuota,
  createSessionToken,
  getClientIp,
  readCookie,
  verifyPassword,
  verifySessionToken,
} from "@/lib/security";

const env = { ...process.env };
beforeEach(() => __resetSecurityState());
afterEach(() => {
  process.env = { ...env };
});

describe("seguridad", () => {
  it("rate limit por ventana deslizante", () => {
    const now = 1_000_000;
    expect(checkRateLimit("k", 2, 60_000, now).ok).toBe(true);
    expect(checkRateLimit("k", 2, 60_000, now + 1).ok).toBe(true);
    const blocked = checkRateLimit("k", 2, 60_000, now + 2);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(checkRateLimit("k", 2, 60_000, now + 60_001).ok).toBe(true);
  });

  it("límite de concurrencia", () => {
    process.env.MAX_CONCURRENT_ANALYSES = "1";
    const release = acquireSlot();
    expect(() => acquireSlot()).toThrow(/procesando otros documentos/);
    release();
    release(); // idempotente
    expect(() => acquireSlot()).not.toThrow();
  });

  it("cupo diario", () => {
    process.env.MAX_DAILY_ANALYSES = "2";
    consumeDailyQuota();
    consumeDailyQuota();
    expect(() => consumeDailyQuota()).toThrow(/límite diario/);
  });

  it("evita solicitudes duplicadas en curso", () => {
    const end = beginInFlight("hash");
    expect(() => beginInFlight("hash")).toThrow(/ya se está analizando/);
    end();
    expect(() => beginInFlight("hash")).not.toThrow();
  });

  it("sesión firmada con expiración", () => {
    process.env.SESSION_SECRET = "secreto-de-prueba";
    process.env.SESSION_HOURS = "1";
    const { token } = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);
    // Se altera un carácter central de la firma (el último solo tiene bits de relleno).
    const sigStart = token.lastIndexOf(".") + 1;
    const mid = sigStart + 10;
    const tampered = token.slice(0, mid) + (token[mid] === "A" ? "B" : "A") + token.slice(mid + 1);
    expect(verifySessionToken(tampered)).toBe(false);
    expect(verifySessionToken(token, Date.now() + 2 * 3600_000)).toBe(false);
    expect(verifySessionToken(undefined)).toBe(false);
    expect(verifySessionToken("v1.9999999999.firma")).toBe(false);
  });

  it("verifica contraseña", () => {
    process.env.APP_PASSWORD = "clave";
    expect(verifyPassword("clave")).toBe(true);
    expect(verifyPassword("otra")).toBe(false);
  });

  it("obtiene la IP detrás del proxy y lee cookies", () => {
    process.env.TRUST_PROXY = "true";
    expect(getClientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe("203.0.113.5");
    process.env.TRUST_PROXY = "false";
    expect(getClientIp(new Headers({ "x-forwarded-for": "203.0.113.5" }))).toBe("local");
    expect(readCookie("a=1; docuai_session=abc%3D", "docuai_session")).toBe("abc=");
  });
});
