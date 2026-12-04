import { getConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Healthcheck para el contenedor y el proxy. No expone secretos. */
export function GET(): Response {
  const cfg = getConfig();
  return Response.json(
    {
      status: "ok",
      uptimeSec: Math.round(process.uptime()),
      mock: cfg.mockAi,
      aiConfigured: cfg.mockAi || cfg.openaiApiKey.length > 0,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
