"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import type { Chart } from "@/types/analysis";
import { Button } from "@/components/ui/button";

/** Paleta categórica validada (asignación en orden fijo, nunca cíclica por rango). */
export const SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
];

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };

export function formatNumber(value: number, unit: string | null, compact = false): string {
  const formatted = value.toLocaleString("es-PE", {
    maximumFractionDigits: 2,
    notation: compact && Math.abs(value) >= 10000 ? "compact" : "standard",
  });
  if (!unit) return formatted;
  return unit === "%" ? `${formatted} %` : `${unit} ${formatted}`;
}

function truncateLabel(s: string, max = 14): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

interface TooltipPayload {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function ChartTooltip({ active, payload, label, unit }: { active?: boolean; payload?: TooltipPayload[]; label?: string | number; unit: string | null }) {
  if (!active || !payload?.length) return null;
  const title = label ?? (payload[0]?.payload?.label as string | undefined);
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      {title !== undefined && <p className="mb-1 font-medium text-foreground">{String(title)}</p>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-muted-foreground">
          <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
          <span>{p.name}:</span>
          <span className="font-medium text-foreground tabular-nums">
            {typeof p.value === "number" ? formatNumber(p.value, unit) : String(p.value ?? "—")}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AnalysisChart({ chart }: { chart: Chart }) {
  const [showTable, setShowTable] = useState(false);
  const multi = chart.series.length > 1;
  const many = chart.data.length > 8;

  const common = {
    data: chart.data,
    margin: { top: 8, right: 24, left: 4, bottom: many ? 36 : 8 },
  };
  const xAxis = (
    <XAxis
      dataKey={chart.xKey}
      tick={AXIS_TICK}
      tickLine={false}
      axisLine={{ stroke: "var(--border)" }}
      interval={many ? "preserveStartEnd" : 0}
      angle={many ? -30 : 0}
      textAnchor={many ? "end" : "middle"}
      tickFormatter={(v: string) => truncateLabel(String(v))}
    />
  );
  const yAxis = (
    <YAxis
      tick={AXIS_TICK}
      tickLine={false}
      axisLine={false}
      width={64}
      tickFormatter={(v: number) => formatNumber(v, chart.unit === "%" ? "%" : null, true)}
    />
  );
  const grid = <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />;
  const tooltip = <Tooltip content={<ChartTooltip unit={chart.unit} />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />;
  const legend = multi ? <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "var(--foreground)" }} /> : null;

  let body: React.ReactElement;
  switch (chart.type) {
    case "line":
      body = (
        <LineChart {...common}>
          {grid}
          {xAxis}
          {yAxis}
          <Tooltip content={<ChartTooltip unit={chart.unit} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "4 4" }} />
          {legend}
          {chart.series.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={SERIES_COLORS[i]}
              strokeWidth={2}
              dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }}
              activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      );
      break;
    case "area":
      body = (
        <AreaChart {...common}>
          {grid}
          {xAxis}
          {yAxis}
          <Tooltip content={<ChartTooltip unit={chart.unit} />} cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "4 4" }} />
          {legend}
          {chart.series.map((s, i) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={SERIES_COLORS[i]}
              strokeWidth={2}
              fill={SERIES_COLORS[i]}
              fillOpacity={0.12}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      );
      break;
    case "pie": {
      const s = chart.series[0];
      body = (
        <PieChart>
          <Tooltip content={<ChartTooltip unit={chart.unit} />} />
          <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "var(--foreground)" }} />
          <Pie
            data={chart.data}
            dataKey={s.key}
            nameKey={chart.xKey}
            innerRadius="50%"
            outerRadius="80%"
            paddingAngle={1}
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {chart.data.map((_, i) => (
              <Cell key={i} fill={SERIES_COLORS[i % SERIES_COLORS.length]} />
            ))}
          </Pie>
        </PieChart>
      );
      break;
    }
    default:
      body = (
        <BarChart {...common} barCategoryGap="20%" barGap={2}>
          {grid}
          {xAxis}
          {yAxis}
          {tooltip}
          {legend}
          {chart.series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES_COLORS[i]} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false} />
          ))}
        </BarChart>
      );
  }

  return (
    <figure className="flex flex-col gap-3">
      <div className="flex justify-end no-print">
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setShowTable((v) => !v)}
          aria-pressed={showTable}
          aria-label={showTable ? "Ver gráfico" : "Ver datos en tabla"}
        >
          {showTable ? <BarChart3 /> : <Table2 />}
          {showTable ? "Gráfico" : "Datos"}
        </Button>
      </div>
      {showTable ? (
        <ChartTable chart={chart} />
      ) : (
        <div className="h-72 w-full" role="img" aria-label={`Gráfico: ${chart.title}`}>
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 288 }}>
            {body}
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

function ChartTable({ chart }: { chart: Chart }) {
  return (
    <div className="max-h-72 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Categoría</th>
            {chart.series.map((s) => (
              <th key={s.key} className="px-3 py-2 text-right font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chart.data.map((row, i) => (
            <tr key={i} className="border-t">
              <td className="px-3 py-1.5">{String(row[chart.xKey] ?? "")}</td>
              {chart.series.map((s) => (
                <td key={s.key} className="px-3 py-1.5 text-right tabular-nums">
                  {typeof row[s.key] === "number" ? formatNumber(row[s.key] as number, chart.unit) : "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
