"use client";

import Link from "next/link";
import { useState, type ChangeEvent, type DragEvent } from "react";
import { FileSpreadsheet, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type { CellValue, Dataset, Project } from "./contracts";
import { demoPath } from "./catalog";
import { Chart } from "./chart";
import {
  DataTable,
  DemoHeader,
  DemoLink,
  ErrorList,
  Field,
  formatCount,
  formatSize,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "./ui";
import { validateCsv } from "./validation";

export function CsvSelection() {
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [error, setError] = useState<string>();
  const [reviewed, setReviewed] = useState(false);
  const [dragging, setDragging] = useState(false);
  function choose(selected: File | undefined) {
    if (!selected) return;
    const message = validateCsv(selected);
    setError(message);
    setReviewed(false);
    setFile(message ? null : { name: selected.name, size: selected.size });
  }
  function change(event: ChangeEvent<HTMLInputElement>) {
    choose(event.target.files?.[0]);
    event.target.value = "";
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length !== 1) {
      setError("Select one CSV file at a time.");
      setFile(null);
      setReviewed(false);
      return;
    }
    choose(event.dataTransfer.files[0]);
  }
  return (
    <Panel
      title="CSV intake preview"
      description="Choose or drop a CSV to check its name, reported type and size. File contents are never read or uploaded."
    >
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border-strong"}`}
      >
        <UploadCloud
          className="mx-auto mb-2 size-7 text-primary"
          aria-hidden="true"
        />
        <p className="text-sm font-medium">Drop a CSV file here</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Up to 500 MB provisional ceiling · Server validation pending
        </p>
        <label
          htmlFor="csv-file"
          className="mt-3 inline-block text-sm font-medium"
        >
          Select CSV file
        </label>
        <Input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          className="mx-auto mt-2 max-w-sm"
          onChange={change}
        />
      </div>
      {error && <ErrorList errors={[error]} />}
      {file && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3">
          <FileSpreadsheet className="size-5 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="break-all text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatSize(file.size)} · Local selection
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear selected file"
            onClick={() => {
              setFile(null);
              setError(undefined);
              setReviewed(false);
            }}
          >
            <X className="size-4" />
          </Button>
        </div>
      )}
      <Button onClick={() => setReviewed(true)} disabled={!file}>
        Review selection
      </Button>
      {reviewed && (
        <Notice>
          <p role="status">
            File metadata validated. Open an authenticated private project to
            upload and profile actual CSV data.
          </p>
        </Notice>
      )}
    </Panel>
  );
}

export function DatasetDirectory({
  project,
  datasets,
}: {
  project: Project;
  datasets: readonly Dataset[];
}) {
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Datasets"
        description="Review immutable sample dataset versions and prepare a local file selection."
      />
      <Panel title="Dataset versions">
        <DataTable
          rows={datasets}
          rowKey={(dataset) => dataset.id}
          caption="Sample dataset versions"
          columns={[
            {
              label: "Dataset",
              cell: (d) => (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={demoPath(project.id, `datasets/${d.id}`)}
                >
                  {d.name}
                </Link>
              ),
            },
            { label: "Version", cell: (d) => d.version },
            { label: "Rows", cell: (d) => formatCount(d.profile.rows) },
            { label: "Columns", cell: (d) => d.profile.columns.length },
            { label: "Size", cell: (d) => formatSize(d.sizeBytes) },
            {
              label: "State",
              cell: () => (
                <StatusIndicator
                  tone="success"
                  label="Sample profile"
                  compact
                />
              ),
            },
            {
              label: "Inspect",
              cell: (d) => (
                <DemoLink projectId={project.id} section={`datasets/${d.id}`}>
                  View profile
                </DemoLink>
              ),
            },
          ]}
        />
      </Panel>
      <CsvSelection />
    </div>
  );
}

