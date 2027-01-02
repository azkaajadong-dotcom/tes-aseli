import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import {
  apiAvailable,
  cleanupUsers,
  CookieJar,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
} from "./api-harness";

/**
 * Auth recovery & profile-age integration coverage.
 *
 * Exercises the real built server against the local Supabase stack:
 *  - `/api/auth/resend` and `/api/auth/forgot-password` answer uniformly for
 *    known and unknown emails (anti-enumeration) and are rate-limited;
 *  - `/api/auth/confirm` rejects invalid / reused tokens with the generic 403;
 *  - `/api/auth/update-password` requires a verified session and revokes it;
 *  - ageGroup + guardian consent declared at sign-up persist on the profile
 *    and a recorded age group cannot be changed afterwards.
 *
 * Email delivery itself (SMTP / Mailpit) is a deployment concern; these tests
 * assert the API contract and the database persistence.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("Auth recovery & age groups (email confirmation flows)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const password = "karsavena-api-password-123";

  const api = <T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
  ) => client.api<T>(jar, method, path, body);

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer();
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Anti-enumeration: resend + forgot password                          */
  /* ------------------------------------------------------------------ */

  it("answers resend uniformly for a registered email and an unknown email", async () => {
    const known = await registerTestUser(client, "resend-known", createdEmails, password);
    const unknownEmail = `resend-unknown-${crypto.randomUUID()}@example.test`;
    createdEmails.push(unknownEmail);

    const knownRes = await api(new CookieJar(), "POST", "/api/auth/resend", { email: known.email });
    const unknownRes = await api(new CookieJar(), "POST", "/api/auth/resend", { email: unknownEmail });

    // Same status and identical body: the response cannot be used to probe accounts.
    expect(knownRes.status).toBe(202);
    expect(unknownRes.status).toBe(202);
    expect(knownRes.body).toEqual({ data: { ok: true } });
    expect(unknownRes.body).toEqual(knownRes.body);
  });

  it("answers forgot-password uniformly for a registered email and an unknown email", async () => {
    const known = await registerTestUser(client, "forgot-known", createdEmails, password);
    const unknownEmail = `forgot-unknown-${crypto.randomUUID()}@example.test`;
    createdEmails.push(unknownEmail);

    const knownRes = await api(new CookieJar(), "POST", "/api/auth/forgot-password", { email: known.email });
    const unknownRes = await api(new CookieJar(), "POST", "/api/auth/forgot-password", { email: unknownEmail });

    expect(knownRes.status).toBe(202);
    expect(unknownRes.status).toBe(202);
    expect(knownRes.body).toEqual({ data: { ok: true } });
    expect(unknownRes.body).toEqual(knownRes.body);
  });

  it("validates the email shape before hitting the provider", async () => {
    const invalid = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/forgot-password", {
      email: "not-an-email",
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });

  /* ------------------------------------------------------------------ */
  /* Confirm: invalid / reused tokens                                    */
  /* ------------------------------------------------------------------ */

  it("rejects an invalid confirmation token with the generic 403 error", async () => {
    const invalidHash = await api<{ error: { code: string; message: string } }>(
      new CookieJar(),
      "POST",
      "/api/auth/confirm",
      { token_hash: "not-a-real-token", type: "signup" },
    );
    expect(invalidHash.status).toBe(403);
    expect(invalidHash.body.error.code).toBe("FORBIDDEN");
    expect(invalidHash.body.error.message).toMatch(/invalid or has expired/i);

    const invalidCode = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/confirm", {
      code: "not-a-real-code",
    });
    expect(invalidCode.status).toBe(403);
    expect(invalidCode.body.error.code).toBe("FORBIDDEN");

    const missing = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/confirm", {});
    expect(missing.status).toBe(422);

    const missingType = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/confirm", {
      token_hash: "some-hash",
    });
    expect(missingType.status).toBe(422);
  });

  /* ------------------------------------------------------------------ */
  /* Update password                                                     */
  /* ------------------------------------------------------------------ */

  it("requires a verified session to change the password", async () => {
    const unauthenticated = await api<{ error: { code: string } }>(
      new CookieJar(),
      "POST",
      "/api/auth/update-password",
      { password: "a-new-password-12345" },
    );
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("changes the password for the signed-in user, revokes the session, and allows sign-in with the new password", async () => {
    const user = await registerTestUser(client, "update-pw", createdEmails, password);
    const newPassword = "a-brand-new-password-456";

    const changed = await api(user.jar, "POST", "/api/auth/update-password", { password: newPassword });
    expect(changed.status).toBe(204);

    // All sessions were revoked by the password change.
    expect((await api(user.jar, "GET", "/api/auth/me")).status).toBe(401);

    // The old password no longer works; the new one does.
    const oldLogin = await api(new CookieJar(), "POST", "/api/auth/login", { email: user.email, password });
    expect(oldLogin.status).toBe(401);
    const newLogin = await api(new CookieJar(), "POST", "/api/auth/login", { email: user.email, password: newPassword });
    expect(newLogin.status).toBe(200);
  });

  it("rejects a weak new password with 422", async () => {
    const user = await registerTestUser(client, "update-pw-weak", createdEmails, password);
    const weak = await api<{ error: { code: string } }>(user.jar, "POST", "/api/auth/update-password", {
      password: "short",
    });
    expect(weak.status).toBe(422);
    expect(weak.body.error.code).toBe("VALIDATION_ERROR");
  });

  /* ------------------------------------------------------------------ */
  /* Age group + guardian consent persistence                            */
  /* ------------------------------------------------------------------ */

  it("persists a declared adult age group on the profile", async () => {
    const jar = new CookieJar();
    const email = `age-adult-${crypto.randomUUID()}@example.test`;
    createdEmails.push(email);
    const reg = await api<{ data: { sessionEstablished: boolean; user: { id: string } } }>(
      jar,
      "POST",
      "/api/auth/register",
      { email, password, displayName: "Adult", ageGroup: "18-plus" },
    );
    expect(reg.status).toBe(201);
    expect(reg.body.data.sessionEstablished).toBe(true);

    const me = await api<{ data: { profile: { ageGroup: string | null; guardianConsent: unknown } } }>(
      jar,
      "GET",
      "/api/auth/me",
    );
    expect(me.status).toBe(200);
    expect(me.body.data.profile.ageGroup).toBe("18-plus");
    expect(me.body.data.profile.guardianConsent).toBeNull();
  });

  it("persists a minor age group and the guardian-consent summary (never the guardian email)", async () => {
    const jar = new CookieJar();
    const email = `age-minor-${crypto.randomUUID()}@example.test`;
    createdEmails.push(email);
    const reg = await api<{ data: { sessionEstablished: boolean; user: { id: string } } }>(
      jar,
      "POST",
      "/api/auth/register",
      {
        email,
        password,
        displayName: "Minor",
        ageGroup: "13-17",
        guardianConsent: { guardianName: "Ibu Sari", guardianEmail: "sari@example.test", consent: true },
      },
    );
    expect(reg.status).toBe(201);

    const me = await api<{
      data: { profile: { ageGroup: string | null; guardianConsent: { guardianName: string; confirmedAt: string } | null } };
    }>(jar, "GET", "/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.data.profile.ageGroup).toBe("13-17");
    expect(me.body.data.profile.guardianConsent?.guardianName).toBe("Ibu Sari");
    expect(me.body.data.profile.guardianConsent?.confirmedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // The guardian email address is never stored.
    expect(JSON.stringify(me.body)).not.toContain("sari@example.test");
    const stored = await admin.query("select guardian_consent from public.profiles where id = $1", [reg.body.data.user.id]);
    expect(JSON.stringify(stored.rows[0]?.guardian_consent)).not.toContain("sari@example.test");
  });

  it("requires guardian consent for minor groups and rejects consent for adults", async () => {
    const noConsent = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/register", {
      email: `age-minor-noconsent-${crypto.randomUUID()}@example.test`,
      password,
      ageGroup: "under-13",
    });
    expect(noConsent.status).toBe(422);

    const adultConsent = await api<{ error: { code: string } }>(new CookieJar(), "POST", "/api/auth/register", {
      email: `age-adult-consent-${crypto.randomUUID()}@example.test`,
      password,
      ageGroup: "18-plus",
      guardianConsent: { guardianName: "Ibu Sari", guardianEmail: "sari@example.test", consent: true },
    });
    expect(adultConsent.status).toBe(422);
  });

  it("refuses to change a recorded age group (no self-promotion to 18-plus)", async () => {
    const jar = new CookieJar();
    const email = `age-promote-${crypto.randomUUID()}@example.test`;
    createdEmails.push(email);
    const reg = await api<{ data: { user: { id: string } } }>(jar, "POST", "/api/auth/register", {
      email,
      password,
      displayName: "Teen",
      ageGroup: "13-17",
      guardianConsent: { guardianName: "Ibu Sari", guardianEmail: "sari@example.test", consent: true },
    });
    expect(reg.status).toBe(201);

    const promote = await api<{ error: { code: string } }>(jar, "PATCH", "/api/auth/profile", { ageGroup: "18-plus" });
    expect(promote.status).toBe(409);
    expect(promote.body.error.code).toBe("CONFLICT");

    const me = await api<{ data: { profile: { ageGroup: string } } }>(jar, "GET", "/api/auth/me");
    expect(me.body.data.profile.ageGroup).toBe("13-17");

    // The Data API cannot bypass it either: the database trigger rejects the
    // update regardless of role (service role bypasses RLS, not triggers).
    await expect(
      admin.query("update public.profiles set age_group = '18-plus' where id = $1", [reg.body.data.user.id]),
    ).rejects.toThrow(/age_group cannot be changed once recorded/);
  });

  it("allows a legacy account (no recorded age) to set its age group exactly once", async () => {
    const jar = new CookieJar();
    const email = `age-legacy-${crypto.randomUUID()}@example.test`;
    createdEmails.push(email);
    const reg = await api<{ data: { user: { id: string } } }>(jar, "POST", "/api/auth/register", {
      email,
      password,
      displayName: "Legacy",
    });
    expect(reg.status).toBe(201);
    // Simulate a pre-migration account: clear the recorded age group.
    await admin.query("update public.profiles set age_group = null, guardian_consent = null where id = $1", [
      reg.body.data.user.id,
    ]);

    const first = await api<{ data: { ageGroup: string } }>(jar, "PATCH", "/api/auth/profile", { ageGroup: "18-plus" });
    expect(first.status).toBe(200);
    expect(first.body.data.ageGroup).toBe("18-plus");

    const second = await api<{ error: { code: string } }>(jar, "PATCH", "/api/auth/profile", { ageGroup: "13-17" });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("CONFLICT");
  });
});

