import { DEMO_PROJECTS } from "./catalog";
import type {
  CandidateResult,
  Dataset,
  DatasetColumn,
  DatasetProfile,
  DemoWorkspaceData,
  InputField,
  ModelExplanation,
  ModelVersion,
  MonitoringReport,
  Project,
  Task,
  TrainingJob,
} from "./contracts";
import { createExperimentConfig } from "./validation";

// Synthetic, deterministic review fixtures. All counts and metrics are illustrative.
// They are isolated from live resources and have no associated trained artifacts.
const date = "2026-12-18T10:30:00Z";
const classificationColumns: DatasetColumn[] = [
  {
    name: "customer_id",
    type: "categorical",
    missing: 0,
    cardinality: 10000,
    cardinalityKind: "exact",
    identifier: true,
  },
  {
    name: "tenure_months",
    type: "numerical",
    missing: 0,
    cardinality: 73,
    cardinalityKind: "exact",
    summary: {
      min: 0,
      max: 72,
      mean: 32.1,
      median: 29,
      std: 24.4,
      kind: "sampled",
    },
    distribution: [
      { label: "0–12", value: 2800 },
      { label: "13–24", value: 1900 },
      { label: "25–48", value: 2700 },
      { label: "49–72", value: 2600 },
    ],
  },
  {
    name: "monthly_spend",
    type: "numerical",
    missing: 120,
    cardinality: 5870,
    cardinalityKind: "approximate",
    summary: {
      min: 20,
      max: 150,
      mean: 67.2,
      median: 64,
      std: 29.1,
      kind: "sampled",
    },
    distribution: [
      { label: "$20–49", value: 3100 },
      { label: "$50–79", value: 3800 },
      { label: "$80–109", value: 2100 },
      { label: "$110–150", value: 880 },
    ],
  },
  {
    name: "support_calls",
    type: "numerical",
    missing: 0,
    cardinality: 10,
    cardinalityKind: "exact",
    summary: {
      min: 0,
      max: 9,
      mean: 1.8,
      median: 1,
      std: 1.5,
      kind: "sampled",
    },
    distribution: [
      { label: "0", value: 2500 },
      { label: "1–2", value: 5100 },
      { label: "3–5", value: 1900 },
      { label: "6+", value: 500 },
    ],
  },
  {
    name: "plan",
    type: "categorical",
    missing: 40,
    cardinality: 3,
    cardinalityKind: "exact",
    categories: ["Basic", "Plus", "Premium"],
    distribution: [
      { label: "Basic", value: 4200 },
      { label: "Plus", value: 3800 },
      { label: "Premium", value: 1960 },
    ],
  },
  {
    name: "region",
    type: "categorical",
    missing: 32,
    cardinality: 4,
    cardinalityKind: "exact",
    categories: ["North", "South", "East", "West"],
    distribution: [
      { label: "North", value: 2700 },
      { label: "South", value: 2500 },
      { label: "East", value: 2400 },
      { label: "West", value: 2368 },
    ],
  },
  {
    name: "contract",
    type: "categorical",
    missing: 0,
    cardinality: 2,
    cardinalityKind: "exact",
    categories: ["Monthly", "Annual"],
    distribution: [
      { label: "Monthly", value: 6200 },
      { label: "Annual", value: 3800 },
    ],
  },
  {
    name: "churned",
    type: "categorical",
    missing: 0,
    cardinality: 2,
    cardinalityKind: "exact",
    categories: ["Retained", "Churned"],
  },
];
const regressionColumns: DatasetColumn[] = [
  {
    name: "property_id",
    type: "categorical",
    missing: 0,
    cardinality: 8000,
    cardinalityKind: "exact",
    identifier: true,
  },
  {
    name: "area_sqft",
    type: "numerical",
    missing: 24,
    cardinality: 2400,
    cardinalityKind: "approximate",
    summary: {
      min: 450,
      max: 4200,
      mean: 1780,
      median: 1650,
      std: 650,
      kind: "sampled",
    },
    distribution: [
      { label: "450–999", value: 1300 },
      { label: "1k–2k", value: 4300 },
      { label: "2k–3k", value: 1900 },
      { label: "3k+", value: 476 },
    ],
  },
  {
    name: "bedrooms",
    type: "numerical",
    missing: 0,
    cardinality: 6,
    cardinalityKind: "exact",
    summary: { min: 1, max: 6, mean: 3, median: 3, std: 1.1, kind: "sampled" },
    distribution: [
      { label: "1–2", value: 2000 },
      { label: "3", value: 4000 },
      { label: "4–6", value: 2000 },
    ],
  },
  {
    name: "age_years",
    type: "numerical",
    missing: 16,
    cardinality: 81,
    cardinalityKind: "exact",
    summary: {
      min: 0,
      max: 80,
      mean: 18.5,
      median: 12,
      std: 16.2,
      kind: "sampled",
    },
    distribution: [
      { label: "0–10", value: 3200 },
      { label: "11–30", value: 3400 },
      { label: "31–80", value: 1384 },
    ],
  },
  {
    name: "neighborhood",
    type: "categorical",
    missing: 0,
    cardinality: 3,
    cardinalityKind: "exact",
    categories: ["Central", "Suburban", "Rural"],
    distribution: [
      { label: "Central", value: 2300 },
      { label: "Suburban", value: 3900 },
      { label: "Rural", value: 1800 },
    ],
  },
  {
    name: "condition",
    type: "categorical",
    missing: 8,
    cardinality: 3,
    cardinalityKind: "exact",
    categories: ["Good", "Fair", "Excellent"],
    distribution: [
      { label: "Good", value: 4800 },
      { label: "Fair", value: 1800 },
      { label: "Excellent", value: 1392 },
    ],
  },
  {
    name: "price_k",
    type: "numerical",
    missing: 0,
    cardinality: 2300,
    cardinalityKind: "approximate",
    summary: {
      min: 95,
      max: 980,
      mean: 340,
      median: 310,
      std: 130,
      kind: "sampled",
    },
  },
];

