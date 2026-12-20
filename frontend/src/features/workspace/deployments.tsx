"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, KeyRound, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusIndicator } from "@/components/shared/status-indicator";
import type {
  CellValue,
  DemoWorkspaceData,
  Deployment,
  ModelVersion,
  PredictionRequest,
} from "./contracts";
import { demoPath } from "./catalog";
import { validatePrediction } from "./validation";
import {
  DataTable,
  DemoHeader,
  DemoLink,
  ErrorList,
  Field,
  NativeSelect,
  Notice,
  Panel,
  Stats,
} from "./ui";

export function DeploymentDirectory({ data }: { data: DemoWorkspaceData }) {
  const { project, deployments, models } = data;
  const [version, setVersion] = useState(models[0].id);
  const [name, setName] = useState("Prediction endpoint preview");
  const [reviewed, setReviewed] = useState(false);
  return (
    <div className="space-y-6">
      <DemoHeader
        project={project}
        title="Deployments"
        description="Inspect sample versioned endpoints and preview a deployment proposal."
      />
      <Panel title="Sample endpoints">
        <DataTable
          rows={deployments}
          rowKey={(d) => d.id}
          caption="Sample deployments"
          columns={[
            {
              label: "Endpoint",
              cell: (d) => (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={demoPath(project.id, `deployments/${d.id}`)}
                >
                  {d.name}
                </Link>
              ),
            },
            { label: "Model version", cell: (d) => d.version },
            {
              label: "State",
              cell: (d) => (
                <StatusIndicator
                  tone="info"
                  label={`Sample ${d.state}`}
                  compact
                />
              ),
            },
            { label: "Authentication", cell: (d) => d.auth },
            {
              label: "Playground",
              cell: (d) => (
                <DemoLink
                  projectId={project.id}
                  section={`deployments/${d.id}`}
                >
                  Open
                </DemoLink>
              ),
            },
          ]}
        />
      </Panel>
      <Panel
        title="Deployment proposal"
        description="Select an immutable model version to review a future deployment request."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="deployment-name" label="Deployment name">
            <Input
              id="deployment-name"
              value={name}
              maxLength={100}
              onChange={(event) => {
                setName(event.target.value);
                setReviewed(false);
              }}
            />
          </Field>
          <Field id="deployment-model" label="Model version">
            <NativeSelect
              id="deployment-model"
              value={version}
              onChange={(event) => {
                setVersion(event.target.value);
                setReviewed(false);
              }}
            >
              {models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name} · {model.version}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Button
          disabled={
            !name.trim() ||
            models.find((model) => model.id === version)?.status === "archived"
          }
          onClick={() => setReviewed(true)}
        >
          Review deployment proposal
        </Button>
        {models.find((model) => model.id === version)?.status ===
          "archived" && (
          <p className="text-xs text-warning">
            An archived version is ineligible for this proposal.
          </p>
        )}
        {reviewed && (
          <Notice>
            <p role="status">
              Sample proposal for {name.trim()} reviewed. No endpoint was
              created or activated.
            </p>
          </Notice>
        )}
      </Panel>
    </div>
  );
}

function requestCode(
  language: "curl" | "python" | "javascript",
  endpoint: string,
  request: PredictionRequest,
) {
  const body = JSON.stringify(request);
  if (language === "curl")
    return `curl -X POST '${endpoint}' \\\n  -H 'Authorization: Bearer YOUR_API_KEY' \\\n  -H 'Content-Type: application/json' \\\n  --data '${body.replaceAll("'", "'\\''")}'`;
  if (language === "python")
    return `import json\nimport requests\n\nresponse = requests.post(\n    ${JSON.stringify(endpoint)},\n    headers={"Authorization": "Bearer YOUR_API_KEY"},\n    json=json.loads(${JSON.stringify(body)}),\n    timeout=10,\n)\nprint(response.json())`;
  return `const response = await fetch(${JSON.stringify(endpoint)}, {\n  method: "POST",\n  headers: { Authorization: "Bearer YOUR_API_KEY", "Content-Type": "application/json" },\n  body: JSON.stringify(${body}),\n});\nconsole.log(await response.json());`;
}

