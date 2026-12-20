import Link from "next/link";
import type { ReactNode, SelectHTMLAttributes } from "react";
import { ArrowUpRight, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type { Project } from "./contracts";
import { demoPath } from "./catalog";

export function DemoHeader({
  project,
  title,
  description,
  actions,
}: {
  project: Project;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <PageHeader
      eyebrow={project.name}
      title={title}
      description={description}
      badge={
        <StatusIndicator
          tone="info"
          label={
            project.task === "classification" ? "Classification" : "Regression"
          }
          compact
        />
      }
      actions={actions}
    />
  );
}

export function Panel({
  title,
  description,
  children,
  action,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      <div className="min-w-0 space-y-4 p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function Stats({
  items,
}: {
  items: readonly { label: string; value: ReactNode; detail?: string }[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 bg-card p-3 sm:p-4">
          <dt className="text-xs font-medium text-muted-foreground">
            {item.label}
          </dt>
          <dd className="mt-2 break-words font-mono text-lg font-semibold text-numeric sm:text-xl">
            {item.value}
          </dd>
          {item.detail && (
            <dd className="mt-1 text-xs text-muted-foreground">
              {item.detail}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

export function Notice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning";
}) {
  return (
    <div
      className={`flex min-w-0 items-start gap-2 rounded-md border p-3 text-sm leading-relaxed ${tone === "warning" ? "border-warning/30 bg-warning-muted" : "border-info/25 bg-info-muted"}`}
    >
      <Info
        className={`mt-0.5 size-4 shrink-0 ${tone === "warning" ? "text-warning" : "text-info"}`}
        aria-hidden="true"
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ErrorList({ errors }: { errors: readonly string[] }) {
  return errors.length > 0 ? (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive-muted p-3 text-sm"
    >
      <p className="font-semibold text-destructive">
        Please resolve the following
      </p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </div>
  ) : null;
}

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function NativeSelect({
  children,
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-2 disabled:opacity-50 ${className}`}
    >
      {children}
    </select>
  );
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  caption,
}: {
  rows: readonly T[];
  columns: readonly { label: string; cell: (row: T) => ReactNode }[];
  rowKey: (row: T) => string;
  caption: string;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={caption}
      className="max-w-full overflow-x-auto rounded-md border border-border focus-visible:outline-2"
    >
      <table className="w-full min-w-max border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className="whitespace-nowrap px-3 py-2.5 font-medium"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className="border-t border-border hover:bg-muted/30"
            >
              {columns.map((column) => (
                <td
                  key={column.label}
                  className="max-w-sm px-3 py-2.5 align-top text-numeric"
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DemoLink({
  projectId,
  section,
  children,
  primary = false,
}: {
  projectId: string;
  section?: string;
  children: ReactNode;
  primary?: boolean;
}) {
  return (
    <Button asChild variant={primary ? "default" : "outline"} size="sm">
      <Link href={demoPath(projectId, section)}>
        {children}
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </Link>
    </Button>
  );
}

export const formatCount = (value: number) => value.toLocaleString("en-US");
export const formatSize = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(2)} MB`
    : `${(bytes / 1000).toFixed(1)} KB`;
