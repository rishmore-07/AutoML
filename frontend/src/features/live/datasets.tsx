"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type DragEvent } from "react";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Chart } from "@/features/workspace/chart";
import {
  DataTable,
  ErrorList,
  Field,
  NativeSelect,
  Notice,
  Panel,
  Stats,
  formatCount,
  formatSize,
} from "@/features/workspace/ui";
import { errorMessage, useAuth } from "./auth";
import {
  isDataset,
  isDatasetPage,
  isDeleted,
  isPreview,
  isProfile,
  isTarget,
  isLimits,
  pathDataset,
  pathProject,
  type LiveDataset,
  type LiveProfile,
  type LiveProject,
} from "./contracts";
import { useResource } from "./use-resource";
import { ConfirmDelete, LoadError } from "./projects";

const labelStatus = (status: string) => status.replaceAll("_", " ");
const numeric = (value: number | null | undefined) =>
  value == null ? "—" : Number(value.toPrecision(6)).toLocaleString();
const isReady = (dataset: LiveDataset) =>
  ["ready_for_profiling", "ready", "profiling"].includes(dataset.status);

function UploadCsv({
  project,
  onUploaded,
  onError,
}: {
  project: LiveProject;
  onUploaded: (dataset: LiveDataset) => void;
  onError: () => void;
}) {
  const { api } = useAuth();
  const formId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const limits = useResource("/api/v1/me/limits", isLimits);
  const ceiling = limits.data?.upload_max_bytes ?? 10_000_000;
  function choose(selected?: File) {
    if (!selected) return;
    setError("");
    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setFile(null);
      setError("Select a CSV file.");
      return;
    }
    if (!selected.size || selected.size > ceiling) {
      setFile(null);
      setError(`Select a nonempty CSV no larger than ${formatSize(ceiling)}.`);
      return;
    }
    setFile(selected);
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!busy) choose(event.dataTransfer.files[0]);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const dataset = await api(
        `${pathProject(project.id)}/datasets/upload?${new URLSearchParams({ filename: file.name })}`,
        isDataset,
        {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: file,
          timeoutMs: 140_000,
        },
      );
      setFile(null);
      onUploaded(dataset);
    } catch (failure) {
      setError(errorMessage(failure));
      onError();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title="Upload CSV"
      description={
        limits.data
          ? `Private original and validated Parquet artifacts. Current intake ceiling: ${formatSize(ceiling)}, ${formatCount(limits.data.dataset_max_rows)} rows and ${limits.data.dataset_max_columns} columns.`
          : "Private original and validated Parquet artifacts. Server-side intake limits apply."
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={`rounded-lg border border-dashed p-5 text-center ${dragging ? "border-primary bg-primary/10" : "border-border-strong bg-muted/20"}`}
        >
          <UploadCloud
            className="mx-auto mb-2 size-7 text-primary"
            aria-hidden="true"
          />
          <p className="text-sm font-medium">
            Drop a UTF-8 CSV or select a file
          </p>
          <div className="mx-auto mt-3 max-w-sm text-left">
            <Field id={`${formId}-csv`} label="Select CSV file">
              <Input
                id={`${formId}-csv`}
                type="file"
                accept=".csv,text/csv"
                disabled={busy}
                onChange={(e) => choose(e.target.files?.[0])}
              />
            </Field>
          </div>
        </div>
        {file && (
          <p className="text-sm font-medium break-words">
            {file.name} · {formatSize(file.size)}
          </p>
        )}
        <ErrorList errors={error ? [error] : []} />
        <Button type="submit" disabled={!file || busy}>
          {busy ? "Uploading and validating…" : "Upload and validate"}
        </Button>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            Streaming your file, validating records and converting to Parquet.
            The server will return the actual result.
          </p>
        )}
      </form>
    </Panel>
  );
}