export function DatasetDetail({
  project,
  dataset,
}: {
  project: Project;
  dataset: Dataset;
}) {
  const p = dataset.profile;
  const distributionColumns = p.columns.filter(
    (column) => column.distribution?.length,
  );
  const [feature, setFeature] = useState(distributionColumns[0]?.name ?? "");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const selected = distributionColumns.find(
    (column) => column.name === feature,
  );
  const columns = p.columns.filter(
    (column) =>
      (filter === "all" || column.type === filter) &&
      column.name.toLowerCase().includes(search.toLowerCase()),
  );
  const numeric = p.columns.filter(
    (column) => column.type === "numerical",
  ).length;
  const targetCount = p.targetDistribution.reduce(
    (sum, point) => sum + point.value,
    0,
  );
  const minority = [...p.targetDistribution].sort(
    (a, b) => a.value - b.value,
  )[0];
  const distributionDescription =
    project.task === "classification" && minority && targetCount > 0
      ? `${p.distributionKind} sample counts · Smallest class: ${minority.label} (${((minority.value / targetCount) * 100).toFixed(1)}%). Review class imbalance before training.`
      : `${p.distributionKind} sample counts · Values grouped by price range.`;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title={dataset.name}
        description={`Sample dataset · ${dataset.version} · Target: ${dataset.target}`}
        actions={
          <DemoLink projectId={project.id} section="experiments/new" primary>
            Configure experiment
          </DemoLink>
        }
      />
      <Stats
        items={[
          {
            label: "Rows",
            value: formatCount(p.rows),
            detail: "Exact sample count",
          },
          {
            label: "Columns",
            value: p.columns.length,
            detail: `${numeric} numeric · ${p.columns.length - numeric} categorical`,
          },
          {
            label: "File size",
            value: formatSize(dataset.sizeBytes),
            detail: "Sample metadata",
          },
          {
            label: "Missing cells",
            value: formatCount(p.missingCells),
            detail: `${((p.missingCells / (p.rows * p.columns.length)) * 100).toFixed(2)}% · exact`,
          },
        ]}
      />
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Chart
          kind="bar"
          title="Target distribution"
          description={distributionDescription}
          data={p.targetDistribution.map((point) => ({ ...point }))}
          x="label"
          series={[{ key: "value", name: "Rows" }]}
        />
        <Panel
          title="Feature distribution"
          action={
            <div className="w-40">
              <Field id="distribution-feature" label="Feature">
                <NativeSelect
                  id="distribution-feature"
                  value={feature}
                  onChange={(event) => setFeature(event.target.value)}
                >
                  {distributionColumns.map((column) => (
                    <option key={column.name}>{column.name}</option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          }
        >
          {selected?.distribution ? (
            <Chart
              kind="bar"
              title={selected.name}
              description="Illustrative sample distribution, missing values excluded."
              data={selected.distribution.map((point) => ({ ...point }))}
              x="label"
              series={[{ key: "value", name: "Rows" }]}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              No distribution available.
            </p>
          )}
        </Panel>
      </div>
      <Panel
        title="Columns and numerical summaries"
        description="Exact, approximate and sampled values are explicitly labelled."
      >
        <div className="flex flex-wrap gap-3">
          <div className="flex-1 basis-44">
            <Field id="column-search" label="Find a column">
              <Input
                id="column-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
          </div>
          <div className="w-40">
            <Field id="column-type" label="Data type">
              <NativeSelect
                id="column-type"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">All types</option>
                <option value="numerical">Numerical</option>
                <option value="categorical">Categorical</option>
              </NativeSelect>
            </Field>
          </div>
        </div>
        <DataTable
          rows={columns}
          rowKey={(c) => c.name}
          caption="Column profile and summary statistics"
          columns={[
            {
              label: "Column",
              cell: (c) => (
                <div className="font-mono">
                  {c.name}
                  {c.identifier && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      ID
                    </span>
                  )}
                  {c.name === dataset.target && (
                    <span className="ml-2 text-xs text-primary">Target</span>
                  )}
                </div>
              ),
            },
            { label: "Type", cell: (c) => c.type },
            { label: "Missing (exact)", cell: (c) => c.missing },
            {
              label: "Cardinality",
              cell: (c) => (
                <>
                  {formatCount(c.cardinality)}{" "}
                  <span className="text-xs text-muted-foreground">
                    {c.cardinalityKind}
                  </span>
                </>
              ),
            },
            {
              label: "Min / max",
              cell: (c) =>
                c.summary ? `${c.summary.min} / ${c.summary.max}` : "—",
            },
            {
              label: "Mean / median",
              cell: (c) =>
                c.summary ? `${c.summary.mean} / ${c.summary.median}` : "—",
            },
            { label: "Std. deviation", cell: (c) => c.summary?.std ?? "—" },
            { label: "Summary scope", cell: (c) => c.summary?.kind ?? "—" },
          ]}
        />
        {!columns.length && (
          <p className="text-sm text-muted-foreground">
            No columns match the search.
          </p>
        )}
      </Panel>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel
          title="Correlation heatmap"
          description={`${p.correlations.kind} Pearson correlations across numerical features.`}
        >
          <div
            tabIndex={0}
            aria-label="Correlation matrix"
            className="overflow-x-auto"
          >
            <table className="w-full text-xs text-numeric">
              <caption className="sr-only">
                Sample correlation coefficients
              </caption>
              <thead>
                <tr>
                  <th></th>
                  {p.correlations.features.map((name) => (
                    <th
                      key={name}
                      scope="col"
                      className="px-2 py-2 text-left font-medium"
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.correlations.features.map((row, i) => (
                  <tr key={row}>
                    <th scope="row" className="px-2 py-3 text-left">
                      {row}
                    </th>
                    {p.correlations.values[i].map((value, j) => (
                      <td
                        key={j}
                        className="border border-border p-2 text-center font-mono font-medium"
                        style={{
                          background: `color-mix(in oklch, var(--${value < 0 ? "warning" : "primary"}) ${Math.round(Math.abs(value) * 28)}%, var(--card))`,
                        }}
                      >
                        {value.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Negative associations use amber. Correlation does not establish
            causality or prove leakage.
          </p>
        </Panel>
        <Panel title="Quality and admission review">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <dt className="text-muted-foreground">Duplicate records</dt>
            <dd>
              {p.duplicates.count} ({p.duplicates.kind})
            </dd>
            <dt className="text-muted-foreground">Estimated RAM</dt>
            <dd>{p.resources.memoryMb} MB (approx.)</dd>
            <dt className="text-muted-foreground">Encoded width</dt>
            <dd>{p.resources.encodedWidth} (approx.)</dd>
          </dl>
          {p.warnings.map((warning) => (
            <Notice key={warning.title} tone={warning.severity}>
              <strong>{warning.title}</strong>
              <p className="mt-1 text-xs">{warning.detail}</p>
            </Notice>
          ))}
          <p className="text-xs text-muted-foreground">
            Estimates are synthetic and provisional. Backend admission will
            account for actual encoding, memory and workload.
          </p>
        </Panel>
      </div>
      <Panel
        title="Dataset preview"
        description={`Bounded sample · ${p.preview.length} illustrative rows. No CSV is loaded into browser memory.`}
      >
        <DataTable<Record<string, CellValue>>
          rows={p.preview}
          rowKey={(row) => String(row[p.columns[0].name])}
          caption="Dataset preview"
          columns={p.columns.map((column) => ({
            label: column.name,
            cell: (row: Record<string, CellValue>) =>
              row[column.name] == null ? (
                <span className="text-warning">Missing</span>
              ) : (
                String(row[column.name])
              ),
          }))}
        />
      </Panel>
    </div>
  );
}