function makeDataset(project: Project): Dataset {
  const classification = project.task === "classification";
  const columns = classification ? classificationColumns : regressionColumns;
  const profile: DatasetProfile = {
    rows: classification ? 10000 : 8000,
    columns,
    missingCells: columns.reduce((sum, column) => sum + column.missing, 0),
    duplicates: { count: classification ? 34 : 18, kind: "approximate" },
    targetDistribution: classification
      ? [
          { label: "Retained", value: 7200 },
          { label: "Churned", value: 2800 },
        ]
      : [
          { label: "$95–199k", value: 1200 },
          { label: "$200–349k", value: 3500 },
          { label: "$350–499k", value: 2500 },
          { label: "$500–980k", value: 800 },
        ],
    distributionKind: "exact",
    correlations: classification
      ? {
          features: ["tenure_months", "monthly_spend", "support_calls"],
          values: [
            [1, -0.34, -0.48],
            [-0.34, 1, 0.26],
            [-0.48, 0.26, 1],
          ],
          kind: "sampled",
        }
      : {
          features: ["area_sqft", "bedrooms", "age_years", "price_k"],
          values: [
            [1, 0.72, -0.22, 0.83],
            [0.72, 1, -0.11, 0.61],
            [-0.22, -0.11, 1, -0.35],
            [0.83, 0.61, -0.35, 1],
          ],
          kind: "sampled",
        },
    warnings: [
      {
        title: "Identifier column",
        detail: `Exclude ${columns[0].name} from features. High cardinality may allow memorisation or leakage.`,
        severity: "warning",
      },
      {
        title: "Missing values",
        detail:
          "Use training-fold imputation. Review missingness before choosing preprocessing.",
        severity: "warning",
      },
      {
        title: "Potential leakage review",
        detail:
          "Review features for information unavailable at prediction time. Correlation alone cannot establish leakage.",
        severity: "info",
      },
    ],
    resources: {
      memoryMb: classification ? 96 : 80,
      encodedWidth: classification ? 13 : 10,
      kind: "approximate",
    },
    preview: classification
      ? [
          {
            customer_id: "C-001",
            tenure_months: 4,
            monthly_spend: 89,
            support_calls: 3,
            plan: "Plus",
            region: "North",
            contract: "Monthly",
            churned: "Churned",
          },
          {
            customer_id: "C-002",
            tenure_months: 45,
            monthly_spend: 62,
            support_calls: 0,
            plan: "Basic",
            region: "East",
            contract: "Annual",
            churned: "Retained",
          },
          {
            customer_id: "C-003",
            tenure_months: 21,
            monthly_spend: null,
            support_calls: 1,
            plan: "Plus",
            region: "South",
            contract: "Monthly",
            churned: "Retained",
          },
          {
            customer_id: "C-004",
            tenure_months: 9,
            monthly_spend: 110,
            support_calls: 5,
            plan: "Premium",
            region: "West",
            contract: "Monthly",
            churned: "Churned",
          },
          {
            customer_id: "C-005",
            tenure_months: 63,
            monthly_spend: 51,
            support_calls: 0,
            plan: "Basic",
            region: "North",
            contract: "Annual",
            churned: "Retained",
          },
        ]
      : [
          {
            property_id: "H-001",
            area_sqft: 1800,
            bedrooms: 3,
            age_years: 8,
            neighborhood: "Suburban",
            condition: "Good",
            price_k: 340,
          },
          {
            property_id: "H-002",
            area_sqft: 2400,
            bedrooms: 4,
            age_years: 3,
            neighborhood: "Central",
            condition: "Excellent",
            price_k: 510,
          },
          {
            property_id: "H-003",
            area_sqft: 950,
            bedrooms: 2,
            age_years: 36,
            neighborhood: "Rural",
            condition: "Fair",
            price_k: 145,
          },
          {
            property_id: "H-004",
            area_sqft: null,
            bedrooms: 3,
            age_years: 15,
            neighborhood: "Suburban",
            condition: "Good",
            price_k: 290,
          },
          {
            property_id: "H-005",
            area_sqft: 1500,
            bedrooms: 2,
            age_years: 20,
            neighborhood: "Central",
            condition: "Good",
            price_k: 315,
          },
        ],
  };
  return {
    id: "dataset-v1",
    projectId: project.id,
    version: "v1",
    name: classification ? "subscription_churn.csv" : "housing_sales.csv",
    sizeBytes: classification ? 864000 : 624000,
    createdAt: date,
    target: classification ? "churned" : "price_k",
    state: "profiled",
    profile,
  };
}

