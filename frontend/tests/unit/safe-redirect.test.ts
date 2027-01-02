import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeNextPath } from "../../src/lib/navigation/safe-redirect";

const FALLBACK = "/dashboard";

test("accepts same-origin absolute paths", () => {
  assert.equal(sanitizeNextPath("/dashboard"), "/dashboard");
  assert.equal(sanitizeNextPath("/projects/123/idea"), "/projects/123/idea");
  assert.equal(sanitizeNextPath("/projects/123?tab=references#top"), "/projects/123?tab=references#top");
  assert.equal(sanitizeNextPath("/settings?tab=privacy"), "/settings?tab=privacy");
});

test("rejects open-redirect payloads", () => {
  for (const payload of [
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/%5Cevil.com",
    "/%5cevil.com",
    "/%2F%2Fevil.com",
    "/%2f/evil.com",
    "https://evil.com",
    "http://evil.com",
    "javascript:alert(1)",
    "data:text/html,hi",
    "evil.com",
    "//evil.com/path",
    " /dashboard",
    "/dashboard\r\nLocation: https://evil.com",
    "/dashboard\u0000",
  ]) {
    assert.equal(sanitizeNextPath(payload), FALLBACK, `payload ${JSON.stringify(payload)}`);
  }
});

test("rejects empty, null and non-string values", () => {
  assert.equal(sanitizeNextPath(null), FALLBACK);
  assert.equal(sanitizeNextPath(undefined), FALLBACK);
  assert.equal(sanitizeNextPath(""), FALLBACK);
  // @ts-expect-error runtime guard
  assert.equal(sanitizeNextPath(123), FALLBACK);
});

test("rejects auth routes to avoid redirect loops", () => {
  assert.equal(sanitizeNextPath("/sign-in"), FALLBACK);
  assert.equal(sanitizeNextPath("/sign-in?next=/dashboard"), FALLBACK);
  assert.equal(sanitizeNextPath("/sign-up"), FALLBACK);
  assert.equal(sanitizeNextPath("/sign-up/step-2"), FALLBACK);
  assert.equal(sanitizeNextPath("/forgot-password"), FALLBACK);
  assert.equal(sanitizeNextPath("/auth/confirm?token_hash=x"), FALLBACK);
  // Sibling paths that merely share a prefix are still allowed.
  assert.equal(sanitizeNextPath("/sign-inbox"), "/sign-inbox");
});

test("supports a custom fallback", () => {
  assert.equal(sanitizeNextPath("//evil.com", "/projects"), "/projects");
});
