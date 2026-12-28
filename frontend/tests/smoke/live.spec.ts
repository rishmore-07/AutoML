import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import { composeArgs, issueLocalToken } from "./local-identity";

async function screenshot(page: Page, name: string, region?: Locator) {
  if (process.env.STUDIO_CAPTURE_SCREENSHOTS !== "1") return;
  const directory = resolve(process.cwd(), "test-results", "screenshots");
  mkdirSync(directory, { recursive: true });
  await expect(page.locator("main h1:visible")).toBeVisible();
  await expect(
    page.getByText("Loading chart…", { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/Loading (preview|profile)…/).filter({ visible: true }),
  ).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await (region ?? page).screenshot({
    path: resolve(directory, `${name}.png`),
    animations: "disabled",
  });
}

async function signIn(page: Page, who: "alice" | "bob") {
  await expect(
    page.getByRole("heading", { name: "Sign in to AutoML Studio" }),
  ).toBeVisible();
  await page
    .getByLabel("Local access token", { exact: true })
    .fill(issueLocalToken(who));
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function createProject(page: Page, name: string) {
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Create private project" });
  await dialog.getByLabel("Project name").fill(name);
  await dialog
    .getByLabel("Description")
    .fill("Generated browser verification fixture.");
  await dialog
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function upload(page: Page, filename: string, csv: string) {
  await page.getByLabel("Select CSV file").setInputFiles({
    name: filename,
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: "Upload and validate" }).click();
  await expect(
    page.getByRole("heading", { name: filename, level: 1 }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(
    page.getByRole("table", { name: "Real dataset preview" }),
  ).toBeVisible();
  return new URL(page.url()).pathname;
}

async function profileAndTarget(
  page: Page,
  task: "classification" | "regression",
) {
  await page.getByRole("button", { name: "Generate profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Statistical profile" }),
  ).toBeVisible({ timeout: 45_000 });
  await expect(
    page.getByRole("table", { name: "Real column profile" }),
  ).toBeVisible();
  await page
    .getByRole("heading", { name: "Statistical profile" })
    .scrollIntoViewIfNeeded();
  await screenshot(page, `phase2-${task}-statistics`);
  await page
    .getByLabel("Target column", { exact: true })
    .selectOption("target");
  await expect(
    page.getByText(task, { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await page.getByLabel("Confirm task", { exact: true }).selectOption(task);
  await page.getByRole("button", { name: "Confirm target and task" }).click();
  await expect(page.getByText(/Confirmed target:/)).toBeVisible();
  await page
    .getByRole("heading", { name: "Target and task selection" })
    .scrollIntoViewIfNeeded();
}

test("authenticated classification and regression workspaces persist private data and isolate users", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/Failed to load resource: the server responded with a status of (404|422)/.test(
        message.text(),
      )
    )
      consoleErrors.push(message.text());
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Sign in to AutoML Studio" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Workspace Overview" }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Local access token", { exact: true }),
  ).toBeVisible();
  await screenshot(page, "phase2-sign-in");
  await signIn(page, "alice");
  const aliceProject = await createProject(page, "Classification verification");
  await page.getByRole("button", { name: "Edit project" }).click();
  const edit = page.getByRole("dialog", { name: "Edit project" });
  await edit.getByLabel("Project name").fill("Classification data workspace");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Classification data workspace",
      level: 1,
    }),
  ).toBeVisible();
  await screenshot(page, "phase2-private-project");
  await page.getByRole("link", { name: "Open datasets", exact: true }).click();
  await page.getByLabel("Select CSV file").setInputFiles({
    name: "invalid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("a,b\n1\n"),
  });
  await page.getByRole("button", { name: "Upload and validate" }).click();
  await expect(
    page
      .getByRole("main")
      .getByRole("alert")
      .filter({ hasText: "inconsistent number of fields" }),
  ).toBeVisible();
  await screenshot(page, "phase2-invalid-upload");
  const classification = [
    "feature,amount,target",
    ...Array.from(
      { length: 32 },
      (_, i) =>
        `${i % 8},${i === 9 ? "" : i * 3},${i % 3 === 0 ? "yes" : "no"}`,
    ),
  ].join("\n");
  const aliceDataset = await upload(page, "classification.csv", classification);
  await screenshot(page, "phase2-real-preview");
  await profileAndTarget(page, "classification");
  await screenshot(page, "phase2-classification-profile");
  await page.reload();
  await expect(page.getByText(/Confirmed target:/)).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Real dataset preview" }),
  ).toBeVisible();
  // Stop and recreate only the isolated API container; the named artifact volume persists.
  execFileSync("docker", [...composeArgs(), "stop", "api"], {
    cwd: resolve(process.cwd(), ".."),
    stdio: "inherit",
    timeout: 40_000,
  });
  execFileSync(
    "docker",
    [
      ...composeArgs(),
      "up",
      "-d",
      "--wait",
      "--no-deps",
      "--force-recreate",
      "api",
    ],
    { cwd: resolve(process.cwd(), ".."), stdio: "inherit", timeout: 60_000 },
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "classification.csv", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Real dataset preview" }),
  ).toBeVisible();
  await expect(page.getByText(/Confirmed target:/)).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/projects");
  await signIn(page, "bob");
  await expect(
    page.getByRole("heading", { name: "Projects", level: 1, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Classification data workspace" }),
  ).toHaveCount(0);
  const bobToken = issueLocalToken("bob");
  for (const suffix of ["", "/preview", "/profile", "/download"]) {
    expect(
      (
        await request.get(
          `http://127.0.0.1:18000/api/v1${aliceDataset}${suffix}`,
          { headers: { Authorization: `Bearer ${bobToken}` } },
        )
      ).status(),
    ).toBe(404);
  }
  await page.goto(aliceProject);
  await expect(
    page.getByRole("heading", {
      name: "Project data unavailable",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto("/dashboard");
  await createProject(page, "Regression data workspace");
  await page.getByRole("link", { name: "Open datasets", exact: true }).click();
  const regression = [
    "feature,target,category",
    ...Array.from(
      { length: 35 },
      (_, i) => `${i},${i * 1.5 + 2},group-${i % 3}`,
    ),
  ].join("\n");
  await upload(page, "regression.csv", regression);
  await profileAndTarget(page, "regression");
  await screenshot(page, "phase2-regression-profile");
  await page.reload();
  await expect(page.getByText(/Confirmed target:/)).toBeVisible();
  for (const width of [1920, 1440, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        { message: `Unexpected page overflow at ${width}px` },
      )
      .toBe(true);
  }
  await screenshot(page, "phase2-mobile-dataset");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "Sample projects", exact: true }),
  ).toBeVisible();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("live classification and regression training persists the fitted model and validation leaderboard", async ({
  page: initialPage,
  request,
}) => {
  test.setTimeout(420_000);
  let page = initialPage;
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  const consoleIssues: {
    text: string;
    url: string;
    duringOutage: boolean;
  }[] = [];
  const pendingApiRequests = new Map<Request, boolean>();
  const expectedFailures = new Map<string, number>();
  const apiOrigin = "http://127.0.0.1:18000/";
  let restarting = false;
  const beginOutage = () => {
    restarting = true;
    for (const active of pendingApiRequests.keys()) {
      pendingApiRequests.set(active, true);
    }
  };
  const observe = (browserPage: Page) => {
    browserPage.on("pageerror", (e) => errors.push(e.message));
    browserPage.on("request", (request) => {
      if (request.url().startsWith(apiOrigin)) {
        pendingApiRequests.set(request, restarting);
      }
    });
    browserPage.on("requestfinished", (request) => {
      pendingApiRequests.delete(request);
    });
    browserPage.on("response", (response) => {
      if (pendingApiRequests.get(response.request()) && [500, 503].includes(response.status())) {
        const key = `${response.url()} HTTP ${response.status()}`;
        expectedFailures.set(key, (expectedFailures.get(key) ?? 0) + 1);
      }
    });
    browserPage.on("requestfailed", (request) => {
      if (pendingApiRequests.get(request)) {
        const key = `${request.url()} ${request.failure()?.errorText}`;
        expectedFailures.set(key, (expectedFailures.get(key) ?? 0) + 1);
      }
      pendingApiRequests.delete(request);
    });
    browserPage.on("console", (message) => {
      if (message.type() !== "error") return;
      const url = message.location().url;
      if (
        url.startsWith(apiOrigin) &&
        /Failed to load resource: the server responded with a status of (404|422)/.test(message.text())
      ) return;
      consoleIssues.push({
        text: message.text(), url, duringOutage: restarting,
      });
    });
  };
  observe(page);
  const compose = (...args: string[]) =>
    execFileSync("docker", [...composeArgs(), ...args], {
      cwd: resolve(process.cwd(), ".."),
      stdio: "inherit",
      timeout: 60000,
    });
  const waitApi = async () => {
    await expect
      .poll(
        async () => {
          try {
            return (
              await request.get("http://127.0.0.1:18000/health")
            ).status();
          } catch {
            return 0;
          }
        },
        { timeout: 30000 },
      )
      .toBe(200);
  };
  await page.goto("/dashboard");
  await signIn(page, "alice");
  const project = await createProject(page, "Live training verification");
  let experimentPath = "";
  for (const task of ["classification", "regression"] as const) {
    await page.goto(project + "/datasets");
    const csv = [
      "feature,category,target",
      ...Array.from(
        { length: 120 },
        (_, i) =>
          `${task === "classification" ? i % 10 : i},group-${i % 5},${task === "classification" ? (i % 10 > 4 ? "yes" : "no") : i * 2 + 4}`,
      ),
    ].join("\n");
    await upload(page, `training-${task}.csv`, csv);
    await profileAndTarget(page, task);
    await page.goto(project + "/experiments");
    await page
      .getByLabel("Training dataset")
      .selectOption({ label: `training-${task}.csv · ${task}` });
    await page.getByLabel("Experiment name").fill(`Real ${task} experiment`);
    // Recovery checks include time spent in deliberate interruption and retry backoff.
    await page.getByLabel("Training budget (seconds)").fill("120");
    if (task === "classification") {
      await page.getByLabel("Logistic regression", { exact: true }).uncheck();
      await page
        .getByLabel("Decision tree classifier", { exact: true })
        .uncheck();
      await page.getByRole("button", { name: "Review admission" }).click();
      await expect(
        page
          .getByRole("main")
          .getByRole("alert")
          .filter({ hasText: "Please resolve" }),
      ).toBeVisible();
      await page.getByLabel("Logistic regression", { exact: true }).check();
      await page
        .getByLabel("Decision tree classifier", { exact: true })
        .check();
    }
    await page.getByLabel("Resource profile").selectOption("large");
    await page.getByRole("button", { name: "Review admission" }).click();
    await expect(page.getByText("rejected", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create experiment" }),
    ).toBeDisabled();
    await page.getByLabel("Resource profile").selectOption("lightweight");
    await page.getByRole("button", { name: "Review admission" }).click();
    await expect(
      page.getByRole("button", { name: "Create experiment" }),
    ).toBeEnabled();
    await page
      .getByRole("heading", { name: "Experiment configuration" })
      .scrollIntoViewIfNeeded();
    await screenshot(
      page,
      `phase3-${task}-configuration`,
      page
        .getByRole("heading", { name: "Experiment configuration", exact: true })
        .locator("xpath=ancestor::form[1]"),
    );
    await page.getByRole("button", { name: "Create experiment" }).click();
    await expect(
      page.getByRole("heading", { name: `Real ${task} experiment`, level: 1 }),
    ).toBeVisible();
    experimentPath = new URL(page.url()).pathname;
    if (task === "classification") compose("stop", "worker");
    await page.getByRole("button", { name: "Start training" }).click();
    if (task === "classification") {
      await expect(
        page.getByRole("status").filter({ hasText: "queued" }),
      ).toBeVisible();
      await screenshot(
        page,
        "phase4-queued",
        page
          .getByRole("heading", { name: "Training execution", exact: true })
          .locator("xpath=ancestor::section[1]"),
      );
      await page.goto(project + "/experiments");
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Real classification experiment" }),
      ).toContainText("queued");
      await screenshot(page, "phase4-job-history");
      const context = page.context();
      await page.close();
      page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.setViewportSize({ width: 1440, height: 900 });
      observe(page);
      await page.goto(experimentPath);
      await signIn(page, "alice");
      await expect(
        page.getByRole("status").filter({ hasText: "queued" }),
      ).toBeVisible();
      compose("up", "-d", "--wait", "worker");
      await expect(
        page.getByRole("status").filter({ hasText: /running|claimed/ }),
      ).toBeVisible({ timeout: 30000 });
      await screenshot(
        page,
        "phase4-active",
        page
          .getByRole("heading", { name: "Training execution", exact: true })
          .locator("xpath=ancestor::section[1]"),
      );
      beginOutage();
      compose("restart", "api");
      await waitApi();
      await page.goto(experimentPath);
      restarting = false;
    }
    if (task === "regression") {
      await expect(
        page.getByRole("table", { name: "Validation leaderboard" }).locator("tbody tr").first(),
      ).toBeVisible({ timeout: 30000 });
      await screenshot(
        page,
        "phase4-candidate-progress",
        page
          .getByRole("heading", { name: "Training execution", exact: true })
          .locator("xpath=ancestor::section[1]"),
      );
    }
    await expect(
      page.getByRole("heading", { name: "Selected model", exact: true }),
    ).toBeVisible({ timeout: 130_000 });
    await expect(
      page.getByRole("heading", { name: "Final held-out test metrics" }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("table", { name: "Validation leaderboard" })
        .locator("tbody tr"),
    ).toHaveCount(3);
    await page
      .getByRole("heading", { name: "Validation leaderboard" })
      .scrollIntoViewIfNeeded();
    await screenshot(
      page,
      `phase3-${task}-leaderboard`,
      page
        .getByRole("heading", { name: "Validation leaderboard", exact: true })
        .locator("xpath=ancestor::section[1]"),
    );
    await screenshot(
      page,
      `phase4-${task}-completed`,
      page
        .getByRole("heading", { name: "Validation leaderboard", exact: true })
        .locator("xpath=ancestor::section[1]"),
    );
    await page
      .getByRole("heading", { name: "Final held-out test metrics" })
      .scrollIntoViewIfNeeded();
    await screenshot(
      page,
      `phase3-${task}-evaluation`,
      page
        .getByRole("heading", {
          name: "Final held-out test metrics",
          exact: true,
        })
        .locator("xpath=ancestor::section[1]"),
    );
    await screenshot(
      page,
      `phase3-${task}-selected-model`,
      page
        .getByRole("heading", { name: "Selected model", exact: true })
        .locator("xpath=ancestor::section[1]"),
    );
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Selected model", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Reload verified", { exact: true }),
    ).toBeVisible();
    const denied = await request.get(
      `http://127.0.0.1:18000/api/v1${experimentPath}`,
      { headers: { Authorization: `Bearer ${issueLocalToken("bob")}` } },
    );
    expect(denied.status()).toBe(404);
  }
  const apiBase = "http://127.0.0.1:18000/api/v1";
  const headers = { Authorization: `Bearer ${issueLocalToken("alice")}` };
  const previous = await (
    await request.get(apiBase + experimentPath, { headers })
  ).json();
  const createDraft = async (name: string) => {
    const response = await request.post(apiBase + project + "/experiments", {
      headers,
      data: { ...previous.config, name },
    });
    expect(response.status()).toBe(201);
    const draft = await response.json();
    return project + "/experiments/" + draft.id;
  };
  compose("stop", "worker");
  const queued = await createDraft("Queued cancellation");
  await page.goto(queued);
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "queued" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel training" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "cancelled" }),
  ).toBeVisible();
  await screenshot(
    page,
    "phase4-queued-cancelled",
    page
      .getByRole("heading", { name: "Training execution", exact: true })
      .locator("xpath=ancestor::section[1]"),
  );
  compose("up", "-d", "--wait", "worker");
  const cancelled = await createDraft("Running cancellation");
  await page.goto(cancelled);
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /running.*Evaluating baseline/ }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Cancel training" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "cancelled" }),
  ).toBeVisible({ timeout: 30000 });
  await screenshot(
    page,
    "phase4-running-cancelled",
    page
      .getByRole("heading", { name: "Training execution", exact: true })
      .locator("xpath=ancestor::section[1]"),
  );
  const recovering = await createDraft("Worker recovery");
  await page.goto(recovering);
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /running.*Evaluating baseline/ }),
  ).toBeVisible({ timeout: 30000 });
  compose("kill", "-s", "SIGKILL", "worker");
  compose("up", "-d", "--wait", "worker");
  await expect(
    page.getByRole("status").filter({ hasText: /retry wait|attempt 2 of/ }),
  ).toBeVisible({ timeout: 30000 });
  await screenshot(page, "phase4-recovered");
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toBeVisible({ timeout: 130000 });
  await screenshot(page, "phase4-persisted-results");
  const databaseFault = await createDraft("Database interruption");
  await page.goto(databaseFault);
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /running.*Evaluating baseline/ }),
  ).toBeVisible({ timeout: 30000 });
  beginOutage();
  compose("pause", "postgres");
  try {
    // Hold the disposable database outage across several heartbeat intervals.
    await page.waitForTimeout(3000);
  } finally {
    compose("unpause", "postgres");
  }
  await expect
    .poll(
      async () => {
        try {
          return (await request.get("http://127.0.0.1:18000/ready")).status();
        } catch {
          return 0;
        }
      },
      { timeout: 30000 },
    )
    .toBe(200);
  await page.goto(databaseFault);
  restarting = false;
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toBeVisible({ timeout: 130000 });
  await screenshot(page, "phase4-database-recovered");
  await page.goto(project + "/datasets");
  await upload(
    page,
    "rare-class.csv",
    [
      "feature,target",
      ...Array.from({ length: 40 }, (_, i) => `${i},${i === 0 ? "yes" : "no"}`),
    ].join("\n"),
  );
  await profileAndTarget(page, "classification");
  await page.goto(project + "/experiments");
  await page
    .getByLabel("Training dataset")
    .selectOption({ label: "rare-class.csv · classification" });
  await page.getByLabel("Experiment name").fill("Insufficient class counts");
  await page.getByRole("button", { name: "Review admission" }).click();
  await expect(
    page.getByRole("button", { name: "Create experiment" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Create experiment" }).click();
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page
      .getByText(/insufficient rows or class counts/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout: 45000 });
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toHaveCount(0);
  await screenshot(
    page,
    "phase4-failed",
    page
      .getByRole("heading", { name: "Training execution", exact: true })
      .locator("xpath=ancestor::section[1]"),
  );
  beginOutage();
  execFileSync("docker", [...composeArgs(), "restart", "api"], {
    cwd: resolve(process.cwd(), ".."),
    stdio: "inherit",
    timeout: 40_000,
  });
  await expect
    .poll(
      async () => {
        try {
          return (await request.get("http://127.0.0.1:18000/health")).status();
        } catch {
          return 0;
        }
      },
      { timeout: 30000 },
    )
    .toBe(200);
  await page.goto(experimentPath);
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toBeVisible();
  restarting = false;
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await screenshot(page, "phase3-mobile-evaluation");
  for (const issue of consoleIssues) {
    const networkError = /^Failed to load resource: (net::ERR_[A-Z_]+)/
      .exec(issue.text)?.[1];
    const httpError = /^Failed to load resource: the server responded with a status of (500|503)\b/
      .exec(issue.text)?.[1];
    const fault = networkError ?? (httpError ? `HTTP ${httpError}` : undefined);
    const key = `${issue.url} ${fault}`;
    const matchedFailure = !!fault && (expectedFailures.get(key) ?? 0) > 0;
    if (matchedFailure) {
      expectedFailures.set(key, (expectedFailures.get(key) ?? 0) - 1);
    }
    const expectedOutage = issue.url.startsWith(apiOrigin) && (
      matchedFailure || (issue.duringOutage && !!fault)
    );
    if (!expectedOutage) {
      errors.push(`${issue.text} (${issue.url}, outage=${issue.duringOutage})`);
    }
  }
  expect(errors).toEqual([]);
});

