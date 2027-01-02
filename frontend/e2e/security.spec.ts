import { expect, test } from "@playwright/test";
import { createAccount } from "./helpers";

/**
 * Security regression coverage for the public site.
 *
 * - The removed `/dev/seed` helper (and its hardcoded test credentials) must
 *   never be reachable or shipped in the client bundle again.
 * - The `?next=` redirect after sign-in must stay on the same origin
 *   (open-redirect / backslash payloads fall back to /dashboard).
 */

test.describe("security regressions", () => {
  test("/dev/seed is removed and returns 404", async ({ request }) => {
    const res = await request.get("/dev/seed", { failOnStatusCode: false });
    expect(res.status()).toBe(404);
    const body = await res.text();
    expect(body).not.toContain('data-testid="seed-status"');
  });

  test("sign-in markup does not reference test accounts", async ({ page }) => {
    await page.goto("/sign-in");
    const html = await page.content();
    expect(html).not.toContain("e2e@karsavena.test");
    expect(html).not.toContain("e2e-password-123");
  });

  for (const payload of ["//evil.example", "/\\evil.example", "/%5Cevil.example", "https://evil.example"]) {
    test(`sign-in with next=${payload} stays on this origin`, async ({ page }) => {
      const account = await createAccount(page.request, { prefix: "redirect", withProject: false });
      await page.goto(`/sign-in?next=${encodeURIComponent(payload)}`);
      await page.locator('input[name="email"]').fill(account.email);
      await page.locator('input[name="password"]').fill(account.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      expect(new URL(page.url()).origin).toBe(new URL(test.info().project.use.baseURL ?? "http://localhost:3000").origin);
    });
  }

  test("account deletion: re-auth is required, then the account and owned projects are deleted", async ({ page }) => {
    const account = await createAccount(page.request, { prefix: "delete-account" });
    // Sign in through the browser so the settings UI sees the session.
    const login = await page.request.post("/api/backend/auth/login", {
      data: { email: account.email, password: account.password },
      headers: { "X-Forwarded-For": "203.0.113.77" },
    });
    expect(login.status()).toBe(200);
    await page.request.get("/api/backend/auth/me");

    await page.goto("/settings?tab=account");
    await page.getByTestId("open-delete-account").click();
    // The impact preview lists the owned project that will be deleted.
    await expect(page.getByText("Solar Dryer")).toBeVisible({ timeout: 15_000 });

    // Wrong password does not delete anything.
    await page.getByTestId("delete-account-password").fill("wrong-password-123");
    await page.getByTestId("delete-account-ack").check();
    await page.getByTestId("confirm-delete-account").click();
    await expect(page.getByText("The password is incorrect.")).toBeVisible({ timeout: 15_000 });
    const stillThere = await page.request.get("/api/backend/auth/me");
    expect(stillThere.status()).toBe(200);

    // Correct password + acknowledgement deletes the account and signs the browser out.
    await page.getByTestId("delete-account-password").fill(account.password);
    await page.getByTestId("confirm-delete-account").click();
    await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });
    const afterDelete = await page.request.get("/api/backend/auth/me");
    expect(afterDelete.status()).toBe(401);
    // The old credentials no longer work.
    const relogin = await page.request.post("/api/backend/auth/login", {
      data: { email: account.email, password: account.password },
      headers: { "X-Forwarded-For": "203.0.113.77" },
    });
    expect(relogin.status()).toBe(401);
  });
});
