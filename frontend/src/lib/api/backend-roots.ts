/**
 * First path segment of the backend API routes the BFF proxy may forward.
 *
 * Kept in sync with the route directories under backend/src/app/api (the
 * unit test tests/unit/bff-allowlist.test.ts checks this against the sibling
 * backend directory). Any other root is answered with a JSON 404 without
 * contacting the backend, so the proxy cannot be used to reach arbitrary
 * backend paths.
 */
export const ALLOWED_BACKEND_ROOTS: readonly string[] = [
  "auth",
  "projects",
  "ideas",
  "analyses",
  "references",
  "elements",
  "concepts",
  "evaluations",
  "evaluation-criteria",
  "evidence",
  "assumptions",
  "blueprints",
  "comments",
];