describe("Account deletion (P0-09)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];
  const password = "karsavena-api-password-123";

  const api = <T = unknown>(jar: CookieJar | null, method: string, path: string, body?: unknown) =>
    client.api<T>(jar, method, path, body);

  beforeAll(async () => {
    admin = await createAdminClient();
    // SERVICE_ROLE_KEY is provided by api-harness's base env.
    client = await startApiServer({
      SUPABASE_SERVICE_ROLE_KEY: localSupabaseServiceRoleKey(),
    });
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  function localSupabaseServiceRoleKey(): string {
    // Read the local stack's service role key the same way the harness does.
    // (Never logged; only passed into the child server environment.)
    try {
      const output = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      const line = output.split("\n").find((l: string) => l.startsWith("SERVICE_ROLE_KEY="));
      return line ? line.slice("SERVICE_ROLE_KEY=".length).replace(/^"|"$/g, "").trim() : "";
    } catch {
      return "";
    }
  }

  it("returns the deletion impact for the signed-in user (owned vs collaborative projects)", async () => {
    const owner = await registerTestUser(client, "del-impact-owner", createdEmails, password);
    const collaborator = await registerTestUser(client, "del-impact-collab", createdEmails, password);

    const pOwned = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Owned" });
    expect(pOwned.status).toBe(201);
    // the owner adds the collaborator (collaborative from the collaborator's side)
    const add = await api(owner.jar, "POST", `/api/projects/${pOwned.body.data.id}/members`, {
      userId: collaborator.id,
      role: "editor",
    });
    expect(add.status).toBe(201);

    const ownerImpact = await api<{ data: { ownedCount: number; collaborativeCount: number; ownedProjects: Array<{ name: string }> } }>(
      owner.jar,
      "GET",
      "/api/auth/deletion-impact",
    );
    expect(ownerImpact.status).toBe(200);
    expect(ownerImpact.body.data.ownedCount).toBe(1);
    expect(ownerImpact.body.data.ownedProjects[0]?.name).toBe("Owned");

    const collabImpact = await api<{ data: { ownedCount: number; collaborativeCount: number; collaborativeProjects: Array<{ name: string; role: string }> } }>(
      collaborator.jar,
      "GET",
      "/api/auth/deletion-impact",
    );
    expect(collabImpact.status).toBe(200);
    expect(collabImpact.body.data.ownedCount).toBe(0);
    expect(collabImpact.body.data.collaborativeCount).toBe(1);
    expect(collabImpact.body.data.collaborativeProjects[0]).toMatchObject({ name: "Owned", role: "editor" });

    // Unauthenticated access is rejected.
    expect((await api(new CookieJar(), "GET", "/api/auth/deletion-impact")).status).toBe(401);
  });

  it("requires the correct password and confirmation of owned projects, then deletes the account and cascades its data", async () => {
    const user = await registerTestUser(client, "del-owner", createdEmails, password);
    const project = await api<{ data: { id: string } }>(user.jar, "POST", "/api/projects", { name: "To be deleted" });
    expect(project.status).toBe(201);
    const pid = project.body.data.id;

    // Wrong password -> 401, account still present.
    const badPassword = await api<{ error: { code: string } }>(user.jar, "POST", "/api/auth/delete-account", {
      password: "wrong-password-123",
      confirmOwnedProjects: true,
    });
    expect(badPassword.status).toBe(401);
    expect(badPassword.body.error.code).toBe("UNAUTHENTICATED");
    expect((await api(user.jar, "GET", "/api/auth/me")).status).toBe(200);

    // Owned project without acknowledgement -> 409 conflict.
    const noAck = await api<{ error: { code: string } }>(user.jar, "POST", "/api/auth/delete-account", {
      password,
    });
    expect(noAck.status).toBe(409);
    expect(noAck.body.error.code).toBe("CONFLICT");

    // Confirmed -> 204, the account and owned project are gone.
    const deleted = await api(user.jar, "POST", "/api/auth/delete-account", {
      password,
      confirmOwnedProjects: true,
    });
    expect(deleted.status).toBe(204);

    // Session revoked (the auth user no longer exists).
    expect((await api(user.jar, "GET", "/api/auth/me")).status).toBe(401);
    const gone = await admin.query("select (select count(*) from auth.users where id = $1) u, (select count(*) from public.projects where id = $2) p", [user.id, pid]);
    expect(Number(gone.rows[0].u)).toBe(0);
    expect(Number(gone.rows[0].p)).toBe(0);
  });

  it("deleting a collaborator removes them from someone else's project without deleting it", async () => {
    const owner = await registerTestUser(client, "del-collab-owner", createdEmails, password);
    const collaborator = await registerTestUser(client, "del-collab-member", createdEmails, password);
    const project = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Team project" });
    const pid = project.body.data.id;
    expect((await api(owner.jar, "POST", `/api/projects/${pid}/members`, { userId: collaborator.id, role: "editor" })).status).toBe(201);

    // Collaborator owns nothing so no acknowledgement is needed.
    const deleted = await api(collaborator.jar, "POST", "/api/auth/delete-account", { password });
    expect(deleted.status).toBe(204);

    // The owner's project survives and no longer has the collaborator.
    const after = await api<{ data: { id: string } }>(owner.jar, "GET", `/api/projects/${pid}`);
    expect(after.status).toBe(200);
    const members = await api<{ data: Array<{ userId: string }> }>(owner.jar, "GET", `/api/projects/${pid}/members`);
    expect(members.body.data.some((m) => m.userId === collaborator.id)).toBe(false);
  });
});
