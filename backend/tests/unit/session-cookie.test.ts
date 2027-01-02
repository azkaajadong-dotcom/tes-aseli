import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  hardenAuthCookieOptions,
  isPkceVerifierCookieName,
  pkceVerifierMaxAgeSeconds,
  sessionCookieOptions,
} from "@/lib/supabase/cookie-options";

describe("session cookie options", () => {
  const original = { ...process.env };

  const setEnv = (key: string, value: string | undefined): void => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };

  beforeEach(() => {
    setEnv("SESSION_COOKIE_SECURE", undefined);
    setEnv("NODE_ENV", undefined);
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it("is HttpOnly + SameSite=Lax, path=/ always", () => {
    const opts = sessionCookieOptions();
    expect(opts.httpOnly).toBe(true);
    expect(opts.sameSite).toBe("lax");
    expect(opts.path).toBe("/");
  });

  it("sets Secure in production", () => {
    setEnv("NODE_ENV", "production");
    expect(sessionCookieOptions().secure).toBe(true);
  });

  it("omits Secure outside production (local http)", () => {
    setEnv("NODE_ENV", "development");
    expect(sessionCookieOptions().secure).toBe(false);
  });

  it("honours an explicit override (local production build over http)", () => {
    setEnv("NODE_ENV", "production");
    setEnv("SESSION_COOKIE_SECURE", "false");
    expect(sessionCookieOptions().secure).toBe(false);
    setEnv("SESSION_COOKIE_SECURE", "true");
    setEnv("NODE_ENV", "development");
    expect(sessionCookieOptions().secure).toBe(true);
  });
});

describe("PKCE verifier cookie lifetime", () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it("recognises the PKCE storage cookie keys", () => {
    expect(isPkceVerifierCookieName("sb-zhnhetggoqapmyogxloz-auth-token-code-verifier")).toBe(true);
    expect(isPkceVerifierCookieName("sb-ref-auth-token-code-verifier.0")).toBe(false);
    expect(isPkceVerifierCookieName("sb-ref-auth-token")).toBe(false);
  });

  it("clamps the library's 400-day verifier max age to 24 hours", () => {
    const libraryDefault = 400 * 24 * 60 * 60;
    const hardened = hardenAuthCookieOptions("sb-ref-auth-token-code-verifier", {
      maxAge: libraryDefault,
      path: "/",
      sameSite: "lax",
      httpOnly: false,
    });
    expect(hardened.maxAge).toBe(60 * 60 * 24);
    // Session hardening still applies on top of the library options.
    expect(hardened.httpOnly).toBe(true);
    expect(hardened.sameSite).toBe("lax");
  });

  it("leaves the session cookie max age and short verifier ages untouched", () => {
    const session = hardenAuthCookieOptions("sb-ref-auth-token", { maxAge: 400 * 24 * 60 * 60 });
    expect(session.maxAge).toBe(400 * 24 * 60 * 60);
    const shortVerifier = hardenAuthCookieOptions("sb-ref-auth-token-code-verifier", { maxAge: 300 });
    expect(shortVerifier.maxAge).toBe(300);
  });

  it("accepts a bounded override from the environment only", () => {
    process.env.PKCE_VERIFIER_MAX_AGE_SECONDS = "600";
    expect(pkceVerifierMaxAgeSeconds()).toBe(600);
    process.env.PKCE_VERIFIER_MAX_AGE_SECONDS = "999999999";
    expect(pkceVerifierMaxAgeSeconds()).toBe(60 * 60 * 24);
    process.env.PKCE_VERIFIER_MAX_AGE_SECONDS = "0";
    expect(pkceVerifierMaxAgeSeconds()).toBe(60 * 60 * 24);
  });
});
