"use client";

import Link from "next/link";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Plus, Send, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  NativeSelect,
  Notice,
  Panel,
  ErrorList,
  Stats,
} from "@/features/workspace/ui";
import { isJsonObject } from "@/lib/api/errors";
import { useAuth, errorMessage } from "./auth";
import { pathProject, type LiveProject } from "./contracts";
import { useResource } from "./use-resource";

type Item = { id: string; name: string };
type Status = {
  provider: string;
  model: string | null;
  datasets: Item[];
  experiments: Item[];
};
type Conversation = { id: string; title: string };
type Approval = {
  id: string;
  action: "train" | "explain" | "cancel";
  status: string;
  digest: string;
  expires_at: string;
  payload: { dataset?: string; configuration: Record<string, unknown> };
  admission: {
    decision: string;
    estimates?: Record<string, number>;
    warnings?: string[];
  };
  result: {
    job_id?: string;
    experiment_id?: string;
    status?: string;
    error?: string;
  } | null;
};
type Turn = {
  id: string;
  question: string;
  answer: string;
  created_at: string;
  evidence: { label: string; href: string; facts: Record<string, unknown> }[];
  telemetry: {
    status: string;
    provider: string;
    error?: string;
    intent: string;
    tools: { tool: string }[];
    duration_ms: number;
  };
  approvals: Approval[];
};
const list =
  <T,>(check: (v: unknown) => v is T) =>
  (v: unknown): v is T[] =>
    Array.isArray(v) && v.every(check);
const item = (v: unknown): v is Item =>
  isJsonObject(v) && typeof v.id === "string" && typeof v.name === "string";
const statusGuard = (v: unknown): v is Status =>
  isJsonObject(v) &&
  typeof v.provider === "string" &&
  list(item)(v.datasets) &&
  list(item)(v.experiments);
const conversation = (v: unknown): v is Conversation =>
  isJsonObject(v) && typeof v.id === "string" && typeof v.title === "string";
const approval = (v: unknown): v is Approval =>
  isJsonObject(v) &&
  typeof v.id === "string" &&
  typeof v.digest === "string" &&
  typeof v.status === "string" &&
  typeof v.expires_at === "string" &&
  isJsonObject(v.payload) &&
  isJsonObject(v.payload.configuration) &&
  isJsonObject(v.admission);
const turn = (v: unknown): v is Turn =>
  isJsonObject(v) &&
  typeof v.id === "string" &&
  typeof v.question === "string" &&
  typeof v.answer === "string" &&
  typeof v.created_at === "string" &&
  isJsonObject(v.telemetry) &&
  list(approval)(v.approvals) &&
  Array.isArray(v.evidence) &&
  v.evidence.every(
    (e) =>
      isJsonObject(e) &&
      typeof e.label === "string" &&
      typeof e.href === "string" &&
      e.href.startsWith("/projects/") &&
      isJsonObject(e.facts),
  );
const jobGuard = (v: unknown): v is { status: string } =>
  isJsonObject(v) && typeof v.status === "string";
const json = (body: unknown, method = "POST") => ({
  method,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
  timeoutMs: 35000,
});
const prompts = [
  "Analyse my dataset",
  "Check data quality",
  "Recommend a target",
  "Which metric should I use?",
  "Suggest algorithms",
  "Train two algorithms",
  "Optimise with 3 trials",
  "Training status",
  "Show results",
  "Compare models",
  "Explain feature importance",
  "Explain with SHAP",
  "Cancel training",
];

function EvidenceCard({ source }: { source: Turn["evidence"][number] }) {
  const facts = source.facts;
  const values = [
    ["rows", "Rows"],
    ["columns", "Columns"],
    ["missing_percentage", "Missing cells"],
    ["duplicates", "Duplicates"],
    ["algorithm", "Selected model"],
    ["metric", "Metric"],
    ["score", "Development"],
    ["held_out", "Held-out test"],
    ["method", "Method"],
    ["sample_rows", "Sample rows"],
    ["scale", "Output scale"],
  ]
    .filter(
      ([key]) =>
        typeof facts[key] === "number" || typeof facts[key] === "string",
    )
    .map(([key, label]) => ({
      label,
      value:
        typeof facts[key] === "number"
          ? Number(facts[key].toPrecision(5)).toLocaleString("en-US", {
              maximumFractionDigits: 6,
            }) + (key === "missing_percentage" ? "%" : "")
          : String(facts[key]),
    }));
  return (
    <div className="space-y-2">
      {values.length > 0 && <Stats items={values} />}
      <details>
        <summary className="cursor-pointer font-medium text-primary">
          {source.label}
        </summary>
        <Link className="underline" href={source.href}>
          Open source record
        </Link>
        <pre className="mt-2 whitespace-pre-wrap break-all text-xs">
          {JSON.stringify(facts, null, 2)}
        </pre>
      </details>
    </div>
  );
}

