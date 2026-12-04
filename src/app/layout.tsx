import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocuAI — Analizador inteligente de documentos",
  description: "Sube un documento y obtén resúmenes, hallazgos e información relevante mediante inteligencia artificial.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6fa" },
    { media: "(prefers-color-scheme: dark)", color: "#12151c" },
  ],
};

// Aplica el tema antes de pintar (evita el parpadeo). Sin preferencia guardada sigue al sistema.
// Al imprimir siempre usa el tema claro.
const THEME_SCRIPT = `(function(){var h=document.documentElement,k="docuai-theme",m=matchMedia("(prefers-color-scheme: dark)");
function s(){try{return localStorage.getItem(k)}catch(e){return null}}
function a(){var t=s();h.classList.toggle("dark",t?t==="dark":m.matches)}
a();m.addEventListener("change",function(){if(!s())a()});
var w=false;addEventListener("beforeprint",function(){w=h.classList.contains("dark");h.classList.remove("dark")});
addEventListener("afterprint",function(){if(w)h.classList.add("dark")});})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="app-backdrop min-h-full flex flex-col">
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
      </body>
    </html>
  );
}
