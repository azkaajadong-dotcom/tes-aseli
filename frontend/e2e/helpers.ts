import { expect, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Backend-backed test fixtures.
 *
 * The app is connected to the real KARSAVENA backend through the BFF
 * (`/api/backend/*`). Tests create their own accounts through the public API so
 * each worker owns its data, and the browser context picks up the Supabase
 * session cookies from the API request context.
 *
 * Auth is rate-limited per IP (shared login+register ceiling) and per account.
 * The API request context sets X-Forwarded-For to documentation-range test IPs
 * (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) so repeated test runs stay
 * isolated from real clients and from each other.
 */

export interface TestAccount {
  email: string;
  password: string;
  name: string;
  /** User id (UUID) from the backend. */
  userId: string;
  /** Project created for this account (with an initial idea), unless withProject: false. */
  projectId: string;
}

/** Documentation-range test IPs so auth rate-limit buckets are isolated per account. */
export function randomTestIp(): string {
  const octet = (): number => 1 + Math.floor(Math.random() * 254);
  const blocks = ["192.0.2", "198.51.100", "203.0.113"];
  return `${blocks[Math.floor(Math.random() * blocks.length)]}.${octet()}.${octet()}`;
}

export function uniqueEmail(prefix = "e2e"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@karsavena.test`;
}

/**
 * Registers a fresh account through the BFF and (by default) creates a starter
 * project with an initial idea. Call once per worker/test file — not once per
 * test — to stay well inside the per-IP auth ceiling.
 */
export async function createAccount(
  request: APIRequestContext,
  options: { prefix?: string; projectName?: string; withProject?: boolean } = {},
): Promise<TestAccount> {
  const email = uniqueEmail(options.prefix);
  const password = "e2e-password-12345";
  const name = "E2E Tester";
  const reg = await request.post("/api/backend/auth/register", {
    data: { email, password, displayName: name },
    headers: { "X-Forwarded-For": randomTestIp() },
  });
  expect(reg.status(), `register ${email}: ${await reg.text()}`).toBe(201);
  const regBody = (await reg.json()) as { data: { user: { id: string }; sessionEstablished: boolean } };
  expect(regBody.data.sessionEstablished).toBe(true);

  let projectId = "";
  if (options.withProject !== false) {
    const project = await request.post("/api/backend/projects", {
      data: { name: options.projectName ?? "Solar Dryer", description: "A low-cost solar dryer for home-based snack makers." },
    });
    expect(project.status()).toBe(201);
    projectId = ((await project.json()) as { data: { id: string } }).data.id;
    const idea = await request.post(`/api/backend/projects/${projectId}/ideas`, {
      data: {
        title: options.projectName ?? "Solar Dryer",
        rawIdea: "A solar dryer that keeps snacks dry during the rainy season without electricity.",
        problemDescription: "Home-based snack makers lose stock to mould during the rainy season.",
        targetUsers: "Home-based snack makers in villages",
      },
    });
    expect(idea.status()).toBe(201);
  }

  return { email, password, name, userId: regBody.data.user.id, projectId };
}

/**
 * Signs the browser context in with an account created through the API. The
 * cookies live in the page's request context (shared with the browser context),
 * so the app sees the same Supabase session.
 */
export async function signInAccount(page: Page, account: TestAccount): Promise<void> {
  const res = await page.request.post("/api/backend/auth/login", {
    data: { email: account.email, password: account.password },
    headers: { "X-Forwarded-For": randomTestIp() },
  });
  expect(res.status(), `login ${account.email}: ${await res.text()}`).toBe(200);
  // BFF sets the non-sensitive session-hint cookie on a successful /auth/me.
  const me = await page.request.get("/api/backend/auth/me");
  expect(me.status()).toBe(200);
}

/**
 * Registers a fresh account and signs the browser in as it. Returns the account
 * (including the starter project id) so tests can navigate to the workspace.
 */
export async function seed(page: Page, options: { prefix?: string; projectName?: string } = {}): Promise<TestAccount> {
  const account = await createAccount(page.request, options);
  await signInAccount(page, account);
  return account;
}

export async function setTheme(page: Page, theme: "light" | "dark" | "system") {
  await page.addInitScript((t) => window.localStorage.setItem("karsavena-theme", t), theme);
}

/** Collects console errors and page errors for the lifetime of the page. */
export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Next dev-only HMR / devtools noise is not an app error.
    if (/\[HMR\]|Fast Refresh|webpack-hmr|turbopack-hmr/i.test(text)) return;
    errors.push(text.slice(0, 300));
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${String(err).slice(0, 300)}`));
  return errors;
}

export async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement;
    return Math.max(0, el.scrollWidth - window.innerWidth);
  });
}

/** Waits for the app shell skeleton to be replaced by content. */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), undefined, { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(300);
}
