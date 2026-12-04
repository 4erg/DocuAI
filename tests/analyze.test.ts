import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Garantía: ninguna prueba puede llamar a la API real de OpenAI.
vi.mock("@/lib/openai", async (orig) => {
  const actual = await orig<typeof import("@/lib/openai")>();
  return {
    ...actual,
    callOpenAI: vi.fn(async () => {
      throw new Error("callOpenAI no debe ejecutarse en las pruebas");
    }),
  };
});

import { runAnalysis } from "@/lib/analyze";
import { callOpenAI } from "@/lib/openai";
import { __resetSecurityState } from "@/lib/security";
import type { AnalysisStage } from "@/types/analysis";
import { sample } from "./helpers";

function minimalPdfWithoutText(): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

describe("runAnalysis (flujo completo en modo simulado)", () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.MOCK_AI = "true";
    process.env.OPENAI_API_KEY = "";
    __resetSecurityState();
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it.each(["estudio-mercado.pdf", "informe-gestion.docx", "reporte-financiero.xlsx", "reporte-financiero.xls", "plan-estrategico.pptx", "ventas-2025.csv", "acta-reunion.txt"])(
    "analiza %s y emite las etapas reales en orden",
    async (file) => {
      const stages: AnalysisStage[] = [];
      const r = await runAnalysis({ fileName: file, buffer: sample(file), onStage: (s) => stages.push(s) });
      expect(stages).toEqual(["validating", "extracting", "analyzing", "generating", "done"]);
      expect(r.meta.mock).toBe(true);
      expect(r.document.fileName).toBe(file);
      expect(r.analysis.title.length).toBeGreaterThan(0);
    },
  );

  it("el modo forma parte de la caché y del resultado", async () => {
    const a = await runAnalysis({ fileName: "a.txt", buffer: sample("acta-reunion.txt"), mode: "actions" });
    expect(a.meta.mode).toBe("actions");
    expect(a.analysis.actionItems.length).toBeGreaterThan(0);
    expect(a.analysis.findings).toHaveLength(0);
    const b = await runAnalysis({ fileName: "a.txt", buffer: sample("acta-reunion.txt"), mode: "summary" });
    expect(b.meta.cached).toBe(false);
    expect(b.analysis.actionItems).toHaveLength(0);
  });

  it("usa la caché para el mismo contenido", async () => {
    await runAnalysis({ fileName: "a.csv", buffer: sample("ventas-2025.csv") });
    const second = await runAnalysis({ fileName: "b.csv", buffer: sample("ventas-2025.csv") });
    expect(second.meta.cached).toBe(true);
    expect(second.document.fileName).toBe("b.csv");
  });

  it("informa documento vacío", async () => {
    await expect(runAnalysis({ fileName: "v.txt", buffer: Buffer.from("  \n ") })).rejects.toMatchObject({ code: "EMPTY_DOCUMENT" });
  });

  it("informa PDF escaneado sin texto cuando el respaldo visual está desactivado", async () => {
    await expect(runAnalysis({ fileName: "scan.pdf", buffer: minimalPdfWithoutText() })).rejects.toMatchObject({ code: "SCANNED_DOCUMENT" });
  });

  it("sin MOCK_AI y sin API Key falla de forma controlada sin llamar a OpenAI real", async () => {
    process.env.MOCK_AI = "false";
    await expect(runAnalysis({ fileName: "a.txt", buffer: sample("acta-reunion.txt") })).rejects.toThrow("callOpenAI no debe ejecutarse");
    expect(callOpenAI).toHaveBeenCalledTimes(1);
  });

  it("sanea nombres de archivo con rutas o caracteres de control", async () => {
    const r = await runAnalysis({ fileName: "../../etc/<script>.txt", buffer: sample("acta-reunion.txt") });
    expect(r.document.fileName).toBe("_script_.txt");
  });
});
