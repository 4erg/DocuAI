import { cookies } from "next/headers";
import { DocuAiApp } from "@/components/docuai-app";
import { getConfig } from "@/lib/config";
import { isAuthRequired, SESSION_COOKIE, verifySessionToken } from "@/lib/security";
import type { PublicAppSettings } from "@/types/analysis";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cfg = getConfig();
  const authRequired = isAuthRequired();
  const authorized = !authRequired || verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);

  // Solo valores públicos: nunca la API Key ni contraseñas.
  const settings: PublicAppSettings = {
    maxFileSizeMb: cfg.maxFileSizeMb,
    mock: cfg.mockAi,
    model: cfg.mockAi ? "simulado" : cfg.openaiModel,
    authRequired,
  };

  return <DocuAiApp settings={settings} initiallyAuthorized={authorized} />;
}
