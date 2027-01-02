import { expect, test, type Page } from "@playwright/test";
import { collectErrors, settle } from "./helpers";
import { test as workerTest } from "./fixtures";

/** Unique name per test so parallel tests never collide. */
function uniq(label: string): string {
  return `${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Creates a project + idea directly through the BFF API for the signed-in user. */
async function createProjectViaApi(page: Page, name: string): Promise<string> {
  const res = await page.request.post("/api/backend/projects", {
    data: { name, description: "A low-cost solar dryer for home-based snack makers." },
  });
  expect(res.status()).toBe(201);
  const id = ((await res.json()) as { data: { id: string } }).data.id;
  const idea = await page.request.post(`/api/backend/projects/${id}/ideas`, {
    data: {
      title: name,
      rawIdea: "A solar dryer that keeps snacks dry during the rainy season without electricity.",
      problemDescription: "Home-based snack makers lose stock to mould during the rainy season.",
      targetUsers: "Home-based snack makers in villages",
    },
  });
  expect(idea.status()).toBe(201);
  return id;
}

/** Resolves the primary idea id of a project through the BFF. */
async function ideaIdFor(page: Page, projectId: string): Promise<string> {
  const res = await page.request.get(`/api/backend/projects/${projectId}/ideas?pageSize=5`);
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { data: Array<{ id: string }> };
  expect(body.data.length).toBeGreaterThan(0);
  return body.data[0].id;
}

/* ------------------------------------------------------------------ */
/* Authentication (anonymous browser contexts)                         */
/* ------------------------------------------------------------------ */

test.describe("authentication", () => {
  test("sign up with an adult account → dashboard → sign out → protected route redirects", async ({ page }) => {
    const errors = collectErrors(page);
    const email = `signup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@karsavena.test`;
    await page.goto("/sign-up");
    await page.getByLabel(/^Your name/).fill("Ayu Test");
    await page.getByLabel(/^Email address/).fill(email);
    await page.getByLabel(/^Password/).fill("signup-password-123");
    await page.getByLabel(/^Confirm password/).fill("signup-password-123");
    await page.getByRole("radio", { name: "18 or older" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Adult account")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("checkbox", { name: /agree to the/i }).click();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: /Welcome back, Ayu/i })).toBeVisible();
    expect(errors).toEqual([]);

    await page.getByRole("button", { name: /Account menu for/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard/);
  });

  test("sign up with a minor account requires guardian consent", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel(/^Your name/).fill("Budi Test");
    await page.getByLabel(/^Email address/).fill(`minor-${Date.now()}@karsavena.test`);
    await page.getByLabel(/^Password/).fill("signup-password-123");
    await page.getByLabel(/^Confirm password/).fill("signup-password-123");
    await page.getByRole("radio", { name: "13–17" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Youth account")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Enter your parent or guardian's name.")).toBeVisible();
    await page.getByLabel(/Parent or guardian's name/).fill("Ibu Sari");
    await page.getByLabel(/Parent or guardian's email/).fill("sari@example.com");
    await page.getByRole("checkbox", { name: /parent or guardian agrees/i }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("checkbox", { name: /Let collaborators discover me/i })).toHaveCount(0);
    await page.getByRole("checkbox", { name: /agree to the/i }).click();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  });

  test("sign in with a wrong password shows an error and creates no session", async ({ page }) => {
    await page.goto("/sign-in");
    await page.locator('input[name="email"]').fill("nobody@karsavena.test");
    await page.locator('input[name="password"]').fill("wrong-password-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText(/incorrect|unavailable/i).first()).toBeVisible({ timeout: 10_000 });
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in/);
  });
});

/* ------------------------------------------------------------------ */
/* Signed-in workflows (worker account)                                */
/* ------------------------------------------------------------------ */

workerTest.describe("critical workflows", () => {
  workerTest("create a project via the UI, save a new idea version, and see AI-unavailable handled honestly", async ({ authedPage: page }) => {
    const errors = collectErrors(page);
    const name = uniq("Solar Dryer");
    await page.goto("/projects/new");
    await page.getByLabel("Project name").fill(name);
    await page.getByLabel("One-line summary").fill("A low-cost solar dryer for home-based snack makers.");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your initial idea").fill("A solar dryer that keeps snacks dry during the rainy season without electricity.");
    await page.getByLabel("The problem being addressed").fill("Home-based snack makers lose stock to mould during the rainy season.");
    await page.getByLabel("Intended users").fill("Home-based snack makers in villages");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/, { timeout: 20_000 });
    const path = new URL(page.url()).pathname;
    await settle(page);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

    // Idea Intelligence: save a new version.
    await page.goto(`${path}/idea`);
    await settle(page);
    const rawIdea = page.locator("textarea").first();
    await rawIdea.fill((await rawIdea.inputValue()) + " Works with a small fan.");
    await page.getByRole("button", { name: "Save as new version" }).click();
    await expect(page.getByText(/Saved as idea v2/i).first()).toBeVisible({ timeout: 15_000 });

    // AI analysis without provider credentials returns 502 AI_UNAVAILABLE, shown as an error.
    await page.getByRole("button", { name: "Analyze idea" }).click();
    await expect(page.getByText("The analysis didn't finish")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Nothing in your idea was changed/i)).toBeVisible();
    // The deliberate AI_UNAVAILABLE response logs a browser network error; nothing else should.
    expect(errors.filter((e) => !/status of 502/.test(e))).toEqual([]);
  });

  workerTest("update and delete a project from the workspace menu", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Edit Me"));
    await page.goto(`/projects/${id}`);
    await settle(page);
    await page.getByRole("button", { name: "Project options" }).click();
    await page.getByRole("menuitem", { name: "Edit project details" }).click();
    await page.getByLabel("Project name").fill("Renamed Project");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Renamed Project" })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Renamed Project" })).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Project options" }).click();
    await page.getByRole("menuitem", { name: "Delete project" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Delete project" }).click();
    await expect(page).toHaveURL(/\/projects$/, { timeout: 15_000 });
  });

  workerTest("references: add a reference, open it, and see element extraction fail honestly when AI is unavailable", async ({ authedPage: page }) => {
    const errors = collectErrors(page);
    const id = await createProjectViaApi(page, uniq("Refs"));
    await page.goto(`/projects/${id}/references`);
    await settle(page);
    await page.getByRole("button", { name: "Add reference" }).first().click();
    await page.getByLabel("Title").fill("Traditional evaporative cooler");
    await page.getByLabel("Description").fill("Nested clay pots with wet sand between them cool water by evaporation.");
    await page.getByLabel("Name of publication or site").fill("Field notes");
    await page.getByRole("button", { name: "Add reference" }).last().click();
    await expect(page.getByText(/Reference .* added/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Traditional evaporative cooler" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Extract with AI" }).first().click();
    await expect(page.getByText("Extraction didn't finish")).toBeVisible({ timeout: 15_000 });
    expect(errors.filter((e) => !/status of 502/.test(e))).toEqual([]);
  });

  workerTest("studio: create a concept, record a decision, and create a branch", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Studio"));
    await page.goto(`/projects/${id}/studio`);
    await settle(page);
    await page.getByRole("button", { name: "Create the first concept" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('input[name="title"]').fill("Vented cassette cooler");
    await dialog.locator('textarea[name="summary"]').fill("A cooler with vented clay cassettes that keeps drinks cool.");
    await dialog.getByRole("button", { name: "Create concept" }).click();
    await expect(page.getByRole("heading", { name: "Vented cassette cooler" }).first()).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "Record decision" }).click();
    const decision = page.getByRole("dialog");
    await decision.getByLabel(/Why\?/).fill("Field notes show vendors accept the short morning step.");
    await decision.getByRole("button", { name: "Record decision" }).last().click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({ timeout: 15_000 });
    await expect(decision).toHaveCount(0);

    await page.getByRole("button", { name: "Branch", exact: true }).click();
    const branch = page.getByRole("dialog");
    await branch.getByLabel("Branch name").fill("solar-assisted");
    await branch.getByRole("button", { name: "Create branch" }).click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/solar-assisted/).first()).toBeVisible({ timeout: 15_000 });
  });

  workerTest("evaluation: record an assessment for a concept", async ({ authedPage: page }) => {
    const errors = collectErrors(page);
    const id = await createProjectViaApi(page, uniq("Eval"));
    const concept = await page.request.post(`/api/backend/ideas/${await ideaIdFor(page, id)}/concepts`, {
      data: {
        title: "Vented cassette cooler",
        description: "A cooler with vented clay cassettes.",
        differences: "Vented lids.",
        benefits: "Cooler air.",
        limitations: "Fragile clay.",
        nextSteps: "Prototype.",
      },
    });
    expect(concept.status()).toBe(201);

    await page.goto(`/projects/${id}/evaluation`);
    await settle(page);
    await page.getByRole("button", { name: "Assess" }).first().click();
    await page.getByRole("radio", { name: "Strong" }).click();
    await page.getByLabel("Notes").fill("The test met the target in shade and vendors accepted the routine.");
    await page.getByRole("button", { name: "Save assessment" }).click();
    await expect(page.getByText(/Feasibility assessed as Strong/i).first()).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  workerTest("testing: record measured evidence and see it in the library", async ({ authedPage: page }) => {
    const errors = collectErrors(page);
    const id = await createProjectViaApi(page, uniq("Testing"));
    await page.goto(`/projects/${id}/testing`);
    await settle(page);
    await page.getByRole("button", { name: "Record evidence" }).first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Title").fill("Cassette test run 2");
    await sheet.getByLabel("What was measured").fill("Temperature below air after 4 h");
    await sheet.getByLabel(/^Value/).fill("7.1");
    await sheet.getByLabel(/^Unit/).fill("°C");
    await sheet.getByLabel("Sample size").fill("2");
    await sheet.getByLabel("Where the measurement comes from").fill("Thermometer log");
    await sheet.getByLabel("Summary").fill("Second run confirmed the first result within one degree.");
    await sheet.getByRole("button", { name: "Record evidence", exact: true }).click();
    await expect(page.getByText("Cassette test run 2").first()).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  workerTest("blueprint: generate an immutable snapshot version and export Markdown", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Blueprint"));
    await page.goto(`/projects/${id}/blueprint`);
    await settle(page);
    await page.getByRole("button", { name: "Generate new version" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Generate version" }).click();
    await expect(page.getByText(/Blueprint version 1 generated/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Versions are immutable snapshots").first()).toBeVisible();

    await page.getByRole("button", { name: "Export" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download .md" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.md$/);
  });

  workerTest("team: add an existing account by user id", async ({ authedPage: page, playwright }) => {
    const id = await createProjectViaApi(page, uniq("Team"));
    // Register a second account via a separate API context so the browser stays signed in as the owner.
    const otherEmail = `member-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@karsavena.test`;
    const other = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
    const reg = await other.post("/api/backend/auth/register", {
      data: { email: otherEmail, password: "member-password-123", displayName: "Member One" },
      headers: { "X-Forwarded-For": "198.51.100.77" },
    });
    expect(reg.status()).toBe(201);
    const otherId = ((await reg.json()) as { data: { user: { id: string } } }).data.user.id;
    await other.dispose();

    await page.goto(`/projects/${id}/team`);
    await settle(page);
    await page.getByRole("button", { name: "Add member" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("User ID").fill(otherId);
    await dialog.getByRole("button", { name: "Add member" }).click();
    await expect(page.getByText("Member One").first()).toBeVisible({ timeout: 15_000 });
  });

  workerTest("assistant: asking a question without AI credentials reports the failure and changes nothing", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Assistant"));
    await page.goto(`/projects/${id}`);
    await settle(page);
    await page.getByRole("button", { name: "Ask assistant" }).click();
    await page.getByLabel("Ask the project assistant").fill("Summarize the project");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Something went wrong|AI model is not configured/i).first()).toBeVisible({ timeout: 15_000 });
  });

  workerTest("session persists across a reload and business data is not stored in localStorage", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Persist"));
    await page.goto(`/projects/${id}`);
    await settle(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.reload();
    await settle(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page).not.toHaveURL(/\/sign-in/);
    const stored = await page.evaluate(() => Object.keys(localStorage));
    // Only device preferences and the theme may be stored — never project data.
    expect(stored).not.toContain("karsavena:v1");
    for (const key of stored) expect(key.startsWith("karsavena:") || key === "karsavena-theme").toBe(true);
  });

  workerTest("a project owned by another account is not visible (404, no leak)", async ({ authedPage: page, playwright }) => {
    const other = await playwright.request.newContext({ baseURL: "http://localhost:3000" });
    const email = `other-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@karsavena.test`;
    const reg = await other.post("/api/backend/auth/register", {
      data: { email, password: "other-password-123", displayName: "Other Owner" },
      headers: { "X-Forwarded-For": "203.0.113.55" },
    });
    expect(reg.status()).toBe(201);
    const p = await other.post("/api/backend/projects", { data: { name: "Private Project" } });
    expect(p.status()).toBe(201);
    const foreignId = ((await p.json()) as { data: { id: string } }).data.id;
    await other.dispose();

    await page.goto(`/projects/${foreignId}`);
    await settle(page);
    await expect(page.getByText("Private Project")).toHaveCount(0);
    await expect(page.getByText("This project isn't available")).toBeVisible();
  });

  workerTest("theme: switch to dark, persists across reload", async ({ authedPage: page }) => {
    await page.goto("/settings");
    await settle(page);
    await page.getByRole("radio", { name: /Dark/ }).first().click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
    await page.reload();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
    const stored = await page.evaluate(() => localStorage.getItem("karsavena-theme"));
    expect(stored).toBe("dark");
    await page.getByRole("radio", { name: /Light/ }).first().click();
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(false);
  });

  workerTest("role preview: as Viewer, editing is disabled across the workspace", async ({ authedPage: page }) => {
    const id = await createProjectViaApi(page, uniq("Roles"));
    const concept = await page.request.post(`/api/backend/ideas/${await ideaIdFor(page, id)}/concepts`, {
      data: { title: "Vented cassette cooler", description: "A cooler with vented clay cassettes.", differences: "Vented.", benefits: "Cooler.", limitations: "Fragile.", nextSteps: "Prototype." },
    });
    expect(concept.status()).toBe(201);
    await page.goto(`/projects/${id}/team?tab=permissions`);
    await settle(page);
    await page.getByLabel("View this project as").click();
    await page.getByRole("option", { name: /Viewer/ }).click();
    await expect(page.getByText(/Previewing this project as a/i)).toBeVisible();
    await page.getByRole("link", { name: "Innovation Studio" }).click();
    await expect(page).toHaveURL(/\/studio/);
    await expect(page.getByText("Read-only view")).toBeVisible();
  });

  workerTest("community: the local demo is clearly labelled and sample content is present", async ({ authedPage: page }) => {
    await page.goto("/community");
    await settle(page);
    await expect(page.getByText(/Community is a local demo/i)).toBeVisible();
    await page.goto("/community/sample-entry-garden");
    await settle(page);
    await expect(page.getByRole("heading", { name: "Rain-fed classroom garden kit" })).toBeVisible();
  });

  workerTest("mobile navigation and command search (Ctrl+K)", async ({ authedPage: page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    await settle(page);
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("dialog").getByRole("link", { name: "Community" }).click();
    await expect(page).toHaveURL(/\/community/);
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder(/Search projects, concepts/i)).toBeVisible();
  });
});

/* ------------------------------------------------------------------ */
/* Local-only surfaces (UI only)                                       */
/* ------------------------------------------------------------------ */

test.describe("auth options (connected app)", () => {
  test("only email and password sign-in is offered — no social provider buttons", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue with/ })).toHaveCount(0);
    // Password recovery is reachable from sign-in and has a working request form.
    await page.getByTestId("forgot-password-link").click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await expect(page.getByLabel("Email address").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  });

  test("forgot password answers uniformly for unknown emails and shows the generic message", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email address").fill(`unknown-${Date.now()}@karsavena.test`);
    await page.getByRole("button", { name: "Send reset link" }).click();
    // Anti-enumeration: the same generic confirmation is shown for any email.
    await expect(page.getByText(/If an account exists for that email/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/do not have an account|not registered|no account/i)).toHaveCount(0);
  });

  test("emailed confirmation link with an invalid token shows a generic error", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=not-a-real-token&type=signup");
    await expect(page.getByText("This link is no longer valid").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("link", { name: "Go to sign in" })).toBeVisible();
  });

  test("password reset page without a recovery session shows the generic invalid state", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByText("This reset link is no longer valid").first()).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("language (English / Indonesia, cookie, no routing)", () => {
  test("switching to Indonesia updates <html lang> and page text, and persists across reload", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("From Raw Ideas");
    await page.getByRole("button", { name: /Language: English/ }).click();
    await page.getByRole("menuitemradio", { name: "Indonesia" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Dari Ide Mentah");
    expect(new URL(page.url()).pathname).toBe("/");
    const cookie = (await page.context().cookies()).find((c) => c.name === "karsavena-locale");
    expect(cookie?.value).toBe("id");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "id");
    expect(errors).toEqual([]);
  });

  test("sign-in page in Indonesia shows translated labels", async ({ page }) => {
    await page.context().addCookies([{ name: "karsavena-locale", value: "id", url: "http://localhost:3000" }]);
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Masuk ke KARSAVENA" })).toBeVisible();
    await expect(page.getByLabel("Alamat email")).toBeVisible();
  });
});
