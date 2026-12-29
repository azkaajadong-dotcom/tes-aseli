import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { sessionCookieOptions } from "@/lib/supabase/cookie-options";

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