export function LiveDatasets({ project }: { project: LiveProject }) {
  const router = useRouter();
  const { api } = useAuth();
  const [offset, setOffset] = useState(0);
  const directory = useResource(
    `${pathProject(project.id)}/datasets?limit=20&offset=${offset}`,
    isDatasetPage,
  );
  const url = `/projects/${project.id}/datasets`;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={project.name}
        title="Datasets"
        description="Upload private tabular data and inspect persisted dataset versions."
      />
      <UploadCsv
        project={project}
        onUploaded={(dataset) => router.push(`${url}/${dataset.id}`)}
        onError={directory.refresh}
      />
      <Panel
        title="Dataset versions"
        description={
          directory.data
            ? `${directory.data.total} records`
            : "Your validated and failed intake records"
        }
      >
        {directory.loading && <p role="status">Loading datasets…</p>}
        {directory.error != null && (
          <LoadError error={directory.error} retry={directory.refresh} />
        )}
        {directory.data &&
          (directory.data.items.length ? (
            <DataTable
              rows={directory.data.items}
              rowKey={(d) => d.id}
              caption="Private datasets"
              columns={[
                {
                  label: "File",
                  cell: (d) => (
                    <Link
                      href={`${url}/${d.id}`}
                      className="break-all font-medium text-primary hover:underline"
                    >
                      {d.filename}
                    </Link>
                  ),
                },
                { label: "Size", cell: (d) => formatSize(d.size_bytes) },
                {
                  label: "Rows",
                  cell: (d) =>
                    d.row_count == null ? "—" : formatCount(d.row_count),
                },
                {
                  label: "Status",
                  cell: (d) => (
                    <span className="capitalize">{labelStatus(d.status)}</span>
                  ),
                },
                { label: "Target", cell: (d) => d.target_column ?? "—" },
                {
                  label: "Actions",
                  cell: (d) => (
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`${url}/${d.id}`}>Inspect</Link>
                      </Button>
                      <ConfirmDelete
                        label="Delete dataset"
                        description="The original file, Parquet and stored profile will be removed."
                        onDelete={async () => {
                          await api(pathDataset(project.id, d.id), isDeleted, {
                            method: "DELETE",
                            timeoutMs: 60_000,
                          });
                          directory.refresh();
                        }}
                      />
                    </div>
                  ),
                },
              ]}
            />
          ) : (
            <EmptyState
              icon={<FileSpreadsheet className="size-5" />}
              title="No datasets yet"
              description="Upload a CSV to begin."
            />
          ))}
        {directory.data && directory.data.total > 20 && (
          <div className="flex gap-3">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset((v) => Math.max(0, v - 20))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={offset + 20 >= directory.data.total}
              onClick={() => setOffset((v) => v + 20)}
            >
              Next
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

function DatasetPreview({ dataset }: { dataset: LiveDataset }) {
  const [offset, setOffset] = useState(0);
  const preview = useResource(
    `${pathDataset(dataset.project_id, dataset.id)}/preview?offset=${offset}&limit=20`,
    isPreview,
  );
  return (
    <Panel
      title="Dataset preview"
      description="First or next 20 stored records. Very long cell values are shortened for display."
    >
      {preview.loading && <p role="status">Loading preview…</p>}
      {preview.error != null && (
        <LoadError error={preview.error} retry={preview.refresh} />
      )}
      {preview.data && (
        <>
          <DataTable
            rows={preview.data.rows.map((row, index) => ({
              row,
              index: index + offset + 1,
            }))}
            caption="Real dataset preview"
            rowKey={({ index }) => String(index)}
            columns={[
              { label: "Row", cell: (r) => r.index },
              ...preview.data.columns.map((name, index) => ({
                label: name,
                cell: (r: { row: (string | number | boolean | null)[] }) =>
                  r.row[index] == null ? (
                    <span className="text-muted-foreground">Missing</span>
                  ) : (
                    <span className="block max-w-64 whitespace-pre-wrap break-words">
                      {String(r.row[index])}
                    </span>
                  ),
              })),
            ]}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset((v) => Math.max(0, v - 20))}
            >
              Previous
            </Button>
            <span className="text-xs text-muted-foreground">
              {offset + 1}–{Math.min(offset + 20, preview.data.total)} of{" "}
              {formatCount(preview.data.total)} rows
            </span>
            <Button
              variant="outline"
              disabled={offset + 20 >= preview.data.total}
              onClick={() => setOffset((v) => v + 20)}
            >
              Next
            </Button>
          </div>
          {preview.data.cells_truncated && (
            <Notice>
              Long preview values are truncated to 512 characters.
            </Notice>
          )}
        </>
      )}
    </Panel>
  );
}

function ProfileView({ profile }: { profile: LiveProfile }) {
  const p = profile.statistics;
  const formId = useId();
  const [columnName, setColumnName] = useState(p.columns[0]?.name ?? "");
  const column = p.columns.find((c) => c.name === columnName);
  const points = column?.numerical?.histogram ?? column?.categories ?? [];
  return (
    <div className="space-y-5">
      <Panel
        title="Statistical profile"
        description={`Schema v${profile.schema_version} · ${p.sampling.strategy} · Counts: ${p.counts_kind}.`}
      >
        <Stats
          items={[
            { label: "Rows", value: formatCount(p.rows) },
            { label: "Columns", value: p.column_count },
            { label: "Missing cells", value: formatCount(p.missing_cells) },
            { label: "Duplicate rows", value: formatCount(p.duplicate_rows) },
          ]}
        />
        <Stats
          items={Object.entries(p.type_counts).map(([name, value]) => ({
            label: name,
            value,
          }))}
        />
        <p className="text-xs text-muted-foreground">
          Processed Parquet {formatSize(p.processed_bytes)} · Profiling{" "}
          {numeric(p.profile_seconds)} s · Peak subprocess RSS{" "}
          {numeric(p.peak_rss_kib / 1024)} MiB.
        </p>
      </Panel>
      <Panel
        title="Column summary"
        description="Inferred type and exact missing/distinct counts; numeric quartiles are approximate."
      >
        <DataTable
          rows={p.columns}
          rowKey={(c) => c.name}
          caption="Real column profile"
          columns={[
            {
              label: "Column",
              cell: (c) => (
                <span className="font-medium break-all">{c.name}</span>
              ),
            },
            { label: "Type", cell: (c) => c.type },
            {
              label: "Missing",
              cell: (c) => `${c.missing} (${c.missing_percentage}%)`,
            },
            { label: "Distinct", cell: (c) => c.distinct },
            { label: "Mean", cell: (c) => numeric(c.numerical?.mean) },
            { label: "Median", cell: (c) => numeric(c.numerical?.median) },
            {
              label: "Findings",
              cell: (c) =>
                [
                  c.constant && "Constant",
                  c.identifier && "Potential identifier",
                  c.rare_categories && `${c.rare_categories} rare categories`,
                ]
                  .filter(Boolean)
                  .join(" · ") || "—",
            },
          ]}
        />
      </Panel>
      <Panel
        title="Feature distribution"
        action={
          <div className="w-48">
            <Field id={`${formId}-distribution`} label="Feature">
              <NativeSelect
                id={`${formId}-distribution`}
                value={columnName}
                onChange={(e) => setColumnName(e.target.value)}
              >
                {p.columns.map((c) => (
                  <option key={c.name}>{c.name}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        }
      >
        {column && (
          <>
            <p className="text-xs text-muted-foreground">
              {column.conversion} · {column.missing} missing
            </p>
            {column.numerical && (
              <Stats
                items={[
                  { label: "Minimum", value: numeric(column.numerical.min) },
                  { label: "Maximum", value: numeric(column.numerical.max) },
                  {
                    label: "Standard deviation",
                    value: numeric(column.numerical.std),
                  },
                  {
                    label: "Potential outliers",
                    value: column.numerical.potential_outliers,
                  },
                  {
                    label: "Q1 (approx.)",
                    value: numeric(column.numerical.q1),
                  },
                  {
                    label: "Q3 (approx.)",
                    value: numeric(column.numerical.q3),
                  },
                ]}
              />
            )}
            {points.length ? (
              <Chart
                kind="bar"
                title={column.name}
                description={
                  column.numerical
                    ? "Bounded histogram of observed numeric values."
                    : "Most frequent categories and observed counts, with bounded labels."
                }
                data={points.map((point) => ({
                  label: point.label,
                  value: point.value,
                }))}
                x="label"
                series={[{ key: "value", name: "Count" }]}
              />
            ) : (
              <p>No nonmissing values.</p>
            )}
          </>
        )}
      </Panel>
      <Panel
        title="Correlation matrix"
        description={`Exact pairwise correlation over up to ${p.correlations.width_limit} numeric fields. Missing values excluded pairwise.`}
      >
        {p.correlations.features.length ? (
          <DataTable
            rows={p.correlations.features.map((name, index) => ({
              name,
              index,
            }))}
            caption="Numeric correlation matrix"
            rowKey={(row) => row.name}
            columns={[
              { label: "Feature", cell: (row) => row.name },
              ...p.correlations.features.map((name, col) => ({
                label: name,
                cell: (row: { name: string; index: number }) =>
                  numeric(p.correlations.values[row.index][col]),
              })),
            ]}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            No numeric correlations are available.
          </p>
        )}
      </Panel>
      <Panel
        title="Data quality findings"
        description="Heuristic observations require inspection before training."
      >
        {p.warnings.length ? (
          <ul className="space-y-2 text-sm">
            {p.warnings.map((warning, index) => (
              <li key={index} className="rounded-md border border-border p-2">
                <span className="font-medium">
                  {warning.column || "Dataset"}
                </span>{" "}
                · {warning.message}
              </li>
            ))}
          </ul>
        ) : (
          <p>No detected quality warnings within the profiling checks.</p>
        )}
      </Panel>
      <Panel
        title="Provisional resource estimate"
        description="Estimated transformed matrix dimensions and memory; training admission will require further checks."
      >
        <Stats
          items={[
            {
              label: "Raw file",
              value: formatSize(p.resource_estimates.raw_bytes),
            },
            {
              label: "Estimated transformed width",
              value: formatCount(p.resource_estimates.estimated_width),
            },
            {
              label: "Dense matrix",
              value: formatSize(p.resource_estimates.dense_bytes),
            },
            {
              label: "Sparse estimate",
              value: formatSize(p.resource_estimates.sparse_bytes),
            },
          ]}
        />
        <Notice>{p.resource_estimates.assumptions}</Notice>
        {p.resource_estimates.warnings.map((w) => (
          <Notice key={w} tone="warning">
            {w}
          </Notice>
        ))}
      </Panel>
    </div>
  );
}

function TargetSelection({
  dataset,
  onSaved,
}: {
  dataset: LiveDataset;
  onSaved: () => void;
}) {
  const { api } = useAuth();
  const formId = useId();
  const [column, setColumn] = useState(dataset.target_column ?? "");
  const [task, setTask] = useState(dataset.task ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const analysis = useResource(
    column
      ? `${pathDataset(dataset.project_id, dataset.id)}/target?${new URLSearchParams({ column })}`
      : null,
    isTarget,
  );
  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!column || !task) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `${pathDataset(dataset.project_id, dataset.id)}/target`,
        isDataset,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ column, task }),
        },
      );
      onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title="Target and task selection"
      description="Inspect the recommendation, then explicitly confirm classification or regression."
    >
      {dataset.target_column && dataset.task && (
        <Notice>
          Confirmed target: <strong>{dataset.target_column}</strong> ·{" "}
          <strong>{dataset.task}</strong>
        </Notice>
      )}
      <form onSubmit={confirm} className="space-y-4">
        <Field id={`${formId}-target`} label="Target column">
          <NativeSelect
            id={`${formId}-target`}
            value={column}
            onChange={(e) => {
              setColumn(e.target.value);
              setTask("");
            }}
          >
            <option value="">Select target</option>
            {dataset.columns?.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </NativeSelect>
        </Field>
        {analysis.loading && <p role="status">Analyzing target…</p>}
        {analysis.error != null && (
          <LoadError error={analysis.error} retry={analysis.refresh} />
        )}
        {analysis.data && (
          <>
            <Stats
              items={[
                {
                  label: "Recommendation",
                  value: analysis.data.recommended_task || "Review required",
                },
                { label: "Type", value: analysis.data.type },
                { label: "Distinct", value: analysis.data.distinct },
                { label: "Missing", value: analysis.data.missing },
              ]}
            />
            {analysis.data.warnings.map((w) => (
              <Notice key={w} tone="warning">
                {w}
              </Notice>
            ))}
            {analysis.data.resource_estimates && (
              <Notice>
                Estimated feature width after excluding this target:{" "}
                {formatCount(analysis.data.resource_estimates.estimated_width)}.
                Estimated dense matrix:{" "}
                {formatSize(analysis.data.resource_estimates.dense_bytes)}.
              </Notice>
            )}
            {analysis.data.distribution.length > 0 && (
              <Chart
                title="Target distribution"
                description="Bounded categories or numeric bins from the stored profile."
                kind="bar"
                data={analysis.data.distribution.map((p) => ({
                  label: p.label,
                  value: p.value,
                }))}
                x="label"
                series={[{ key: "value", name: "Rows" }]}
              />
            )}
            <Field id={`${formId}-task`} label="Confirm task">
              <NativeSelect
                id={`${formId}-task`}
                value={task}
                onChange={(e) => setTask(e.target.value as typeof task)}
              >
                <option value="">Choose task</option>
                <option
                  value="classification"
                  disabled={analysis.data.distinct > 20}
                >
                  Classification
                </option>
                <option
                  value="regression"
                  disabled={analysis.data.type !== "numerical"}
                >
                  Regression
                </option>
              </NativeSelect>
            </Field>
            <Button
              type="submit"
              disabled={busy || !task || !analysis.data.supported}
            >
              {busy ? "Saving…" : "Confirm target and task"}
            </Button>
          </>
        )}
        <ErrorList errors={error ? [error] : []} />
      </form>
    </Panel>
  );
}