function JobLink({
  project,
  result,
}: {
  project: string;
  result: NonNullable<Approval["result"]>;
}) {
  const job = useResource(
    result.job_id ? `${pathProject(project)}/jobs/${result.job_id}` : null,
    jobGuard,
  );
  const current = job.data?.status ?? result.status;
  useEffect(() => {
    if (
      !current ||
      ["completed", "failed", "cancelled", "timed_out"].includes(current)
    )
      return;
    const timer = setTimeout(job.refresh, 3000);
    return () => clearTimeout(timer);
  }, [current, job.refresh, job.data, job.error]);
  if (!result.job_id) return <p>{result.error}</p>;
  return (
    <Link
      className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
      href={`/projects/${project}/experiments/${result.experiment_id}`}
    >
      Job {result.job_id.slice(0, 8)} · {current}
      <ArrowUpRight className="size-4" />
    </Link>
  );
}

function Proposal({
  record,
  project,
  base,
  refresh,
  disabled,
}: {
  record: Approval;
  project: string;
  base: `/${string}`;
  refresh: () => void;
  disabled: boolean;
}) {
  const { api } = useAuth();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const prefix = useId();
  const config = record.payload.configuration;
  const pending = record.status === "pending" && !expired;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(record.expires_at) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [pending, record.expires_at]);
  async function decide(
    action: "approve" | "reject" | "modify",
    configuration?: Record<string, unknown>,
  ) {
    setBusy(true);
    setError("");
    try {
      const endpoint = `${base}/approvals/${record.id}` as const;
      await api(
        action === "modify" ? endpoint : `${endpoint}/${action}`,
        approval,
        json(
          { digest: record.digest, configuration },
          action === "modify" ? "PATCH" : "POST",
        ),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      refresh();
    }
  }
  const title = {
    train: "Create experiment and queue training",
    explain: "Queue private explanation",
    cancel: "Request training cancellation",
  }[record.action];
  return (
    <section
      className="space-y-3 rounded-lg border border-primary/25 bg-background p-4"
      aria-label="Action proposal"
    >
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="size-4 text-primary" />
        <h3 className="font-semibold">{title}</h3>
        <span className="ml-auto text-xs capitalize text-muted-foreground">
          {expired ? "expired" : record.status}
        </span>
      </div>
      {record.payload.dataset && (
        <p>
          {record.payload.dataset} · v{String(config.dataset_version)}
        </p>
      )}
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[
          "target",
          "task",
          "metric",
          "algorithms",
          "strategy",
          "trial_budget",
          "cv_folds",
          "sampler",
          "budget_seconds",
          "method",
          "sample_size",
          "model_id",
          "seed",
          "profile",
        ]
          .filter((key) => key in config)
          .map((key) => (
            <div key={key}>
              <dt className="capitalize text-muted-foreground">
                {key.replaceAll("_", " ")}
              </dt>
              <dd className="font-medium">
                {Array.isArray(config[key])
                  ? config[key].join(", ")
                  : String(config[key])}
              </dd>
            </div>
          ))}
      </dl>
      <p className="text-sm">
        Admission {record.admission.decision.replaceAll("_", " ")}
        {record.admission.estimates?.estimated_peak_bytes
          ? ` · Estimated peak ${Math.ceil(record.admission.estimates.estimated_peak_bytes / 1048576)} MiB`
          : ""}
      </p>
      {record.admission.warnings?.map((w) => (
        <Notice key={w} tone="warning">
          {w}
        </Notice>
      ))}
      <details className="text-xs">
        <summary className="cursor-pointer">
          Full configuration and resource estimates
        </summary>
        <pre className="mt-2 whitespace-pre-wrap break-all">
          {JSON.stringify(
            { payload: record.payload, admission: record.admission },
            null,
            2,
          )}
        </pre>
      </details>
      {record.result && <JobLink project={project} result={record.result} />}
      {pending && (
        <p className="text-xs text-muted-foreground">
          Approval expires {new Date(record.expires_at).toLocaleString()}
        </p>
      )}
      {pending && editing && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const updated = { ...config };
            data.forEach((value, key) => {
              updated[key] = Number(value);
            });
            void decide("modify", updated);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["budget_seconds", "Time in seconds", 20, 120],
              ["trial_budget", "Trials", 1, 5],
              ["cv_folds", "Folds", 2, 3],
            ]
              .filter(
                ([key]) =>
                  key === "budget_seconds" || config.strategy === "optimised",
              )
              .map(([key, label, min, max]) => (
                <Field key={key} id={prefix + key} label={String(label)}>
                  <Input
                    id={prefix + key}
                    name={String(key)}
                    defaultValue={String(config[String(key)])}
                    type="number"
                    min={Number(min)}
                    max={Number(max)}
                    required
                  />
                </Field>
              ))}
          </div>
          <Button disabled={busy || disabled}>Review updated proposal</Button>{" "}
          <Button
            variant="outline"
            type="button"
            onClick={() => setEditing(false)}
          >
            Back
          </Button>
        </form>
      )}
      {pending && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || disabled}
            onClick={() => void decide("approve")}
          >
            <Check />
            Approve
          </Button>
          <Button
            disabled={busy || disabled}
            variant="outline"
            onClick={() => void decide("reject")}
          >
            Reject
          </Button>
          {record.action === "train" && (
            <Button
              disabled={busy || disabled}
              variant="outline"
              onClick={() => setEditing(true)}
            >
              Modify
            </Button>
          )}
        </div>
      )}
      <ErrorList errors={error ? [error] : []} />
    </section>
  );
}

