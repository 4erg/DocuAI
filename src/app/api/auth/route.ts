import { checkRateLimit, createSessionToken, getClientIp, isAuthRequired, SESSION_COOKIE, verifyPassword } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isHttps(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return new URL(request.url).protocol === "https:";
}

function cookie(value: string, maxAge: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

/** Inicia sesión con la contraseña compartida (APP_PASSWORD). */
export async function POST(request: Request): Promise<Response> {
  if (!isAuthRequired()) return Response.json({ ok: true });

  const ip = getClientIp(request.headers);
  const limit = checkRateLimit(`login:${ip}`, 10, 15 * 60_000);
  if (!limit.ok) {
    return Response.json(
      { error: { code: "RATE_LIMITED", message: "Demasiados intentos. Espera unos minutos antes de volver a intentarlo." } },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password.slice(0, 500) : "";
  } catch {
    // cuerpo inválido
  }

  if (!password || !verifyPassword(password)) {
    return Response.json({ error: { code: "UNAUTHORIZED", message: "Contraseña incorrecta." } }, { status: 401 });
  }

  const { token, maxAgeSec } = createSessionToken();
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(token, maxAgeSec, isHttps(request)), "Cache-Control": "no-store" } });
}

/** Cierra la sesión. */
export function DELETE(request: Request): Response {
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie("", 0, isHttps(request)) } });
}
