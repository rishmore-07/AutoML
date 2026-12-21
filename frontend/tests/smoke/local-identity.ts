import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

export function composeArgs() {
  const project = process.env.STUDIO_SMOKE_PROJECT;
  const envFile = process.env.STUDIO_SMOKE_ENV_FILE;
  if (!project?.startsWith("automl-studio-test-") || !envFile)
    throw new Error("Use the disposable verification stack.");
  return [
    "compose",
    "--env-file",
    envFile,
    "-p",
    project,
    "-f",
    "compose.yaml",
    "-f",
    "compose.test.yaml",
  ];
}

export function issueLocalToken(identity: "alice" | "bob") {
  return execFileSync(
    "docker",
    [
      ...composeArgs(),
      "exec",
      "-T",
      "api",
      "python",
      "-m",
      "app.core.local_identity",
      identity,
    ],
    {
      cwd: resolve(process.cwd(), ".."),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 20_000,
    },
  ).trim();
}

export async function seedLocalSession(
  page: Page,
  identity: "alice" | "bob" = "alice",
) {
  const token = issueLocalToken(identity);
  await page.addInitScript(
    (value) => sessionStorage.setItem("automl-studio:local-session", value),
    token,
  );
}
