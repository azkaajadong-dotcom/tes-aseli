import { test } from "node:test";
import assert from "node:assert/strict";
import { isSafeHttpUrl, safeHttpUrl } from "../../src/lib/url";

test("accepts http and https URLs", () => {
  assert.equal(isSafeHttpUrl("https://example.org/study"), true);
  assert.equal(isSafeHttpUrl("http://example.org"), true);
  assert.equal(safeHttpUrl("  https://example.org/a?b=1  "), "https://example.org/a?b=1");
});

test("rejects dangerous or malformed URLs", () => {
  for (const value of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "//evil.example",
    "ftp://example.org/x",
    "not a url",
    "",
    null,
    undefined,
    123,
  ]) {
    assert.equal(isSafeHttpUrl(value), false, String(value));
    assert.equal(safeHttpUrl(value), null, String(value));
  }
});
