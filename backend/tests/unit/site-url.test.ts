import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { EMAIL_CONFIRM_PATH, PASSWORD_RESET_PATH, getSiteOrigin, siteUrl } from "@/lib/auth/site-url";

describe("site origin for emailed links", () => {
  const original = { ...process.env };
  const set = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  beforeEach(() => {
    set("KARSAVENA_SITE_URL", undefined);
    set("NODE_ENV", "test");
  });
  afterEach(() => {
    process.env = { ...original };
  });

  it("uses KARSAVENA_SITE_URL when configured", () => {
    set("KARSAVENA_SITE_URL", "https://staging.karsavena.my.id/some/path");
    expect(getSiteOrigin()).toBe("https://staging.karsavena.my.id");
    expect(siteUrl(EMAIL_CONFIRM_PATH)).toBe("https://staging.karsavena.my.id/auth/confirm");
  });

  it("falls back to the local dev origin outside production", () => {
    expect(getSiteOrigin()).toBe("http://127.0.0.1:3000");
    expect(siteUrl(PASSWORD_RESET_PATH)).toBe("http://127.0.0.1:3000/reset-password");
  });

  it("falls back to the public production origin in production when unset (never throws)", () => {
    set("NODE_ENV", "production");
    expect(getSiteOrigin()).toBe("https://karsavena.my.id");
    expect(siteUrl(EMAIL_CONFIRM_PATH)).toBe("https://karsavena.my.id/auth/confirm");
  });

  it("ignores non-http(s) or malformed values and falls back", () => {
    set("KARSAVENA_SITE_URL", "javascript:alert(1)");
    expect(getSiteOrigin()).toBe("http://127.0.0.1:3000");
    set("KARSAVENA_SITE_URL", "not a url");
    expect(getSiteOrigin()).toBe("http://127.0.0.1:3000");
  });
});
