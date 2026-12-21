import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { seedLocalSession } from "./local-identity";

const api = "http://127.0.0.1:18000";

function runCompose(...command: string[]) {
  const project = process.env.STUDIO_SMOKE_PROJECT;
  const envFile = process.env.STUDIO_SMOKE_ENV_FILE;
  if (!project || !/^automl-studio-test-[a-f0-9]{12}$/.test(project) || !envFile) {
    throw new Error("Start the disposable browser stack with scripts/verify.ps1 -Browser.");
  }
  execFileSync("docker", [
    "compose", "--env-file", envFile, "-p", project,
    "-f", "compose.yaml", "-f", "compose.test.yaml", ...command,
  ], { cwd: resolve(process.cwd(), ".."), stdio: "inherit", timeout: 40_000 });
}

async function refreshReadiness(page: Page, expected: number) {
  const [response] = await Promise.all([
    page.waitForResponse(`${api}/ready`, { timeout: 6_000 }),
    page.getByRole("button", { name: "Refresh status" }).click(),
  ]);
  expect(response.status()).toBe(expected);
  expect(response.headers()["x-request-id"]).toBeTruthy();
}

test("the dashboard follows PostgreSQL readiness through an outage and recovery", async ({ page, request }) => {
  await seedLocalSession(page);
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));
  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("main").getByText(
    /FastAPI system endpoints and PostgreSQL foundation are implemented locally/,
  )).toBeVisible();
  const [initialReadiness] = await Promise.all([
    page.waitForResponse(`${api}/ready`, { timeout: 10_000 }),
    page.getByRole("main").getByRole("link", { name: "Open Workspace" }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "Workspace Overview" })).toBeVisible();
  expect(initialReadiness.status()).toBe(200);
  await expect(page.locator("#system-status").getByRole("status")).toHaveText("Connected");
  await expect(page.getByText("Database ready", { exact: true })).toBeVisible();
  await refreshReadiness(page, 200);

  runCompose("pause", "postgres");
  try {
    expect((await request.get(`${api}/health`, { timeout: 5_000 })).status()).toBe(200);
    const unavailable = await request.get(`${api}/ready`, { timeout: 4_000 });
    expect(unavailable.status()).toBe(503);
    expect((await unavailable.json()).error.code).toBe("DATABASE_UNAVAILABLE");
    await refreshReadiness(page, 503);
    await expect(page.locator("#system-status").getByRole("status")).toHaveText("Not ready");
    await expect(page.getByText("Healthy", { exact: true })).toBeVisible();
    await expect(page.getByText("Database unavailable", { exact: true })).toBeVisible();
  } finally {
    runCompose("unpause", "postgres");
  }

  await expect.poll(async () => (await request.get(`${api}/ready`, { timeout: 4_000 })).status(), {
    timeout: 15_000,
  }).toBe(200);
  await refreshReadiness(page, 200);
  await expect(page.locator("#system-status").getByRole("status")).toHaveText("Connected");
  await expect(page.getByText("Database ready", { exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("the dashboard displays backend outage and recovers using the isolated API container", async ({ page }) => {
  await seedLocalSession(page);
  await page.goto("/dashboard");
  await expect(page.locator("#system-status").getByRole("status")).toHaveText("Connected");
  runCompose("stop", "api");
  try {
    await page.getByRole("button", { name: "Refresh status" }).click();
    await expect(page.locator("#system-status").getByRole("status")).toHaveText("Unavailable");
  } finally {
    runCompose("up", "-d", "--wait", "--wait-timeout", "60", "api");
  }
  await refreshReadiness(page, 200);
  await expect(page.locator("#system-status").getByRole("status")).toHaveText("Connected");
  await expect(page.getByText("Database ready", { exact: true })).toBeVisible();
});