function makeCandidates(task: Task): CandidateResult[] {
  const classification = task === "classification";
  return [
    {
      id: "baseline",
      algorithm: classification ? "Logistic Regression" : "Ridge Regression",
      status: "completed",
      validation: classification
        ? {
            accuracy: 0.817,
            precision: 0.707,
            recall: 0.746,
            f1: 0.726,
            rocAuc: 0.845,
            prAuc: 0.691,
          }
        : { mae: 28.5, rmse: 39.2, r2: 0.824, mape: 9.4 },
      durationSeconds: 7.4,
      latencyMs: 2.1,
      artifactMb: 0.24,
      parameters: { regularization: 1 },
    },
    {
      id: "selected",
      algorithm: classification ? "Random Forest" : "Random Forest Regressor",
      status: "completed",
      validation: classification
        ? {
            accuracy: 0.892,
            precision: 0.81,
            recall: 0.828,
            f1: 0.819,
            rocAuc: 0.929,
            prAuc: 0.832,
          }
        : { mae: 22.4, rmse: 33.7, r2: 0.869, mape: 7.2 },
      durationSeconds: 43.5,
      latencyMs: 7.9,
      artifactMb: 4.8,
      parameters: { n_estimators: 100, max_depth: 8, random_state: 42 },
    },
    {
      id: "boosted",
      algorithm: "Gradient Boosting",
      status: "completed",
      validation: classification
        ? {
            accuracy: 0.878,
            precision: 0.786,
            recall: 0.804,
            f1: 0.795,
            rocAuc: 0.91,
            prAuc: 0.806,
          }
        : { mae: 24.1, rmse: 35.1, r2: 0.858, mape: 7.7 },
      durationSeconds: 31.2,
      latencyMs: 4.5,
      artifactMb: 1.6,
      parameters: { n_estimators: 80, learning_rate: 0.08 },
    },
    {
      id: "skipped",
      algorithm: classification ? "SGD Classifier" : "SGD Regressor",
      status: "failed",
      validation: {},
      durationSeconds: 4.1,
      latencyMs: null,
      artifactMb: null,
      parameters: {},
      failure:
        "Sample failure: candidate exceeded its allocated optimisation budget.",
    },
  ];
}