function Playground({
  data,
  deployment,
  model,
}: {
  data: DemoWorkspaceData;
  deployment: Deployment;
  model: ModelVersion;
}) {
  const [request, setRequest] = useState<PredictionRequest>(
    data.predictionInput,
  );
  const [json, setJson] = useState(
    JSON.stringify(data.predictionInput, null, 2),
  );
  const [mode, setMode] = useState<"form" | "json">("form");
  const [language, setLanguage] = useState<"curl" | "python" | "javascript">(
    "curl",
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [valid, setValid] = useState(false);
  const [copied, setCopied] = useState("");
  const [showResponse, setShowResponse] = useState(true);
  function update(name: string, value: CellValue) {
    const next = { records: [{ ...request.records[0], [name]: value }] };
    setRequest(next);
    setJson(JSON.stringify(next, null, 2));
    setValid(false);
    setErrors([]);
  }
  function parse(): PredictionRequest | undefined {
    let input: unknown = request;
    if (mode === "json") {
      try {
        input = JSON.parse(json);
      } catch {
        setErrors(["Enter valid JSON."]);
        setValid(false);
        return;
      }
    }
    const next = validatePrediction(input, model.schema);
    setErrors(next);
    setValid(next.length === 0);
    if (next.length === 0) {
      setRequest(input as PredictionRequest);
      setJson(JSON.stringify(input, null, 2));
      return input as PredictionRequest;
    }
  }
  function useSample() {
    setRequest(data.predictionInput);
    setJson(JSON.stringify(data.predictionInput, null, 2));
    setErrors([]);
    setValid(false);
    setShowResponse(true);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        requestCode(language, deployment.endpoint, request),
      );
      setCopied("Example copied.");
    } catch {
      setCopied("Clipboard unavailable. Select and copy the example manually.");
    }
  }
  const code = requestCode(language, deployment.endpoint, request);
  return (
    <div className="space-y-5">
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel
          title="Prediction request"
          description="Validate input against the sample model schema. No HTTP prediction request is sent."
          action={
            <Button size="sm" variant="outline" onClick={useSample}>
              Use sample input
            </Button>
          }
        >
          <div className="flex gap-2" role="group" aria-label="Request editor">
            <Button
              size="sm"
              variant={mode === "form" ? "default" : "outline"}
              onClick={() => {
                if (mode === "json" && !parse()) return;
                setMode("form");
              }}
            >
              Schema form
            </Button>
            <Button
              size="sm"
              variant={mode === "json" ? "default" : "outline"}
              onClick={() => setMode("json")}
            >
              JSON editor
            </Button>
          </div>
          {mode === "form" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {model.schema.map((field) => (
                <Field
                  key={field.name}
                  id={`input-${field.name}`}
                  label={field.name}
                  hint={
                    field.type === "numerical"
                      ? `Range ${field.min}–${field.max}`
                      : "Allowed category"
                  }
                >
                  {field.type === "numerical" ? (
                    <Input
                      id={`input-${field.name}`}
                      type="number"
                      value={request.records[0][field.name] ?? ""}
                      min={field.min}
                      max={field.max}
                      onChange={(event) =>
                        update(
                          field.name,
                          event.target.value === ""
                            ? null
                            : Number(event.target.value),
                        )
                      }
                    />
                  ) : (
                    <NativeSelect
                      id={`input-${field.name}`}
                      value={String(request.records[0][field.name] ?? "")}
                      onChange={(event) =>
                        update(field.name, event.target.value)
                      }
                    >
                      <option value="">Select</option>
                      {field.categories?.map((category) => (
                        <option key={category}>{category}</option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              ))}
            </div>
          ) : (
            <Field id="prediction-json" label="JSON request">
              <textarea
                id="prediction-json"
                spellCheck={false}
                className="min-h-64 w-full rounded-md border border-input bg-background p-3 font-mono text-xs"
                value={json}
                onChange={(event) => {
                  setJson(event.target.value);
                  setValid(false);
                }}
              />
            </Field>
          )}
          <ErrorList errors={errors} />
          <Button onClick={parse}>Validate request</Button>
          {valid && (
            <Notice>
              <p role="status">
                Request schema is valid. No prediction has been computed.
              </p>
            </Notice>
          )}
        </Panel>
        <Panel
          title="Prediction response"
          description="Stored illustrative response for the reference sample input."
        >
          <StatusIndicator tone="info" label="Sample response" />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowResponse(!showResponse)}
          >
            {showResponse
              ? "Hide reference response"
              : "Show reference response"}
          </Button>
          {showResponse && (
            <>
              <Stats
                items={[
                  {
                    label: "Prediction",
                    value: String(data.prediction.prediction),
                    detail:
                      data.project.task === "regression"
                        ? "Thousands of currency units"
                        : "Sample output",
                  },
                  ...(data.prediction.probability == null
                    ? []
                    : [
                        {
                          label: "Probability",
                          value: `${(data.prediction.probability * 100).toFixed(0)}%`,
                        },
                      ]),
                  {
                    label: "Duration",
                    value: `${data.prediction.durationMs} ms`,
                  },
                  { label: "Version", value: data.prediction.modelVersion },
                ]}
              />
              <pre className="overflow-x-auto rounded border border-border bg-muted/40 p-3 font-mono text-xs">
                {JSON.stringify(data.prediction, null, 2)}
              </pre>
              <Notice>
                Changing request inputs does not change this stored sample
                response. Live inference belongs to Phase 7.
              </Notice>
            </>
          )}
        </Panel>
      </div>
      <Panel
        title="Example API integration"
        description="Examples target a reserved demonstration domain and use a placeholder key."
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Example language"
          >
            {(["curl", "python", "javascript"] as const).map((item) => (
              <Button
                key={item}
                variant={language === item ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setLanguage(item);
                  setCopied("");
                }}
              >
                {item === "curl"
                  ? "cURL"
                  : item === "python"
                    ? "Python"
                    : "JavaScript"}
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={copy}>
            <Copy className="size-4" aria-hidden="true" /> Copy example
          </Button>
        </div>
        <pre className="max-w-full overflow-x-auto rounded-md border border-border bg-muted/50 p-4 font-mono text-xs leading-relaxed">
          {code}
        </pre>
        {copied && (
          <p role="status" className="text-xs text-muted-foreground">
            {copied}
          </p>
        )}
      </Panel>
    </div>
  );
}

export function DeploymentDetail({
  data,
  deployment,
}: {
  data: DemoWorkspaceData;
  deployment: Deployment;
}) {
  const model = data.models.find((item) => item.id === deployment.modelId)!;
  return (
    <div className="space-y-6">
      <DemoHeader
        project={data.project}
        title={deployment.name}
        description={`Sample deployment · ${deployment.version} · ${model.name}`}
        actions={
          <DemoLink projectId={data.project.id} section="monitoring">
            Monitoring
          </DemoLink>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Endpoint configuration">
          <StatusIndicator tone="info" label={`Sample ${deployment.state}`} />
          <dl className="space-y-2 text-sm">
            <dt className="text-muted-foreground">
              Endpoint URL (illustrative)
            </dt>
            <dd className="break-all rounded border border-border bg-muted p-2 font-mono text-xs">
              {deployment.endpoint}
            </dd>
            <dt className="text-muted-foreground">Model version / created</dt>
            <dd>
              {model.version} · {deployment.createdAt.slice(0, 10)}
            </dd>
            <dt className="text-muted-foreground">Authentication</dt>
            <dd>Deployment-scoped API key</dd>
          </dl>
        </Panel>
        <Panel
          title="API key management"
          action={
            <KeyRound
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          }
        >
          <Notice>
            <div className="flex items-start gap-2">
              <Lock className="size-4" aria-hidden="true" />
              <p>
                No real API keys exist. Key issuance, expiry and revocation
                require authenticated Phase 7 endpoints.
              </p>
            </div>
          </Notice>
          <Button disabled variant="outline">
            Create API key
          </Button>
        </Panel>
      </div>
      <Playground data={data} deployment={deployment} model={model} />
    </div>
  );
}
