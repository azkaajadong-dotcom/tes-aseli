import { describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { mapAuthError } from "@/lib/auth/auth-errors";
import {
  confirmEmailLink,
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  requestPasswordReset,
  resendConfirmationEmail,
  updateOwnPassword,
} from "@/services/auth.service";
import { updateOwnProfile } from "@/services/profile.service";

function fakeAuthClient(auth: Record<string, unknown>): AppSupabaseClient {
  return { auth } as unknown as AppSupabaseClient;
}

const authUser = {
  id: "user-1",
  email: "user@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-01T00:00:00Z",
};

describe("auth error mapping", () => {
  it("maps provider error codes to safe app errors", () => {
    expect(mapAuthError({ code: "invalid_credentials" }, "login").code).toBe("UNAUTHENTICATED");
    expect(mapAuthError({ code: "email_not_confirmed" }, "login").code).toBe("FORBIDDEN");
    expect(mapAuthError({ code: "user_already_exists" }, "register").code).toBe("CONFLICT");
    expect(mapAuthError({ code: "weak_password" }, "register").code).toBe("VALIDATION_ERROR");
    expect(mapAuthError({ code: "over_request_rate_limit" }, "login").code).toBe("RATE_LIMITED");
    expect(mapAuthError({ code: "signup_disabled" }, "register").code).toBe("FORBIDDEN");
  });

  it("maps unknown provider errors to AUTH_UNAVAILABLE without leaking details", () => {
    const error = mapAuthError(new Error("socket hang up"), "login");
    expect(error.code).toBe("AUTH_UNAVAILABLE");
    expect(error.message).not.toContain("socket");
  });
});

describe("auth service", () => {
  it("registers and reports an established session when confirmation is off", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: authUser, session: { access_token: "x" } },
      error: null,
    });
    const result = await registerUser(fakeAuthClient({ signUp }), {
      email: "user@example.com",
      password: "password-123",
      displayName: "User",
    });
    expect(result.sessionEstablished).toBe(true);
    expect(result.requiresEmailConfirmation).toBe(false);
    expect(result.user?.email).toBe("user@example.com");
    expect(signUp).toHaveBeenCalledWith({
      email: "user@example.com",
      password: "password-123",
      options: {
        data: { display_name: "User" },
        emailRedirectTo: expect.stringMatching(/\/auth\/confirm$/),
      },
    });
  });

  it("reports email confirmation required with a uniform, enumeration-safe result", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { ...authUser, email_confirmed_at: null }, session: null },
      error: null,
    });
    const fresh = await registerUser(fakeAuthClient({ signUp }), {
      email: "user@example.com",
      password: "password-123",
    });
    // No user id / createdAt / emailConfirmed leaks for an unconfirmed signup.
    expect(fresh).toEqual({
      user: null,
      requiresEmailConfirmation: true,
      sessionEstablished: false,
    });

    // GoTrue's obfuscated user (existing email, confirmation on) looks identical.
    signUp.mockResolvedValue({
      data: { user: { ...authUser, identities: [] }, session: null },
      error: null,
    });
    const existing = await registerUser(fakeAuthClient({ signUp }), {
      email: "user@example.com",
      password: "password-123",
    });
    expect(existing).toEqual(fresh);
  });

  it("answers an existing-account error exactly like a fresh confirmation-required signup", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "user_already_exists", status: 422 },
    });
    const result = await registerUser(fakeAuthClient({ signUp }), {
      email: "user@example.com",
      password: "password-123",
    });
    expect(result).toEqual({
      user: null,
      requiresEmailConfirmation: true,
      sessionEstablished: false,
    });
  });

  it("passes the age group and guardian summary to signUp metadata (never the guardian email)", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: authUser, session: { access_token: "x" } },
      error: null,
    });
    await registerUser(fakeAuthClient({ signUp }), {
      email: "minor@example.com",
      password: "password-123",
      ageGroup: "13-17",
      guardianConsent: {
        guardianName: "Ibu Sari",
        guardianEmail: "sari@example.com",
        consent: true,
      },
    });
    const arg = signUp.mock.calls[0]![0] as { options: { data: Record<string, string> } };
    expect(arg.options.data).toEqual({
      age_group: "13-17",
      guardian_name: "Ibu Sari",
    });
    expect(JSON.stringify(arg)).not.toContain("sari@example.com");
  });

  it("still throws mapped errors for rate-limited or disabled registration", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "over_request_rate_limit", status: 429 },
    });
    await expect(
      registerUser(fakeAuthClient({ signUp }), {
        email: "user@example.com",
        password: "password-123",
      }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
  });

  it("logs in and maps invalid credentials to 401", async () => {
    const ok = fakeAuthClient({
      signInWithPassword: vi
        .fn()
        .mockResolvedValue({ data: { user: authUser }, error: null }),
    });
    const user = await loginUser(ok, { email: "user@example.com", password: "pw" });
    expect(user.id).toBe("user-1");

    const bad = fakeAuthClient({
      signInWithPassword: vi.fn().mockResolvedValue({
        data: { user: null },
        error: { code: "invalid_credentials", status: 400 },
      }),
    });
    await expect(
      loginUser(bad, { email: "user@example.com", password: "pw" }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
  });

  it("logs out with local scope and is idempotent", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    await logoutUser(fakeAuthClient({ signOut }));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });

    const failing = fakeAuthClient({
      signOut: vi.fn().mockResolvedValue({ error: { code: "unexpected_failure" } }),
    });
    await expect(logoutUser(failing)).rejects.toMatchObject({ code: "AUTH_UNAVAILABLE" });
  });

  it("returns the current user with profile from the profiles table", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: "user-1",
        display_name: "User",
        avatar_url: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
      error: null,
    });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const result = await getCurrentUser(
      { from } as unknown as AppSupabaseClient,
      authUser as never,
    );
    expect(result.user.id).toBe("user-1");
    expect(result.profile?.displayName).toBe("User");
    expect(from).toHaveBeenCalledWith("profiles");
  });
});