function makeExplanation(
  task: Task,
  schema: readonly InputField[],
): ModelExplanation {
  const classification = task === "classification";
  const importance = schema.map((field, index) => ({
    label: field.name,
    value: Number((0.32 / (index + 1)).toFixed(3)),
  }));
  const inputs = Object.fromEntries(
    schema.map((field) => [
      field.name,
      field.type === "numerical"
        ? classification
          ? ({ tenure_months: 4, monthly_spend: 89, support_calls: 3 }[
              field.name
            ] ?? 1)
          : ({ area_sqft: 1800, bedrooms: 3, age_years: 8 }[field.name] ?? 1)
        : field.categories![0],
    ]),
  );
  const contributionValues = classification
    ? [0.21, 0.12, 0.08, -0.04, -0.02, 0.06]
    : [33, 15, 5, -8, 0];
  const contributions = schema.map((feature, index) => ({
    feature: feature.name,
    value: contributionValues[index] ?? 0,
  }));
  const baseline = classification ? 0.28 : 320;
  const alternateInputs = {
    ...inputs,
    [schema[0].name]: classification ? 55 : 1050,
  };
  const alternate = contributions.map((item, index) => ({
    ...item,
    value: index === 0 ? -item.value : item.value / 2,
  }));
  return {
    modelId: "model-v2",
    referenceRows: 256,
    importance,
    shap: importance.map((feature) => ({
      feature: feature.label,
      values: [
        -feature.value,
        -feature.value / 2,
        0,
        feature.value / 2,
        feature.value,
      ],
    })),
    observations: [
      {
        id: "Observation 01",
        inputs,
        baseline,
        output:
          baseline + contributions.reduce((sum, item) => sum + item.value, 0),
        contributions,
      },
      {
        id: "Observation 02",
        inputs: alternateInputs,
        baseline,
        output: baseline + alternate.reduce((sum, item) => sum + item.value, 0),
        contributions: alternate,
      },
    ],
    evaluation: classification
      ? {
          task,
          labels: ["Retained", "Churned"],
          confusion: [
            [972, 108],
            [84, 336],
          ],
          roc: [
            { x: 0, y: 0 },
            { x: 0.05, y: 0.59 },
            { x: 0.1, y: 0.8 },
            { x: 0.25, y: 0.93 },
            { x: 0.5, y: 0.98 },
            { x: 1, y: 1 },
          ],
          precisionRecall: [
            { x: 0, y: 1 },
            { x: 0.4, y: 0.93 },
            { x: 0.7, y: 0.84 },
            { x: 0.8, y: 0.757 },
            { x: 0.95, y: 0.6 },
            { x: 1, y: 0.28 },
          ],
        }
      : {
          task,
          actualPredicted: [
            { x: 145, y: 158 },
            { x: 210, y: 195 },
            { x: 280, y: 310 },
            { x: 340, y: 328 },
            { x: 410, y: 450 },
            { x: 510, y: 488 },
            { x: 600, y: 570 },
          ],
          residuals: [
            { x: 158, y: -13 },
            { x: 195, y: 15 },
            { x: 310, y: -30 },
            { x: 328, y: 12 },
            { x: 450, y: -40 },
            { x: 488, y: 22 },
            { x: 570, y: 30 },
          ],
          histogram: [
            { label: "−40 to −21", value: 2 },
            { label: "−20 to −1", value: 1 },
            { label: "0 to 19", value: 2 },
            { label: "20 to 39", value: 2 },
          ],
        },
    note: "Illustrative bounded background and sampled feature contributions. These associations describe model behaviour, not causation.",
  };
}