export function LiveAssistant({ project }: { project: LiveProject }) {
  const { api } = useAuth();
  const root = `${pathProject(project.id)}/assistant` as const;
  const status = useResource(`${root}/status`, statusGuard);
  const conversations = useResource(
    `${root}/conversations`,
    list(conversation),
  );
  const [selected, setSelected] = useState("");
  const current = selected || conversations.data?.[0]?.id;
  const base = `${root}/conversations/${current}` as const;
  const [offset, setOffset] = useState(0);
  const history = useResource(
    current ? `${base}/messages?offset=${offset}` : null,
    list(turn),
  );
  const [dataset, setDataset] = useState("");
  const [experiment, setExperiment] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newChat, setNewChat] = useState(false);
  const [title, setTitle] = useState("");
  const provider = status.data?.provider;
  useEffect(() => {
    if (!history.data?.some((t) => t.telemetry.status === "running")) return;
    const timer = setTimeout(history.refresh, 3000);
    return () => clearTimeout(timer);
  }, [history.data, history.refresh]);
  const disabled = provider === "disabled";
  const refresh = () => {
    history.refresh();
    status.refresh();
    conversations.refresh();
  };
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await api(
        `${root}/conversations`,
        conversation,
        json({ title: title.trim() || "Data science conversation" }),
      );
      setSelected(created.id);
      setOffset(0);
      setNewChat(false);
      setTitle("");
      setQuestion("");
      setDataset("");
      setExperiment("");
      conversations.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || busy || !current) return;
    setBusy(true);
    setError("");
    try {
      await api(
        `${base}/messages`,
        turn,
        json({
          text: question,
          client_id: crypto.randomUUID(),
          dataset_id: dataset || null,
          experiment_id: experiment || null,
        }),
      );
      setQuestion("");
      setOffset(0);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      refresh();
    }
  }
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="AI Data Scientist"
        description={`Analyse ${project.name}, review training proposals and interpret model results.`}
        actions={
          <Button asChild variant="outline">
            <Link href={`/projects/${project.id}/experiments`}>
              Manual experiments
            </Link>
          </Button>
        }
      />
      {provider && (
        <Notice
          tone={disabled || provider === "missing_key" ? "warning" : "info"}
        >
          {disabled
            ? "Assistant actions are disabled. Manual experiments remain available."
            : provider === "missing_key"
              ? "Gemini is unavailable. Using local analysis and approval workflows."
              : provider === "gemini"
                ? `Gemini · ${status.data?.model} · Only selected question keywords are sent for routing.`
                : "Local deterministic analysis · No external provider calls."}
        </Notice>
      )}
      <ErrorList
        errors={[
          error,
          ...[status.error, conversations.error, history.error]
            .filter(Boolean)
            .map(errorMessage),
        ].filter(Boolean)}
      />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,270px)_minmax(0,1fr)]">
        <Panel
          title="Conversations"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setNewChat(true)}
              disabled={busy}
            >
              <Plus />
              New
            </Button>
          }
        >
          {(newChat || conversations.data?.length === 0) && (
            <form onSubmit={create} className="space-y-2">
              <Field label="Conversation title" id="chat-title">
                <Input
                  id="chat-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  placeholder="Data science conversation"
                />
              </Field>
              <Button disabled={busy}>Create conversation</Button>
            </form>
          )}
          <div className="space-y-1">
            {conversations.data?.map((c) => (
              <button
                key={c.id}
                disabled={busy}
                aria-current={current === c.id}
                onClick={() => {
                  setSelected(c.id);
                  setOffset(0);
                  setError("");
                  setQuestion("");
                  setDataset("");
                  setExperiment("");
                }}
                className="block w-full break-words rounded-md p-2 text-left text-sm hover:bg-muted aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium"
              >
                {c.title}
              </button>
            ))}
          </div>
          <Field id="assistant-dataset" label="Dataset">
            <NativeSelect
              id="assistant-dataset"
              value={dataset}
              onChange={(e) => setDataset(e.target.value)}
            >
              <option value="">Use conversation context</option>
              {status.data?.datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="assistant-experiment" label="Experiment">
            <NativeSelect
              id="assistant-experiment"
              value={experiment}
              onChange={(e) => setExperiment(e.target.value)}
            >
              <option value="">Use conversation context</option>
              {status.data?.experiments.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.id.slice(0, 6)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </Panel>
        <Panel
          title="Project analysis"
          action={
            <Button size="sm" variant="outline" onClick={refresh}>
              Refresh
            </Button>
          }
        >
          {!current && (
            <p className="text-sm text-muted-foreground">
              Create a conversation to start analysing a profiled dataset.
            </p>
          )}
          {current && (
            <>
              <form onSubmit={send} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {prompts.map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQuestion(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </div>
                <Field id="assistant-message" label="Ask the data scientist">
                  <textarea
                    className="min-h-20 w-full rounded-md border border-input bg-background p-3 text-sm"
                    id="assistant-message"
                    maxLength={1600}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Train ridge and a decision tree using RMSE for 60 seconds."
                  />
                </Field>
                <Button disabled={busy || !question.trim() || !provider}>
                  <Send />
                  {busy ? "Analysing…" : "Send"}
                </Button>
              </form>
              <div aria-live="polite" className="space-y-5">
                {history.data
                  ?.slice()
                  .reverse()
                  .map((t) => (
                    <article
                      key={t.id}
                      className="space-y-3 break-words border-t pt-4 text-sm"
                    >
                      <p className="ml-auto w-fit max-w-full rounded-lg bg-muted px-3 py-2">
                        {t.question}
                      </p>
                      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <span>{new Date(t.created_at).toLocaleString()}</span>
                        <span>
                          {t.telemetry.provider} · {t.telemetry.status}
                        </span>
                      </div>
                      {t.telemetry.error && (
                        <Notice tone="warning">
                          Provider unavailable ({t.telemetry.error}). Local
                          analysis used.
                        </Notice>
                      )}
                      <p className="whitespace-pre-line leading-relaxed">
                        {t.answer ||
                          "Run in progress. Refresh for the latest status."}
                      </p>
                      {t.evidence.map((e) => (
                        <EvidenceCard key={e.href + e.label} source={e} />
                      ))}
                      {t.telemetry.tools?.length > 0 && (
                        <details className="text-xs text-muted-foreground">
                          <summary className="cursor-pointer">
                            Activity · {t.telemetry.duration_ms} ms
                          </summary>
                          {t.telemetry.tools
                            .map((e) => e.tool.replaceAll("_", " "))
                            .join(" · ")}
                        </details>
                      )}
                      {t.approvals.map((record) => (
                        <Proposal
                          key={record.id}
                          record={record}
                          project={project.id}
                          base={base}
                          refresh={refresh}
                          disabled={disabled}
                        />
                      ))}
                    </article>
                  ))}
              </div>
              {offset > 0 && (
                <Button
                  variant="outline"
                  onClick={() => setOffset(offset - 20)}
                >
                  Newer messages
                </Button>
              )}
              {history.data?.length === 20 && (
                <Button
                  variant="outline"
                  onClick={() => setOffset(offset + 20)}
                >
                  Older messages
                </Button>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
