import { describe, expect, it } from "vitest";
import {
  getClientIp,
  hashRateLimitSubject,
} from "@/lib/security/rate-limit";

describe("HTTP rate limit helpers", () => {
  it("derives stable, domain-separated SHA-256 hex subjects", () => {
    const a = hashRateLimitSubject("auth-account", "login", "user@example.test");
    const b = hashRateLimitSubject("auth-account", "login", "user@example.test");
    const c = hashRateLimitSubject("auth-account", "register", "user@example.test");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    // The raw input never appears in the digest.
    expect(a).not.toContain("user@example.test");
  });

  it("resolves the left-most client IP from proxy headers", () => {
    const request = (headers: Record<string, string>) =>
      new Request("http://localhost/api/auth/login", { headers });
    expect(getClientIp(request({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(getClientIp(request({ "x-forwarded-for": "::ffff:192.0.2.5" }))).toBe("192.0.2.5");
    expect(getClientIp(request({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(getClientIp(request({}))).toBe("unknown");
  });
});
