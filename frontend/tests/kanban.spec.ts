import { expect, Page, test } from "@playwright/test";

const TEST_USER = `e2e_${Date.now()}`;
const TEST_PASS = "e2epassword1";

async function registerAndLogin(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /create one/i }).click();
  await page.getByLabel("Username").fill(TEST_USER);
  await page.getByLabel(/^password/i).fill(TEST_PASS);
  await page.getByLabel(/confirm password/i).fill(TEST_PASS);
  await page.getByRole("button", { name: /create account/i }).click();
  await expect(page.getByRole("heading", { name: /my boards/i })).toBeVisible();
}

async function createBoard(page: Page, title: string): Promise<void> {
  await page.getByRole("button", { name: /new board/i }).click();
  await page.getByPlaceholder(/e\.g\. q3 roadmap/i).fill(title);
  const dialog = page.getByRole("dialog", { name: /new board/i });
  await dialog.getByRole("button", { name: /create board/i }).click();
  await expect(page.locator('[data-testid^="column-"]').first()).toBeVisible();
}

test("registers a new user and sees the dashboard", async ({ page }) => {
  await registerAndLogin(page);
  await expect(page.getByRole("heading", { name: /my boards/i })).toBeVisible();
  await expect(page.getByText(/0 boards/i)).toBeVisible();
});

test("creates a board and sees the kanban view", async ({ page }) => {
  await registerAndLogin(page);
  await createBoard(page, "Sprint 1");
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(4);
  await expect(page.getByText("Sprint 1")).toBeVisible();
});

test("adds a card to a column", async ({ page }) => {
  await registerAndLogin(page);
  await createBoard(page, "Sprint 2");

  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText("Playwright card").first()).toBeVisible();
});

test("navigates back to dashboard from a board", async ({ page }) => {
  await registerAndLogin(page);
  await createBoard(page, "Sprint 3");
  await page.getByRole("button", { name: /back to boards/i }).click();
  await expect(page.getByRole("heading", { name: /my boards/i })).toBeVisible();
  await expect(page.getByText("Sprint 3")).toBeVisible();
});

test("reopens an existing board from the dashboard", async ({ page }) => {
  await registerAndLogin(page);
  await createBoard(page, "Persistent Board");
  await page.getByRole("button", { name: /back to boards/i }).click();
  await page.getByText("Persistent Board").click();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(4);
});

test("login persists across page reload", async ({ page }) => {
  await registerAndLogin(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: /my boards/i })).toBeVisible();
});

test("logout clears session and shows login form", async ({ page }) => {
  await registerAndLogin(page);
  await page.getByRole("button", { name: /log out/i }).click();
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
});