describe("profile service", () => {
  it("updates only the authenticated user's own profile row", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: "user-1",
        display_name: "New",
        avatar_url: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-02T00:00:00Z",
      },
      error: null,
    });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ update });

    const profile = await updateOwnProfile(
      { from } as unknown as AppSupabaseClient,
      authUser as never,
      { displayName: "New" },
    );
    expect(profile.displayName).toBe("New");
    expect(update).toHaveBeenCalledWith({ display_name: "New" });
    expect(eq).toHaveBeenCalledWith("id", "user-1");
  });
});

describe("auth recovery service", () => {
  it("confirms a signup link via code exchange and routes to the dashboard", async () => {
    const exchangeCodeForSession = vi.fn().mockResolvedValue({
      data: { user: authUser, session: { access_token: "x" }, redirectType: null },
      error: null,
    });
    const result = await confirmEmailLink(fakeAuthClient({ exchangeCodeForSession }), {
      code: "pkce-code",
    });
    expect(exchangeCodeForSession).toHaveBeenCalledWith("pkce-code");
    expect(result.next).toBe("/dashboard");
    expect(result.recovery).toBe(false);
    expect(result.user.email).toBe("user@example.com");
  });

  it("routes a recovery code exchange (verifier /recovery) to the reset-password page", async () => {
    const exchangeCodeForSession = vi.fn().mockResolvedValue({
      data: { user: authUser, session: { access_token: "x" }, redirectType: "recovery" },
      error: null,
    });
    const result = await confirmEmailLink(fakeAuthClient({ exchangeCodeForSession }), {
      code: "recovery-code",
    });
    expect(result.next).toBe("/reset-password");
    expect(result.recovery).toBe(true);
  });

  it("confirms a cross-device token_hash link with verifyOtp", async () => {
    const verifyOtp = vi.fn().mockResolvedValue({
      data: { user: authUser, session: { access_token: "x" } },
      error: null,
    });
    const result = await confirmEmailLink(fakeAuthClient({ verifyOtp }), {
      token_hash: "hash-123",
      type: "recovery",
    });
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "hash-123", type: "recovery" });
    expect(result.next).toBe("/reset-password");
  });

  it("answers an expired or reused link with one generic error", async () => {
    const exchangeCodeForSession = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "flow_state_not_found", status: 400 },
    });
    await expect(
      confirmEmailLink(fakeAuthClient({ exchangeCodeForSession }), { code: "used" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    const verifyOtp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "otp_expired", status: 403 },
    });
    await expect(
      confirmEmailLink(fakeAuthClient({ verifyOtp }), { token_hash: "h", type: "signup" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("reports resend as a no-op success for unknown/confirmed emails but surfaces rate limits", async () => {
    const resend = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "user_not_found", status: 404 },
    });
    await expect(resendConfirmationEmail(fakeAuthClient({ resend }), "a@b.co")).resolves.toBeUndefined();
    expect(resend).toHaveBeenCalledWith(
      expect.objectContaining({ type: "signup", email: "a@b.co" }),
    );

    resend.mockResolvedValue({ data: null, error: { code: "over_email_send_rate_limit", status: 429 } });
    await expect(resendConfirmationEmail(fakeAuthClient({ resend }), "a@b.co")).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("requests a password reset with the reset redirect and never reveals unknown emails", async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "user_not_found", status: 404 },
    });
    await expect(
      requestPasswordReset(fakeAuthClient({ resetPasswordForEmail }), "nobody@example.com"),
    ).resolves.toBeUndefined();
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      "nobody@example.com",
      expect.objectContaining({ redirectTo: expect.stringMatching(/\/reset-password$/) }),
    );

    resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: { code: "over_request_rate_limit", status: 429 },
    });
    await expect(
      requestPasswordReset(fakeAuthClient({ resetPasswordForEmail }), "a@b.co"),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("updates the password then revokes every session", async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: { user: authUser }, error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    await updateOwnPassword(fakeAuthClient({ updateUser, signOut }), {
      password: "a-new-password-123",
    });
    expect(updateUser).toHaveBeenCalledWith({ password: "a-new-password-123" });
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });

    updateUser.mockResolvedValue({ data: { user: null }, error: { code: "weak_password", status: 422 } });
    await expect(
      updateOwnPassword(fakeAuthClient({ updateUser, signOut }), { password: "short" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
  });
});