function makeMonitoring(task: Task): MonitoringReport {
  return {
    series: [
      {
        label: "Dec 12",
        requests: 350,
        errors: 3,
        averageMs: 42,
        p95Ms: 78,
        p99Ms: 116,
      },
      {
        label: "Dec 13",
        requests: 420,
        errors: 4,
        averageMs: 38,
        p95Ms: 72,
        p99Ms: 109,
      },
      {
        label: "Dec 14",
        requests: 398,
        errors: 2,
        averageMs: 40,
        p95Ms: 75,
        p99Ms: 110,
      },
      {
        label: "Dec 15",
        requests: 560,
        errors: 8,
        averageMs: 46,
        p95Ms: 92,
        p99Ms: 125,
      },
      {
        label: "Dec 16",
        requests: 490,
        errors: 3,
        averageMs: 42,
        p95Ms: 82,
        p99Ms: 116,
      },
      {
        label: "Dec 17",
        requests: 610,
        errors: 5,
        averageMs: 43,
        p95Ms: 84,
        p99Ms: 119,
      },
      {
        label: "Dec 18",
        requests: 650,
        errors: 7,
        averageMs: 45,
        p95Ms: 89,
        p99Ms: 132,
      },
    ],
    predictionDistribution:
      task === "classification"
        ? [
            { label: "Retained", value: 2375 },
            { label: "Churned", value: 1071 },
          ]
        : [
            { label: "<$250k", value: 700 },
            { label: "$250–400k", value: 1800 },
            { label: ">$400k", value: 946 },
          ],
    drift: [
      {
        feature: task === "classification" ? "monthly_spend" : "area_sqft",
        kind: "data",
        score: 0.24,
        threshold: 0.2,
        outcome: "shifted",
      },
      {
        feature: task === "classification" ? "tenure_months" : "age_years",
        kind: "data",
        score: 0.06,
        threshold: 0.2,
        outcome: "stable",
      },
      {
        feature: "Prediction distribution",
        kind: "prediction",
        score: 0.11,
        threshold: 0.2,
        outcome: "stable",
      },
    ],
    events: [
      {
        time: "2026-12-18T10:00:00Z",
        type: "warning",
        message: "Illustrative feature drift exceeded the review threshold.",
      },
      {
        time: "2026-12-17T12:00:00Z",
        type: "info",
        message: "Sample observation window completed.",
      },
      {
        time: "2026-12-15T09:00:00Z",
        type: "error",
        message: "Sample validation errors increased within the window.",
      },
    ],
  };
}

