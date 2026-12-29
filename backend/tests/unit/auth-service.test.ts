import { describe, expect, it, vi } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { mapAuthError } from "@/lib/auth/auth-errors";
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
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
      options: { data: { display_name: "User" } },
    });
  });

  it("reports email confirmation required when no session is returned", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { ...authUser, email_confirmed_at: null }, session: null },
      error: null,
    });
    const result = await registerUser(fakeAuthClient({ signUp }), {
      email: "user@example.com",
      password: "password-123",
    });
    expect(result.sessionEstablished).toBe(false);
    expect(result.requiresEmailConfirmation).toBe(true);
    expect(result.user?.emailConfirmed).toBe(false);
  });

  it("throws a mapped error when registration fails", async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: "user_already_exists", status: 422 },
    });
    await expect(
      registerUser(fakeAuthClient({ signUp }), {
        email: "user@example.com",
        password: "password-123",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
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
