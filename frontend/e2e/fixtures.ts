import { test as base, expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { createAccount, type TestAccount } from "./helpers";

/**
 * Worker-scoped backend account.
 *
 * One account per Playwright worker keeps auth calls inside the backend's
 * per-IP and per-account rate limits (login/register share a 300/15min IP
 * ceiling and a 10/15min per-account bucket). Every test in the worker reuses
 * the same signed-in account and creates its own projects through the API.
 */
export interface WorkerAccount {
  account: TestAccount;
  /** API request context already authenticated as the account. */
  api: APIRequestContext;
}

type Fixtures = {
  workerAccount: WorkerAccount;
  /** Browser context pre-authenticated as the worker account. */
  authedContext: BrowserContext;
  /** Page in the pre-authenticated context. */
  authedPage: Page;
};

export const test = base.extend<Fixtures, { _workerAccount: WorkerAccount }>({
  _workerAccount: [
    async ({ playwright }, provide) => {
      const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
      const api = await playwright.request.newContext({ baseURL });
      const account = await createAccount(api, { prefix: "worker" });
      await provide({ account, api });
      await api.dispose();
    },
    { scope: "worker" },
  ],
  workerAccount: async ({ _workerAccount }, provide) => {
    await provide(_workerAccount);
  },
  authedContext: async ({ browser, contextOptions, workerAccount }, provide) => {
    // Copy the signed-in cookies from the worker API context into a fresh
    // browser context so the app sees the same backend session.
    const context = await browser.newContext(contextOptions);
    const state = await workerAccount.api.storageState();
    await context.addCookies(state.cookies);
    await provide(context);
    await context.close();
  },
  authedPage: async ({ authedContext }, provide) => {
    const page = await authedContext.newPage();
    await provide(page);
  },
});

export { expect };
export type { TestAccount };
