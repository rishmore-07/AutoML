"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartSpec } from "./chart";

const colors = [
  "var(--primary)",
  "var(--success)",
  "var(--warning)",
  "var(--info)",
];
const axis = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltip = {
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  border: "1px solid var(--border)",
  borderRadius: 6,
  fontSize: 12,
};

export default function ChartCore({
  kind,
  data,
  x,
  series,
  xLabel,
  yLabel,
}: ChartSpec) {
  const rows = [...data];
  const grid = (
    <CartesianGrid
      stroke="var(--border)"
      strokeDasharray="3 3"
      vertical={false}
    />
  );
  const legend =
    series.length > 1 ? <Legend wrapperStyle={{ fontSize: 11 }} /> : null;
  const yAxis = (
    <YAxis
      tick={axis}
      axisLine={false}
      tickLine={false}
      width={48}
      label={
        yLabel
          ? { value: yLabel, angle: -90, position: "insideLeft", style: axis }
          : undefined
      }
    />
  );
  return (
    <ResponsiveContainer width="100%" height={238} minWidth={0}>
      {kind === "bar" ? (
        <BarChart
          data={rows}
          margin={{ top: 8, right: 10, bottom: 4, left: 0 }}
          accessibilityLayer
        >
          {grid}
          <XAxis
            dataKey={x}
            tick={axis}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          {yAxis}
          <Tooltip contentStyle={tooltip} />
          {legend}
          {series.map((item, i) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.name}
              fill={item.color ?? colors[i % colors.length]}
              radius={[3, 3, 0, 0]}
              maxBarSize={36}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      ) : kind === "line" ? (
        <LineChart
          data={rows}
          margin={{ top: 8, right: 10, bottom: 4, left: 0 }}
          accessibilityLayer
        >
          {grid}
          <XAxis
            dataKey={x}
            type={typeof rows[0]?.[x] === "number" ? "number" : "category"}
            tick={axis}
            tickLine={false}
            axisLine={false}
          />
          {yAxis}
          <Tooltip contentStyle={tooltip} />
          {legend}
          {series.map((item, i) => (
            <Line
              key={item.key}
              dataKey={item.key}
              name={item.name}
              stroke={item.color ?? colors[i % colors.length]}
              strokeWidth={2}
              dot={{ r: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      ) : (
        <ScatterChart
          margin={{ top: 4, right: 12, bottom: 15, left: 0 }}
          accessibilityLayer
        >
          {grid}
          <XAxis
            type="number"
            dataKey={x}
            name={xLabel ?? x}
            tick={axis}
            tickLine={false}
            axisLine={false}
            label={
              xLabel
                ? { value: xLabel, position: "bottom", style: axis }
                : undefined
            }
          />
          <YAxis
            type="number"
            dataKey={series[0].key}
            name={series[0].name}
            tick={axis}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <Tooltip contentStyle={tooltip} cursor={{ strokeDasharray: "3 3" }} />
          <Scatter
            name={series[0].name}
            data={rows}
            fill={series[0].color ?? colors[0]}
            isAnimationActive={false}
          />
        </ScatterChart>
      )}
    </ResponsiveContainer>
  );
}
