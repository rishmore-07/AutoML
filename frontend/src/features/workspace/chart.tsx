"use client";

import dynamic from "next/dynamic";

export interface ChartSpec {
  title: string;
  description: string;
  kind: "bar" | "line" | "scatter";
  data: readonly Record<string, string | number>[];
  x: string;
  series: readonly { key: string; name: string; color?: string }[];
  xLabel?: string;
  yLabel?: string;
}

const ChartCore = dynamic(() => import("./chart-core"), {
  ssr: false,
  loading: () => (
    <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
      Loading chart…
    </div>
  ),
});

export function Chart(props: ChartSpec) {
  const hasPointLabels =
    props.x !== "label" &&
    props.data.some((row) => typeof row.label === "string");
  return (
    <figure className="min-w-0 rounded-md border border-border bg-card p-3 sm:p-4">
      <figcaption className="space-y-1">
        <h3 className="text-sm font-medium">{props.title}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {props.description}
        </p>
      </figcaption>
      <div className="mt-3 min-w-0">
        <ChartCore {...props} />
      </div>
      <details className="mt-2 border-t border-border pt-2 text-xs">
        <summary className="cursor-pointer font-medium text-muted-foreground">
          View exact chart values
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left font-mono">
            <caption className="sr-only">{props.title} data</caption>
            <thead>
              <tr>
                {hasPointLabels && (
                  <th scope="col" className="p-1">
                    Candidate
                  </th>
                )}
                <th scope="col" className="p-1">
                  {props.xLabel ?? props.x}
                </th>
                {props.series.map((series) => (
                  <th key={series.key} scope="col" className="p-1">
                    {series.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.data.map((row, i) => (
                <tr key={i} className="border-t border-border">
                  {hasPointLabels && <td className="p-1">{row.label}</td>}
                  <td className="p-1">{row[props.x]}</td>
                  {props.series.map((series) => (
                    <td key={series.key} className="p-1 text-numeric">
                      {row[series.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
