import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_PROJECTS, demoPath } from "../src/features/workspace/catalog";
import { getDemoWorkspace } from "../src/features/workspace/fixtures";
import {
  canDecideApproval,
  createExperimentConfig,
  lowerIsBetter,
  metricText,
  PROFILES,
  sortCandidates,
  TASK_METRICS,
  validateCsv,
  validateExperiment,
  validatePrediction,
  validateProject,
} from "../src/features/workspace/validation";
import {
  buildBreadcrumbs,
  isDemoPath,
  projectContextForPath,
  resolveWorkspaceNavItem,
  WORKSPACE_NAV_ITEMS,
} from "../src/lib/navigation";

const classification = getDemoWorkspace("customer-churn")!;
const regression = getDemoWorkspace("housing-prices")!;

test("demo project context is available only inside the explicit demo namespace", () => {
  assert.equal(getDemoWorkspace("unknown"), undefined);
  assert.equal(DEMO_PROJECTS.length, 2);
  for (const project of DEMO_PROJECTS) {
    const href = demoPath(project.id, "datasets");
    assert.ok(isDemoPath(href));
    const context = projectContextForPath(href);
    assert.equal(context.mode, "demo");
    const item = WORKSPACE_NAV_ITEMS.find((item) => item.id === "datasets")!;
    assert.equal(resolveWorkspaceNavItem(item, href, context).href, href);
    assert.equal(
      resolveWorkspaceNavItem(
        item,
        `/projects/${project.id}`,
        projectContextForPath(`/projects/${project.id}`),
      ).enabled,
      false,
    );
    assert.equal(
      buildBreadcrumbs(`${href}/dataset-v1`, context).at(-1)?.label,
      "Dataset v1",
    );
  }
  assert.equal(
    projectContextForPath("/demo/projects/unknown/models").status,
    "not-found",
  );
  assert.equal(isDemoPath("/demography"), false);
});

test("project creation draft validation rejects blank and excessive values", () => {
  assert.deepEqual(validateProject("Retention", "A sample project"), []);
  assert.ok(validateProject("  ", "").length);
  assert.ok(validateProject("R".repeat(81), "x".repeat(501)).length === 2);
});

test("CSV file selection validates only metadata and provisional size", () => {
  assert.equal(
    validateCsv({ name: "DATA.CSV", size: 4096, type: "text/csv" }),
    undefined,
  );
  assert.equal(
    validateCsv({ name: "data.csv", size: 500_000_000, type: "" }),
    undefined,
  );
  for (const file of [
    { name: "data.zip", size: 123, type: "application/zip" },
    { name: "empty.csv", size: 0, type: "text/csv" },
    { name: "large.csv", size: 500_000_001, type: "" },
    { name: "image.csv", size: 123, type: "image/png" },
  ])
    assert.ok(validateCsv(file));
});

test("default task configurations exclude identifiers and targets and pass profile validation", () => {
  for (const data of [classification, regression]) {
    const dataset = data.datasets[0];
    const config = createExperimentConfig(dataset, data.project.task);
    assert.deepEqual(validateExperiment(config, dataset), []);
    assert.ok(!config.features.includes(config.target));
    assert.ok(config.identifiers.every((id) => !config.features.includes(id)));
    assert.ok(TASK_METRICS[data.project.task].includes(config.metric));
    assert.ok(config.candidates.length <= PROFILES.lightweight.candidates);
  }
});

test("experiment validator enforces split, seed, model count, metric and resource ceiling", () => {
  const dataset = classification.datasets[0];
  const config = createExperimentConfig(dataset, "classification");
  const invalid = {
    ...config,
    train: 80,
    folds: 1,
    seed: -1,
    seconds: 300,
    trials: 10,
    maxCandidates: 8,
    metric: "rmse" as const,
    features: [...config.features, config.target],
  };
  assert.ok(validateExperiment(invalid, dataset).length >= 6);
  assert.ok(
    validateExperiment(config, { ...dataset, sizeBytes: 10_000_001 }).some(
      (error) => error.includes("dimensions"),
    ),
  );
  assert.ok(
    validateExperiment(
      { ...config, candidates: ["Random Forest", "Random Forest"] },
      dataset,
    ).some((error) => error.includes("algorithms")),
  );
  assert.equal(PROFILES.large.rows, 1_000_000);
  assert.equal(PROFILES.standard.seconds, 300);
});

test("classification and regression comparisons apply metric direction and keep failed candidates last", () => {
  const classRows = sortCandidates(
    classification.experiment.candidates,
    "f1",
    true,
  );
  assert.equal(classRows[0].id, "selected");
  assert.equal(classRows.at(-1)?.status, "failed");
  const regressionRows = sortCandidates(
    regression.experiment.candidates,
    "rmse",
    false,
  );
  assert.equal(regressionRows[0].id, "selected");
  assert.equal(regressionRows.at(-1)?.status, "failed");
  assert.ok(lowerIsBetter("mae"));
  assert.ok(!lowerIsBetter("f1"));
  assert.equal(metricText("prAuc", undefined), "—");
  assert.equal(metricText("mape", 7.2), "7.2%");
  assert.ok(!("f1" in regression.experiment.finalTest));
});

test("sample profile and prediction values remain internally consistent", () => {
  for (const data of [classification, regression]) {
    const profile = data.datasets[0].profile;
    assert.equal(
      profile.targetDistribution.reduce((sum, point) => sum + point.value, 0),
      profile.rows,
    );
    assert.equal(
      profile.columns.reduce((sum, column) => sum + column.missing, 0),
      profile.missingCells,
    );
    assert.equal(
      data.experiment.trainingRows +
        data.experiment.validationRows +
        data.experiment.testRows,
      profile.rows,
    );
    const observation = data.explanation.observations[0];
    assert.ok(
      Math.abs(
        observation.baseline +
          observation.contributions.reduce((sum, item) => sum + item.value, 0) -
          observation.output,
      ) < 1e-9,
    );
    assert.deepEqual(
      validatePrediction(data.predictionInput, data.models[0].schema),
      [],
    );
  }
  const evaluation = classification.explanation.evaluation;
  assert.equal(evaluation.task, "classification");
  if (evaluation.task === "classification")
    assert.equal(
      evaluation.confusion.flat().reduce((sum, value) => sum + value, 0),
      classification.experiment.testRows,
    );
});

test("approval decisions are only available in pending state", () => {
  assert.equal(canDecideApproval("pending"), true);
  for (const state of ["approved", "rejected", "expired"] as const)
    assert.equal(canDecideApproval(state), false);
});

test("prediction schema rejects missing, extra, out-of-range and unsupported values", () => {
  const schema = classification.models[0].schema;
  const record = classification.predictionInput.records[0];
  assert.ok(validatePrediction({ records: [] }, schema).length);
  assert.ok(
    validatePrediction(
      { records: [{ ...record, tenure_months: -1 }] },
      schema,
    ).some((error) => error.includes("tenure_months")),
  );
  assert.ok(
    validatePrediction(
      { records: [{ ...record, plan: "Unknown" }] },
      schema,
    ).some((error) => error.includes("plan")),
  );
  assert.ok(
    validatePrediction(
      { records: [{ ...record, unexpected: 1 }] },
      schema,
    ).some((error) => error.includes("Unexpected")),
  );
  assert.ok(
    validatePrediction({ records: [{}] }, schema).length === schema.length,
  );
});