export function LiveDatasetDetail({
  project,
  datasetId,
}: {
  project: LiveProject;
  datasetId: string;
}) {
  const { api } = useAuth();
  const router = useRouter();
  const path = pathDataset(project.id, datasetId);
  const resource = useResource(path, isDataset);
  const profile = useResource(
    resource.data?.status === "ready" ? `${path}/profile` : null,
    isProfile,
  );
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    setProcessing(true);
    setError("");
    try {
      await api(`${path}/profile`, isProfile, {
        method: "POST",
        timeoutMs: 140_000,
      });
      resource.refresh();
      profile.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
      resource.refresh();
    } finally {
      setProcessing(false);
    }
  }
  if (resource.loading) return <p role="status">Loading dataset…</p>;
  if (resource.error || !resource.data)
    return (
      <div className="space-y-4">
        <PageHeader
          title="Dataset unavailable"
          description="This dataset could not be loaded."
        />
        <LoadError
          error={resource.error || new Error("Dataset unavailable")}
          retry={resource.refresh}
        />
        <Button asChild>
          <Link href={`/projects/${project.id}/datasets`}>
            Back to datasets
          </Link>
        </Button>
      </div>
    );
  const d = resource.data;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={project.name}
        title={d.filename}
        description={`Private dataset v${d.version} · ${labelStatus(d.status)}`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href={`/projects/${project.id}/datasets`}>
                Back to datasets
              </Link>
            </Button>
            <ConfirmDelete
              label={
                d.status === "deleting"
                  ? "Retry dataset deletion"
                  : "Delete dataset"
              }
              description="Delete the original CSV, processed Parquet and stored profile."
              onDelete={async () => {
                await api(path, isDeleted, {
                  method: "DELETE",
                  timeoutMs: 60_000,
                });
                router.push(`/projects/${project.id}/datasets`);
              }}
            />
          </>
        }
      />
      <Stats
        items={[
          { label: "Original size", value: formatSize(d.size_bytes) },
          { label: "Parquet size", value: formatSize(d.processed_bytes) },
          {
            label: "Rows",
            value: d.row_count == null ? "—" : formatCount(d.row_count),
          },
          { label: "Columns", value: d.column_count ?? "—" },
        ]}
      />
      {d.checksum && (
        <Panel title="Artifact metadata">
          <p className="text-xs break-all font-mono">SHA-256 {d.checksum}</p>
          <p className="text-sm text-muted-foreground">
            Uploaded {new Date(d.created_at).toLocaleString()}
          </p>
        </Panel>
      )}
      {d.error != null && <Notice tone="warning">{d.error}</Notice>}
      {isReady(d) && (
        <>
          <DatasetPreview key={d.id} dataset={d} />
          {d.status !== "ready" && (
            <Panel
              title="Generate statistical profile"
              description="The server runs bounded analytical queries against validated Parquet and persists the result."
            >
              <Button disabled={processing} onClick={() => void generate()}>
                {processing ? "Profiling dataset…" : "Generate profile"}
              </Button>
              <ErrorList errors={error ? [error] : []} />
            </Panel>
          )}
          {profile.loading && <p role="status">Loading profile…</p>}
          {profile.error != null && (
            <LoadError error={profile.error} retry={profile.refresh} />
          )}
          {profile.data && (
            <>
              <ProfileView profile={profile.data} />
              <TargetSelection
                key={`${d.id}:${d.target_column}:${d.task}`}
                dataset={d}
                onSaved={resource.refresh}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
