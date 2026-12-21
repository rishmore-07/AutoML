import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { seedLocalSession } from "./local-identity";

const desktop = { width: 1440, height: 900 };
const root = "/demo/projects/customer-churn";

async function screenshot(page: Page, name: string) {
  if (process.env.STUDIO_CAPTURE_SCREENSHOTS !== "1") return;
  const directory = resolve(process.cwd(), "test-results", "screenshots");
  mkdirSync(directory, { recursive: true });
  await expect(page.locator("main h1:visible")).toBeVisible();
  await expect(page.locator('main [data-slot="skeleton"]:visible')).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Loading chart…", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: resolve(directory, `${name}.png`),
    animations: "disabled",
  });
}

async function noOverflow(page: Page) {
  for (const width of [375, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        { message: `Horizontal page overflow at ${width}px` },
      )
      .toBe(true);
  }
  await page.setViewportSize(desktop);
}

async function navigate(page: Page, label: string, heading: string) {
  await page
    .getByRole("complementary", { name: "Workspace sidebar" })
    .getByRole("link", { name: new RegExp(label, "i") })
    .click();
  await expect(
    page.getByRole("heading", { name: heading, exact: true, level: 1 }),
  ).toBeVisible();
}

test("classification demo exercises the product workflow without live mutations", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await seedLocalSession(page);
  const pageErrors: Error[] = [];
  const consoleErrors: string[] = [];
  const writes: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("request", (request) => {
    if (
      request.url().startsWith("http://127.0.0.1:18000") &&
      request.method() !== "GET" &&
      request.method() !== "OPTIONS"
    )
      writes.push(request.method());
  });
  await page.setViewportSize(desktop);
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Workspace Overview" }),
  ).toBeVisible();
  await expect(
    page.getByText("No projects available yet", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Customer churn", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  await page
    .getByRole("main")
    .getByRole("link", { name: "Open demo workspace" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Sample projects" }),
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Demo workspace" }),
  ).toContainText("Sample data");
  await page.getByLabel("Search projects").fill("Housing");
  await expect(
    page.getByRole("link", { name: "Customer churn", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Search projects").clear();
  await screenshot(page, "phase1-project-directory");
  await page.getByRole("link", { name: "Customer churn", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Customer churn", exact: true }),
  ).toBeVisible();
  await screenshot(page, "phase1-project-overview");

  await navigate(page, "Datasets", "Datasets");
  await page.getByLabel("Select CSV file").setInputFiles({
    name: "bad.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not csv"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "CSV file" }),
  ).toBeVisible();
  await page.getByLabel("Select CSV file").setInputFiles({
    name: "sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("x,y\n1,2"),
  });
  await page.getByRole("button", { name: "Review selection" }).click();
  await expect(
    page.getByText("File metadata validated.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("link", { name: "View profile" }).click();
  await expect(
    page.getByRole("heading", { name: "subscription_churn.csv" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Correlation heatmap" }),
  ).toBeVisible();
  await page
    .getByLabel("Feature", { exact: true })
    .selectOption("monthly_spend");
  await expect(
    page.getByRole("heading", { name: "monthly_spend", exact: true }),
  ).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "phase1-dataset-profile");

  await page.getByRole("link", { name: "Configure experiment" }).click();
  await expect(
    page.getByRole("heading", { name: "Configure experiment" }),
  ).toBeVisible();
  await page.getByLabel("Train %").fill("80");
  await page.getByRole("button", { name: "Review configuration" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "totaling 100" }),
  ).toBeVisible();
  await page.getByLabel("Train %").fill("70");
  await page.getByLabel("Resource profile").selectOption("standard");
  await page.getByRole("button", { name: "Review configuration" }).click();
  await expect(
    page.getByRole("dialog", { name: "Review experiment draft" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm demo review" }).click();
  await expect(
    page.getByText("Demo draft reviewed.", { exact: false }),
  ).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "phase1-experiment-config");

  await navigate(page, "Experiments", "Experiments");
  await page
    .getByRole("link", { name: "Retention baseline", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Training job" }),
  ).toBeVisible();
  await page.getByLabel("Sample state").selectOption("failed");
  await expect(
    page.getByRole("button", { name: "Review retry" }),
  ).toBeEnabled();
  await page.getByLabel("Sample state").selectOption("completed");
  await expect(
    page.getByRole("table", { name: "Sample candidate progress" }),
  ).toBeVisible();
  await screenshot(page, "phase1-training-job");
  await page.getByRole("link", { name: "Model leaderboard" }).click();
  await expect(
    page.getByRole("heading", { name: "Model leaderboard" }),
  ).toBeVisible();
  await page.getByLabel("Sort by").selectOption("latency");
  await expect(
    page
      .getByRole("table", { name: "Validation candidate comparison" })
      .getByRole("row")
      .nth(1),
  ).toContainText("Logistic Regression");
  await noOverflow(page);
  await screenshot(page, "phase1-leaderboard");
  await page.getByRole("link", { name: "Explain selected model" }).click();
  await expect(
    page.getByRole("heading", { name: "Explainability" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Observation", exact: true })
    .selectOption("Observation 02");
  await expect(
    page.getByRole("heading", { name: "Confusion matrix" }),
  ).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "phase1-explainability");

  await navigate(page, "AI Data Scientist", "AI Data Scientist");
  await page.getByRole("button", { name: "Approve sample" }).click();
  await page.getByRole("button", { name: "Confirm demo decision" }).click();
  await expect(
    page.getByText("Sample decision: approved.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Compare models" }).click();
  await expect(
    page.getByRole("button", { name: "Approve sample" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Baseline proposal" }).click();
  await noOverflow(page);
  await screenshot(page, "phase1-assistant");

  await navigate(page, "Model Registry", "Model Registry");
  await page.getByLabel("Lifecycle status").selectOption("registered");
  await page.getByRole("link", { name: "Churn risk classifier · v2" }).click();
  await expect(
    page.getByRole("heading", { name: "Churn risk classifier · v2" }),
  ).toBeVisible();
  await screenshot(page, "phase1-model-registry");
  await page.getByRole("link", { name: "Deployment preview" }).click();
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Retention endpoint" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "JSON editor" }).click();
  await page.getByLabel("JSON request").fill("{invalid");
  await page.getByRole("button", { name: "Validate request" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "valid JSON" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use sample input" }).click();
  await page.getByRole("button", { name: "Validate request" }).click();
  await expect(
    page.getByText("Request schema is valid.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Python", exact: true }).click();
  await expect(page.getByText(/requests\.post/)).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "phase1-prediction-playground");

  await navigate(page, "Monitoring", "Monitoring");
  await page.getByLabel("Observation window").selectOption("empty");
  await expect(
    page.getByText("Insufficient monitoring data", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Observation window").selectOption("7d");
  await expect(
    page.getByRole("heading", { name: "Drift report" }),
  ).toBeVisible();
  await noOverflow(page);
  await screenshot(page, "phase1-monitoring");
  await page.getByRole("button", { name: /Switch to dark theme/i }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await screenshot(page, "phase1-monitoring-dark");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open workspace navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Workspace navigation" });
  await expect(drawer).toBeVisible();
  await screenshot(page, "phase1-demo-mobile-navigation");
  await drawer.getByRole("link", { name: /Datasets/i }).click();
  await expect(
    page.getByRole("heading", { name: "Datasets", exact: true }),
  ).toBeVisible();
  await expect(drawer).toBeHidden();
  await page.getByRole("link", { name: "Return to live workspace" }).click();
  await expect(
    page.getByRole("heading", { name: "Projects", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No project records stored", { exact: true }),
  ).toBeVisible();
  await page.goto("/projects/customer-churn/datasets/dataset-v1");
  await expect(
    page.getByRole("heading", { name: "Project data unavailable", exact: true, level: 2 }),
  ).toBeVisible();
  await expect(
    page
      .getByText("subscription_churn.csv", { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("regression demo exposes applicable model metrics and empty explanation states", async ({
  page,
}) => {
  await page.setViewportSize(desktop);
  await page.goto(
    "/demo/projects/housing-prices/experiments/baseline-run/leaderboard",
  );
  await expect(
    page.getByRole("heading", { name: "Model leaderboard" }),
  ).toBeVisible();
  const table = page.getByRole("table", {
    name: "Validation candidate comparison",
  });
  await expect(table.getByRole("columnheader", { name: "RMSE" })).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: "F1 score" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Explain selected model" }).click();
  await expect(
    page.getByRole("heading", { name: "Actual vs predicted" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Confusion matrix" }),
  ).toHaveCount(0);
  await screenshot(page, "phase1-regression-explainability");
  await page.goto("/demo/projects/housing-prices/models/model-v1/explain");
  await expect(page.getByText(/No stored sample explanations/)).toBeVisible();
  await page.goto("/demo/projects/housing-prices/deployments/deployment-v2");
  await expect(
    page.getByRole("heading", { name: "Valuation endpoint" }),
  ).toBeVisible();
  await expect(
    page.getByText("Probability", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  await page.goto(`${root}/settings`);
  await expect(
    page.getByRole("heading", { name: "Project settings" }),
  ).toBeVisible();
  await page.goto(`${root}/jobs/job-baseline`);
  await expect(
    page.getByRole("heading", { name: "Training job" }),
  ).toBeVisible();
});

test("all sample project routes render with their own project context", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const sections = [
    ["datasets", "Datasets"],
    ["experiments", "Experiments"],
    ["experiments/new", "Configure experiment"],
    ["experiments/baseline-run", "Training job"],
    ["experiments/baseline-run/leaderboard", "Model leaderboard"],
    ["jobs/job-baseline", "Training job"],
    ["models", "Model Registry"],
    ["models/model-v1/explain", "Explainability"],
    ["models/model-v2/explain", "Explainability"],
    ["assistant", "AI Data Scientist"],
    ["deployments", "Deployments"],
    ["monitoring", "Monitoring"],
    ["settings", "Project settings"],
  ];
  for (const [projectId, name] of [
    ["customer-churn", "Customer churn"],
    ["housing-prices", "Housing prices"],
  ]) {
    const base = `/demo/projects/${projectId}`;
    await page.goto(base);
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
    for (const [section, heading] of sections) {
      await page.goto(`${base}/${section}`);
      await expect(
        page.getByRole("heading", { name: heading, level: 1, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("complementary", { name: "Demo workspace" }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Breadcrumb" }),
      ).toContainText(name);
    }
    for (const section of [
      "datasets/dataset-v1",
      "models/model-v1",
      "models/model-v2",
      "deployments/deployment-v2",
    ]) {
      await page.goto(`${base}/${section}`);
      await expect(
        page.getByRole("main").getByRole("heading", { level: 1 }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Breadcrumb" }),
      ).toContainText(name);
    }
  }
  expect(errors).toEqual([]);
});
