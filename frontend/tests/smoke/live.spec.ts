import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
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
  page,
  request,
}) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/Failed to load resource: the server responded with a status of (404|422)/.test(
        message.text(),
      )
    )
      errors.push(message.text());
  });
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
    await screenshot(page, `phase3-${task}-configuration`, page.getByRole("heading",{name:"Experiment configuration",exact:true}).locator("xpath=ancestor::form[1]"));
    await page.getByRole("button", { name: "Create experiment" }).click();
    await expect(
      page.getByRole("heading", { name: `Real ${task} experiment`, level: 1 }),
    ).toBeVisible();
    experimentPath = new URL(page.url()).pathname;
    await page.getByRole("button", { name: "Start training" }).click();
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
    await screenshot(page, `phase3-${task}-leaderboard`, page.getByRole("heading",{name:"Validation leaderboard",exact:true}).locator("xpath=ancestor::section[1]"));
    await page
      .getByRole("heading", { name: "Final held-out test metrics" })
      .scrollIntoViewIfNeeded();
    await screenshot(page, `phase3-${task}-evaluation`, page.getByRole("heading",{name:"Final held-out test metrics",exact:true}).locator("xpath=ancestor::section[1]"));
    await screenshot(page, `phase3-${task}-selected-model`, page.getByRole("heading",{name:"Selected model",exact:true}).locator("xpath=ancestor::section[1]"));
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
  await page.setViewportSize({ width: 375, height: 812 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await screenshot(page, "phase3-mobile-evaluation");
  expect(errors).toEqual([]);
});
