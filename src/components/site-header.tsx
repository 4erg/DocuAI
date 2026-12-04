"use client";

import { FileText, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader({ mock, showLogout, onLogout }: { mock: boolean; showLogout: boolean; onLogout: () => void }) {
  const logout = async () => {
    await fetch("/api/auth", { method: "DELETE" }).catch(() => undefined);
    onLogout();
  };
  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-sm">
            <FileText className="size-5" aria-hidden />
          </div>
          <div className="leading-tight">
            <p className="text-base font-semibold tracking-tight text-foreground">
              Docu<span className="text-primary">AI</span>
            </p>
            <p className="hidden text-xs text-muted-foreground sm:block">Analizador inteligente de documentos</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            {mock ? "Modo simulado" : "Powered by OpenAI"}
          </span>
          <ThemeToggle />
          {showLogout && (
            <Button variant="ghost" size="icon-sm" onClick={logout} aria-label="Cerrar sesión" className="no-print">
              <LogOut />
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
