import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALLOWED_BACKEND_ROOTS } from "../../src/lib/api/backend-roots";

const here = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_API = path.resolve(here, "../../../backend/src/app/api");

test("BFF allowlist stays in sync with the backend API root directories", (t) => {
  if (!existsSync(BACKEND_API)) {
    t.skip("sibling backend/ directory not present");
    return;
  }
  const backendRoots = readdirSync(BACKEND_API, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    // The catch-all route is the unknown-endpoint responder, not an API root.
    .map((entry) => entry.name)
    .filter((name) => !name.startsWith("[..."))
    .sort();
  assert.deepEqual([...ALLOWED_BACKEND_ROOTS].sort(), backendRoots);
});

test("allowlist has no duplicates", () => {
  assert.equal(new Set(ALLOWED_BACKEND_ROOTS).size, ALLOWED_BACKEND_ROOTS.length);
});
