import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { seedLocalSession } from "./local-identity";

const api = "http://127.0.0.1:18000";
const screenshotDir = resolve(process.cwd(), "test-results", "screenshots");

function maybeScreenshotPath(name: string): string | null {
  if (process.env.STUDIO_CAPTURE_SCREENSHOTS !== "1") {
    return null;
  }
  mkdirSync(screenshotDir, { recursive: true });
  return resolve(screenshotDir, `${name}.png`);
}

test("design system shell, navigation, themes, and responsive viewports work without errors", async ({
  page,
}) => {
  await seedLocalSession(page);
  const pageErrors: Error[] = [];
  const consoleErrors: string[] = [];
  let readyRequests = 0;

  page.on("pageerror", (error) => pageErrors.push(error));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("request", (req) => {
    if (req.url() === `${api}/ready`) {
      readyRequests += 1;
    }
  });

  // 1. Desktop 1440px: Landing + Dashboard Light Theme
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await Promise.all([
    page.waitForResponse(`${api}/ready`, { timeout: 10_000 }),
    page
      .getByRole("main")
      .getByRole("link", { name: "Open Workspace" })
      .click(),
  ]);
  await expect(
    page.getByRole("heading", { name: "Workspace Overview" }),
  ).toBeVisible();
  await expect(page.locator("#system-status").getByRole("status")).toHaveText("Connected");
  await expect(page.getByText("Database ready", { exact: true })).toBeVisible();

  // Confirm Breadcrumbs, Header API pill & disabled project-scoped sidebar items
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb).toContainText("Workspace");
  await expect(breadcrumb).toContainText("Overview");
  await expect(page.getByText("API & DB ready", { exact: true })).toBeVisible();
  await expect(page.getByText("Datasets").first()).toBeVisible();

  const lightShot = maybeScreenshotPath("desktop-light-dashboard");
  if (lightShot) {
    await page.screenshot({ path: lightShot, fullPage: true });
  }

  // 2. Dark Theme toggle
  await page.getByRole("button", { name: /Switch to dark theme/i }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  const darkShot = maybeScreenshotPath("desktop-dark-dashboard");
  if (darkShot) {
    await page.screenshot({ path: darkShot, fullPage: true });
  }

  // Switch back to light before collapse test or keep verifying
  await page.getByRole("button", { name: /Switch to light theme/i }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

  // 3. Collapsible desktop sidebar
  const sidebar = page.getByRole("complementary", {
    name: "Workspace sidebar",
  });
  await expect(sidebar).toHaveAttribute("data-collapsed", "false");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");

  const collapsedShot = maybeScreenshotPath("desktop-collapsed-sidebar");
  if (collapsedShot) {
    await page.screenshot({ path: collapsedShot, fullPage: true });
  }

  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "false");

  // 4. Client navigation across /projects and /settings without duplicating /ready calls
  const countBeforeNav = readyRequests;
  await sidebar.getByRole("link", { name: /Projects/i }).click();
  await expect(
    page.getByRole("heading", { name: "Projects", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(breadcrumb).toContainText("Projects");

  await sidebar.getByRole("link", { name: /Settings/i }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(breadcrumb).toContainText("Settings");

  // Switch theme from Settings ThemeModeSelector
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.getByRole("button", { name: "Light", exact: true }).click();
  const preference = page.getByLabel(
    "Start with the desktop sidebar collapsed",
  );
  await preference.check();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await preference.uncheck();
  await expect(sidebar).toHaveAttribute("data-collapsed", "false");

  await sidebar.getByRole("link", { name: /Overview/i }).click();
  await expect(
    page.getByRole("heading", { name: "Workspace Overview" }),
  ).toBeVisible();
  expect(readyRequests).toBe(countBeforeNav);

  // 5. Responsive width verification (1920, 1024, 768, 375)
  for (const width of [1920, 1440, 1024, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, `Horizontal overflow detected at ${width}px`).toBe(false);
  }

  // 6. Mobile 375px drawer navigation & Escape handling
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("button", { name: "Open workspace navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Workspace navigation" });
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveCSS("opacity", "1");

  const mobileShot = maybeScreenshotPath("mobile-navigation-drawer");
  if (mobileShot) {
    await page.screenshot({ path: mobileShot, fullPage: false });
  }

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