test("completed evaluation counts reflect actual fitted candidates", async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const api = "http://127.0.0.1:18000/api/v1";
  const headers = { Authorization: `Bearer ${issueLocalToken("alice")}` };
  const project = await request.post(`${api}/projects`, {
    headers,
    data: { name: "Completed evaluation count" },
  });
  expect(project.status()).toBe(201);
  const base = `/projects/${(await project.json()).id}`;
  const configure = async (name: string, csv: string) => {
    const dataset = await request.post(
      `${api}${base}/datasets/upload?filename=${name}.csv`,
      { headers, data: Buffer.from(csv) },
    );
    expect(dataset.status()).toBe(201);
    const datasetId = (await dataset.json()).id;
    const datasetPath = `${api}${base}/datasets/${datasetId}`;
    expect(
      (await request.post(`${datasetPath}/profile`, { headers })).status(),
    ).toBe(200);
    expect(
      (await request.patch(`${datasetPath}/target`, {
        headers,
        data: { column: "target", task: "classification" },
      })).status(),
    ).toBe(200);
    const experiment = await request.post(`${api}${base}/experiments`, {
      headers,
      data: {
        name,
        dataset_id: datasetId,
        dataset_version: 1,
        target: "target",
        task: "classification",
        metric: "f1",
        features: ["feature"],
        algorithms: ["logistic", "classification_tree"],
      },
    });
    expect(experiment.status()).toBe(201);
    return `${base}/experiments/${(await experiment.json()).id}`;
  };
  const counter = page.getByText("Completed evaluations", { exact: true })
    .locator("xpath=following-sibling::dd[1]");
  const execution = page.getByRole("heading", { name: "Training execution", exact: true })
    .locator("xpath=ancestor::section[1]");
  const successful = await configure("Balanced-count", [
    "feature,target",
    ...Array.from({ length: 120 }, (_, i) => `${i % 10},${i % 10 > 4 ? "yes" : "no"}`),
  ].join("\n"));
  await page.goto(successful);
  await signIn(page, "alice");
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(counter).toHaveText(/^[12] \/ 3$/, { timeout: 60000 });
  await screenshot(page, "phase4-candidate-progress", execution);
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toBeVisible({ timeout: 90000 });
  await expect(counter).toHaveText("3 / 3");

  const failed = await configure("Rare-count", [
    "feature,target",
    ...Array.from({ length: 40 }, (_, i) => `${i},${i === 0 ? "yes" : "no"}`),
  ].join("\n"));
  await page.goto(failed);
  await page.getByRole("button", { name: "Start training" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: /failed.*insufficient/i }),
  ).toBeVisible({ timeout: 45000 });
  await expect(counter).toHaveText("0 / 3");
  await expect(
    page.getByRole("heading", { name: "Selected model", exact: true }),
  ).toHaveCount(0);
  await screenshot(page, "phase4-failed", execution);
  expect(errors).toEqual([]);
});