function makeWorkspace(project: Project): DemoWorkspaceData {
  const classification = project.task === "classification";
  const dataset = makeDataset(project);
  const candidates = makeCandidates(project.task);
  const config = {
    ...createExperimentConfig(dataset, project.task),
    name: classification ? "Retention baseline" : "Valuation baseline",
    candidates: candidates.map((item) => item.algorithm),
    profile: "standard" as const,
    maxCandidates: 5,
    seconds: 300,
    trials: 8,
  };
  const schema: InputField[] = dataset.profile.columns
    .filter((column) => config.features.includes(column.name))
    .map((column) => ({
      name: column.name,
      type: column.type,
      required: true,
      ...(column.summary
        ? { min: column.summary.min, max: column.summary.max }
        : { categories: column.categories }),
    }));
  const models: ModelVersion[] = [
    {
      id: "model-v2",
      name: classification
        ? "Churn risk classifier"
        : "Property value predictor",
      version: "v2",
      algorithm: candidates[1].algorithm,
      experimentId: "baseline-run",
      datasetId: dataset.id,
      createdAt: date,
      artifactMb: 4.8,
      status: "registered",
      primaryMetric: config.metric,
      primaryValue: candidates[1].validation[config.metric]!,
      schema,
      parameters: candidates[1].parameters,
    },
    {
      id: "model-v1",
      name: classification
        ? "Churn risk classifier"
        : "Property value predictor",
      version: "v1",
      algorithm: candidates[0].algorithm,
      experimentId: "baseline-run",
      datasetId: dataset.id,
      createdAt: "2026-12-12T12:00:00Z",
      artifactMb: 0.24,
      status: "archived",
      primaryMetric: config.metric,
      primaryValue: candidates[0].validation[config.metric]!,
      schema,
      parameters: candidates[0].parameters,
    },
  ];
  const finalTest = classification
    ? {
        accuracy: 0.872,
        precision: 0.757,
        recall: 0.8,
        f1: 0.778,
        rocAuc: 0.91,
        prAuc: 0.79,
      }
    : { mae: 23.8, rmse: 35.6, r2: 0.853, mape: 7.8 };
  const job: TrainingJob = {
    id: "job-baseline",
    experimentId: "baseline-run",
    status: "completed",
    stage: 8,
    elapsed: 96,
    budget: 300,
    completedTrials: 8,
    candidatesCompleted: 3,
    candidatesTotal: 4,
    cpuPercent: 68,
    peakMemoryMb: 146,
    logs: [
      {
        time: "10:00:00",
        level: "info",
        message: "Sample dataset version and resource envelope checked.",
      },
      {
        time: "10:00:05",
        level: "info",
        message: "Seed 42; preprocessing fitted inside development folds.",
      },
      {
        time: "10:00:48",
        level: "warning",
        message: "SGD candidate skipped after reaching its allocated budget.",
      },
      {
        time: "10:01:36",
        level: "info",
        message: "Selected candidate evaluated once on the held-out partition.",
      },
    ],
    warning: "One candidate failed; the other results remain available.",
    retryable: false,
  };
  const inputs = makeExplanation(project.task, schema).observations[0].inputs;
  return {
    project,
    datasets: [dataset],
    experiment: {
      id: "baseline-run",
      projectId: project.id,
      createdAt: date,
      config,
      job,
      candidates,
      selectedCandidateId: "selected",
      finalTest,
      trainingRows: Math.round(dataset.profile.rows * 0.7),
      validationRows: Math.round(dataset.profile.rows * 0.15),
      testRows: Math.round(dataset.profile.rows * 0.15),
    },
    models,
    explanation: makeExplanation(project.task, schema),
    conversations: [
      {
        id: "proposal",
        title: "Baseline proposal",
        messages: [
          {
            id: "user-1",
            role: "user",
            markdown: `Help me plan a ${project.task} experiment.`,
            time: "10:02",
          },
          {
            id: "assistant-1",
            role: "assistant",
            markdown: `## Suggested workflow\n\nUse the sample **${dataset.name}**. Confirm the target \`${dataset.target}\` and exclude its identifier.\n\n- Fit preprocessing inside training folds.\n- Compare a cheap baseline and a bounded forest.\n- Review validation results before final test evaluation.`,
            time: "10:03",
            tools: [
              {
                name: "inspect_dataset_profile",
                state: "completed",
                detail: "Sample profile and column metadata",
              },
              {
                name: "draft_experiment",
                state: "completed",
                detail: "Illustrative proposal prepared",
              },
            ],
            approval: {
              id: "approval-1",
              action: "train",
              subject: `${dataset.name} · v1`,
              config: `${project.task} • seed 42 • ${config.metric} • 70/15/15 split`,
              budget: "Lightweight · 120 seconds · 3 candidates · 5 trials",
              impact:
                "Would enqueue an experiment after authenticated approval and admission.",
              status: "pending",
              expiresAt: "Sample expiry: 30 minutes after proposal",
            },
          },
        ],
      },
      {
        id: "comparison",
        title: "Compare models",
        messages: [
          {
            id: "user-2",
            role: "user",
            markdown: "Compare the sample models.",
            time: "11:00",
          },
          {
            id: "assistant-2",
            role: "assistant",
            markdown:
              "## Validation review\n\nThe selected forest has the best primary validation metric. The cheaper baseline has lower inference latency.\n\n- The held-out test result is available for the selected candidate only.",
            time: "11:01",
            tools: [
              {
                name: "compare_models",
                state: "completed",
                detail: "Read stored sample comparison",
              },
              {
                name: "request_explanation",
                state: "failed",
                detail:
                  "Example unavailable tool result; no retry was executed.",
              },
            ],
            approval: {
              id: "approval-2",
              action: "deploy",
              subject: `${models[0].name} · v2`,
              config: "Selected immutable sample version",
              budget: "Shared inference service",
              impact: "Would request promotion of the selected version.",
              status: "expired",
              expiresAt: "Sample proposal expired",
            },
          },
        ],
      },
    ],
    deployments: [
      {
        id: "deployment-v2",
        name: classification ? "Retention endpoint" : "Valuation endpoint",
        modelId: "model-v2",
        version: "v2",
        state: "active",
        endpoint: `https://api.example.test/api/v1/deployments/${project.id}/predict`,
        createdAt: date,
        auth: "api-key",
      },
    ],
    predictionInput: { records: [inputs] },
    prediction: {
      prediction: classification ? "Churned" : 365,
      ...(classification ? { probability: 0.69 } : {}),
      durationMs: 12.4,
      modelVersion: "v2",
    },
    monitoring: makeMonitoring(project.task),
  };
}

const WORKSPACES = DEMO_PROJECTS.map(makeWorkspace);
export function getDemoWorkspace(id: string): DemoWorkspaceData | undefined {
  return WORKSPACES.find((workspace) => workspace.project.id === id);
}
