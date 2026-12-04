import { describe, expect, it } from "vitest";
import { extractDocument } from "@/lib/parsers";
import { computeStatistics, isOrdinalLabel, parseDateLike, parseNumberLike, statsToText, summarize } from "@/lib/statistics";
import { LIMITS, sample } from "./helpers";

describe("parseNumberLike", () => {
  it.each([
    ["1,234.56", 1234.56, "number"],
    ["1.234,56", 1234.56, "number"],
    ["1.234.567", 1234567, "number"],
    ["12,5%", 12.5, "percent"],
    ["S/ 48,000", 48000, "currency"],
    ["$1,200.50", 1200.5, "currency"],
    ["(300)", -300, "number"],
    ["-15", -15, "number"],
    ["1 500", 1500, "number"],
  ])("%s → %d", (input, value, kind) => {
    const r = parseNumberLike(input);
    expect(r?.value).toBeCloseTo(value as number, 6);
    expect(r?.kind).toBe(kind);
  });

  it("no interpreta texto como número", () => {
    expect(parseNumberLike("Lima")).toBeNull();
    expect(parseNumberLike("2025-01-15")).toBeNull();
    expect(parseNumberLike("")).toBeNull();
  });
});

describe("fechas y etiquetas ordinales", () => {
  it("parsea fechas ISO y latinas", () => {
    expect(parseDateLike("2025-03-15")?.toISOString().slice(0, 10)).toBe("2025-03-15");
    expect(parseDateLike("15/03/2025")?.toISOString().slice(0, 10)).toBe("2025-03-15");
    expect(parseDateLike("31/02/2025")).toBeNull();
  });
  it("reconoce meses, trimestres y años", () => {
    expect(isOrdinalLabel("Enero")).toBe(true);
    expect(isOrdinalLabel("T3")).toBe(true);
    expect(isOrdinalLabel("2024")).toBe(true);
    expect(isOrdinalLabel("Lima")).toBe(false);
  });
});

describe("summarize", () => {
  it("calcula estadísticos básicos", () => {
    const s = summarize([10, 20, 30, 40], true)!;
    expect(s.sum).toBe(100);
    expect(s.mean).toBe(25);
    expect(s.median).toBe(25);
    expect(s.min).toBe(10);
    expect(s.max).toBe(40);
    expect(s.changePct).toBe(300);
    expect(s.stdDev).toBeCloseTo(12.9099, 3);
  });
  it("detecta valores atípicos", () => {
    expect(summarize([10, 11, 12, 10, 11, 12, 11, 500], false)!.outliers).toBe(1);
  });
});

describe("computeStatistics", () => {
  it("Excel: monedas, porcentajes y serie ordinal por mes", async () => {
    const doc = await extractDocument(sample("reporte-financiero.xlsx"), "xlsx", LIMITS);
    const stats = computeStatistics(doc.tables);
    const ventas = stats.tables.find((t) => t.name === "Ventas")!;
    const col = (n: string) => ventas.columns.find((c) => c.name === n)!;
    expect(col("Mes").kind).toBe("category");
    expect(col("Ventas").kind).toBe("currency");
    expect(col("Ventas").unit).toBe("S/");
    expect(col("Ventas").numeric!.sum).toBe(99500);
    expect(col("Ventas").numeric!.changePct).toBe(75);
    expect(col("Margen").kind).toBe("percent");
    // Excel guarda 0.38 → se expresa como 38 (puntos porcentuales)
    expect(col("Margen").numeric!.first).toBeCloseTo(38, 1);

    const monthly = stats.datasets.find((d) => d.source === "Hoja Ventas" && d.labels[0] === "Enero")!;
    expect(monthly.labels).toEqual(["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio"]);
    expect(monthly.series.map((s) => s.label)).toEqual(["Ventas", "Costos"]);
    expect(["line", "area"]).toContain(monthly.suggestedType);
    expect(stats.knownNumbers).toContain(99500);
  });

  it("CSV: serie temporal mensual y agregación por categoría", async () => {
    const doc = await extractDocument(sample("ventas-2025.csv"), "csv", LIMITS);
    const stats = computeStatistics(doc.tables);
    const t = stats.tables[0];
    expect(t.columns.find((c) => c.name === "Fecha")!.kind).toBe("date");
    expect(t.columns.find((c) => c.name === "Margen %")!.kind).toBe("percent");
    const ts = stats.datasets.find((d) => d.title.includes("por mes"))!;
    expect(ts.labels).toHaveLength(6);
    expect(ts.labels[0]).toBe("ene 2025");
    expect(ts.aggregation).toBe("suma");
    const byRegion = stats.datasets.find((d) => d.title.includes("por Región") && d.unit !== "%")!;
    expect(byRegion.labels.sort()).toEqual(["Arequipa", "Lima", "Trujillo"]);
    const totalSales = t.columns.find((c) => c.name === "Ventas (S/)")!.numeric!.sum;
    const regionSum = byRegion.series[0].values.reduce((a, b) => a + b, 0);
    expect(regionSum).toBeCloseTo(totalSales, 2);
    expect(statsToText(stats)).toContain("Datasets calculados");
  });

  it("no mezcla en un gráfico series de escalas muy distintas", async () => {
    const doc = await extractDocument(sample("reporte-financiero.xlsx"), "xlsx", LIMITS);
    const stats = computeStatistics(doc.tables);
    const clientes = stats.datasets.filter((d) => d.source === "Hoja Clientes");
    expect(clientes.length).toBe(2);
    expect(clientes.every((d) => d.series.length === 1)).toBe(true);
    const ventas = stats.datasets.find((d) => d.source === "Hoja Ventas" && d.series.length === 2)!;
    expect(ventas.series.map((s) => s.label)).toEqual(["Ventas", "Costos"]);
  });

  it("texto sin tablas no genera datasets", () => {
    const stats = computeStatistics([]);
    expect(stats.datasets).toHaveLength(0);
  });
});