test("optimised training and private model explanations", async ({page, request}) => {
  test.setTimeout(180_000);
  const api = "http://127.0.0.1:18000/api/v1";
  const headers = {Authorization: `Bearer ${issueLocalToken("alice")}`};
  const project = await request.post(`${api}/projects`, {headers, data: {name: "Phase 5 browser"}});
  expect(project.status()).toBe(201);
  const base = `/projects/${(await project.json()).id}`;
  const rows = ["feature,category,target", ...Array.from({length: 150}, (_, i) => `${i % 15},g-${i % 3},${2 * (i % 15) + 5}`)].join("\n");
  const uploaded = await request.post(`${api}${base}/datasets/upload?filename=advanced.csv`, {headers, data: Buffer.from(rows)});
  expect(uploaded.status()).toBe(201);
  const datasetId = (await uploaded.json()).id;
  const dataset = `${api}${base}/datasets/${datasetId}`;
  expect((await request.post(`${dataset}/profile`, {headers})).status()).toBe(200);
  expect((await request.patch(`${dataset}/target`, {headers, data: {column: "target", task: "regression"}})).status()).toBe(200);
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto(`${base}/experiments`);
  await signIn(page, "alice");
  await page.getByLabel("Training dataset").selectOption(datasetId);
  await page.getByLabel("Experiment name").fill("Optimised regression");
  await page.getByLabel("Training strategy").selectOption("optimised");
  await page.getByLabel("Global trial budget").fill("3");
  await screenshot(page, "phase5-configuration", page.getByRole("heading", {name: "Experiment configuration"}).locator("xpath=ancestor::section[1]"));
  await page.getByRole("button", {name: "Review admission"}).click();
  await expect(page.getByRole("button", {name: "Create experiment"})).toBeEnabled();
  await page.getByRole("button", {name: "Create experiment"}).click();
  await page.getByRole("button", {name: "Start training"}).click();
  await expect(page.getByRole("heading", {name: "Optimisation trials"})).toBeVisible();
  await expect(page.getByRole("status").filter({hasText: /running.*(Cross-validating|Trial)/i})).toBeVisible({timeout: 30_000});
  await screenshot(page, "phase5-active", page.getByRole("heading", {name: "Training execution"}).locator("xpath=ancestor::section[1]"));
  execFileSync("docker", [...composeArgs(), "restart", "api"], {
    cwd: resolve(process.cwd(), ".."), stdio: "inherit", timeout: 40_000,
  });
  await expect.poll(async () => {
    try { return (await request.get("http://127.0.0.1:18000/health")).status(); }
    catch { return 0; }
  }, {timeout: 30_000}).toBe(200);
  await expect(page.getByRole("heading", {name: "Selected model", exact: true})).toBeVisible({timeout: 100_000});
  await expect(page.getByRole("heading", {name: "Cross-validation leaderboard"})).toBeVisible();
  await screenshot(page, "phase5-optimisation", page.getByRole("heading", {name: "Optimisation trials"}).locator("xpath=ancestor::section[1]"));
  await screenshot(page, "phase5-leaderboard", page.getByRole("heading", {name: "Cross-validation leaderboard"}).locator("xpath=ancestor::section[1]"));
  await page.getByText("Hyperparameters and dependency versions", {exact: true}).click();
  await screenshot(page, "phase5-hyperparameters", page.getByRole("heading", {name: "Selected model", exact: true}).locator("xpath=ancestor::section[1]"));
  await screenshot(page, "phase5-heldout", page.getByRole("heading", {name: "Final held-out test metrics"}).locator("xpath=ancestor::section[1]"));
  await page.getByRole("button", {name: "Request explanation"}).click();
  await expect(page.getByRole("heading", {name: "Global feature importance"})).toBeVisible({timeout: 75_000});
  await screenshot(page, "phase5-permutation", page.getByRole("heading", {name: "Model explainability"}).locator("xpath=ancestor::section[1]"));
  await page.goto(`${base}/explainability`);
  await expect(page.getByRole("heading", {name: "Global feature importance"})).toBeVisible();
  await page.getByLabel("Explainability method").selectOption("shap");
  await page.getByRole("button", {name: "Request explanation"}).click();
  await expect(page.getByRole("heading", {name: "Individual prediction contributions"})).toBeVisible({timeout: 75_000});
  await screenshot(page, "phase5-shap", page.getByRole("heading", {name: "Model explainability"}).locator("xpath=ancestor::section[1]"));
  await page.reload();
  await expect(page.getByRole("heading", {name: "Individual prediction contributions"})).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await screenshot(page, "phase5-mobile-explanation");
});



