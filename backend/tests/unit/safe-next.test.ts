import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/safe-next";

const FALLBACK = "/projects";

describe("backend safeNextPath (open-redirect guard)", () => {
  it("accepts same-origin absolute paths", () => {
    expect(safeNextPath("/projects")).toBe("/projects");
    expect(safeNextPath("/projects/123/ideas?tab=1#top")).toBe("/projects/123/ideas?tab=1#top");
  });

  it("rejects open-redirect payloads", () => {
    for (const payload of [
      "//evil.example",
      "///evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "/%5Cevil.example",
      "/%2F%2Fevil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      " /projects",
      "/projects\r\nLocation: https://evil.example",
    ]) {
      expect(safeNextPath(payload), JSON.stringify(payload)).toBe(FALLBACK);
    }
  });

  it("rejects null, empty and the login route itself", () => {
    expect(safeNextPath(null)).toBe(FALLBACK);
    expect(safeNextPath("")).toBe(FALLBACK);
    expect(safeNextPath("/login")).toBe(FALLBACK);
    expect(safeNextPath("/login?next=/projects")).toBe(FALLBACK);
    expect(safeNextPath("/login/step")).toBe(FALLBACK);
    expect(safeNextPath("/login-notes")).toBe("/login-notes");
  });

  it("supports a custom fallback", () => {
    expect(safeNextPath("//evil.example", "/dashboard")).toBe("/dashboard");
  });
});