test("AI Data Scientist restores approval and executes a grounded workflow", async ({page, request}) => {
  test.setTimeout(200_000);
  const api="http://127.0.0.1:18000/api/v1";
  const headers={Authorization:"Bearer "+issueLocalToken("alice")};
  const project=await request.post(api+"/projects",{headers,data:{name:"Assistant verification"}});
  expect(project.status()).toBe(201);
  const base="/projects/"+(await project.json()).id;
  const rows=["feature,category,target",...Array.from({length:150},(_,i)=>[i%15,"g-"+(i%3),2*(i%15)+5].join(","))].join("\n");
  const uploaded=await request.post(api+base+"/datasets/upload?filename=assistant.csv",{headers,data:Buffer.from(rows)});
  expect(uploaded.status()).toBe(201);
  const id=(await uploaded.json()).id;
  const dataset=api+base+"/datasets/"+id;
  expect((await request.post(dataset+"/profile",{headers})).status()).toBe(200);
  expect((await request.patch(dataset+"/target",{headers,data:{column:"target",task:"regression"}})).status()).toBe(200);
  await page.setViewportSize({width:1440,height:940});
  await page.goto(base+"/assistant");
  await signIn(page,"alice");
  await page.getByLabel("Conversation title").fill("Regression analysis");
  await page.getByRole("button",{name:"Create conversation"}).click();
  await page.getByLabel("Dataset",{exact:true}).selectOption(id);
  await expect(page.getByLabel("Ask the data scientist")).toBeVisible();
  const main=page.getByRole("main");
  const answer=main.locator("article").first();
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  const ask=async (text:string,expected:RegExp)=>{
    const input = page.getByLabel("Ask the data scientist");
    await input.fill(text);
    await expect(input).toHaveValue(text);
    await expect(button("Send")).toBeEnabled();
    const response = page.waitForResponse(r=>r.url().endsWith("/messages") && r.request().method()==="POST");
    await button("Send").click();
    expect((await response).status()).toBe(200);
    await expect(input).toHaveValue("");
    await expect(answer).toContainText(expected,{timeout:30000});
  };
  await screenshot(page,"phase6-workspace",main);
  await ask("Analyse my dataset",/150 rows and 3 columns/);
  await answer.getByText(/Dataset profile · assistant.csv/).click();
  await expect(answer.getByRole("link",{name:"Open source record"})).toHaveAttribute("href",base+"/datasets/"+id);
  await screenshot(page,"phase6-analysis",answer);
  await ask("Which metric should I use?",/consider rmse/);
  await screenshot(page,"phase6-metric",answer);
  await ask("Train ridge for 60 seconds",/Create experiment and queue training/);
  await screenshot(page,"phase6-proposal",answer);
  await button("Reject").click();
  await expect(answer).toContainText("rejected");
  await ask("Train ridge and decision tree for 90 seconds",/Create experiment and queue training/);
  await button("Modify").click();
  await page.getByLabel("Time in seconds").fill("80");
  await button("Review updated proposal").click();
  await expect(answer).toContainText("superseded");
  await expect(button("Approve")).toBeVisible();
  await page.reload();
  await expect(button("Approve")).toBeVisible({timeout:30000});
  execFileSync("docker",[...composeArgs(),"restart","api"],{cwd:resolve(process.cwd(),".."),timeout:40000});
  await expect.poll(async()=>{try{return (await request.get("http://127.0.0.1:18000/health")).status();}catch{return 0;}},{timeout:30000}).toBe(200);
  await page.reload();
  await expect(button("Approve")).toBeVisible({timeout:30000});
  await screenshot(page,"phase6-approval",answer.locator("section").last());
  await button("Approve").click();
  const link=answer.getByRole("link",{name:/Job /});
  await expect(link).toBeVisible({timeout:30000});
  await screenshot(page,"phase6-submission",answer);
  await expect(link).toContainText("completed",{timeout:90000});
  await screenshot(page,"phase6-job",answer);
  await ask("Show results",/Held-out test/);
  await ask("Compare models",/Compare scores only/);
  await screenshot(page,"phase6-comparison",answer);
  await ask("Explain feature importance",/Queue private explanation/);
  await button("Approve").click();
  await expect(link).toContainText("completed",{timeout:90000});
  await ask("Explain feature importance",/Leading features/);
  await screenshot(page,"phase6-explanation",answer);
  await page.reload();
  await expect(answer).toContainText("Leading features");
  await screenshot(page,"phase6-history",main);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await screenshot(page,"phase6-mobile",main);
  const bob={Authorization:"Bearer "+issueLocalToken("bob")};
  expect((await request.get(api+base+"/assistant/conversations",{headers:bob})).status()).toBe(404);
});



test("AI Data Scientist offers manual fallback with missing key and disabled provider", async ({page, request}) => {
  test.setTimeout(180000);
  const headers={Authorization:"Bearer "+issueLocalToken("alice")};
  const api="http://127.0.0.1:18000/api/v1";
  const project=await request.post(api+"/projects",{headers,data:{name:"Local fallback"}});
  expect(project.status()).toBe(201);
  const base="/projects/"+(await project.json()).id;
  await page.goto(base+"/assistant");
  await signIn(page,"alice");
  const setMode=(provider:string)=>{
    const override="services:\n  api:\n    environment:\n      AI_PROVIDER: "+provider+"\n      GEMINI_API_KEY: \"\"\n";
    execFileSync("docker",[...composeArgs(),"-f","-","up","-d","--force-recreate","--no-deps","--wait","--wait-timeout","45","api"],{cwd:resolve(process.cwd(),".."),input:override,timeout:60000});
  };
  try {
    setMode("gemini");
    await page.reload();
    await expect(page.getByText(/Gemini is unavailable/)).toBeVisible({timeout:30000});
    await screenshot(page,"phase6-unavailable",page.getByRole("main"));
    setMode("disabled");
    await page.reload();
    await expect(page.getByText(/Assistant actions are disabled/)).toBeVisible({timeout:30000});
    await screenshot(page,"phase6-disabled",page.getByRole("main"));
    await page.getByRole("link",{name:"Manual experiments"}).click();
    await expect(page).toHaveURL(new RegExp(base+"/experiments"));
  } finally {setMode("deterministic");}
});
