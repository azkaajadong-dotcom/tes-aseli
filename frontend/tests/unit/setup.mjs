/**
 * Node test-runner loader for frontend unit tests.
 *
 * Node's built-in TypeScript type stripping runs `.ts` files directly, but it
 * does not resolve extensionless relative imports or the `@/` path alias used
 * by the app. This hook maps both to real files so unit tests can import app
 * modules unchanged (`node --import ./tests/unit/setup.mjs --test ...`).
 */
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CANDIDATE_SUFFIXES = [".ts", ".tsx", ".mts", ".js", "/index.ts", "/index.tsx"];

function resolveFile(basePath) {
  if (existsSync(basePath) && !existsSync(path.join(basePath, "package.json"))) {
    // Treat a literal file only when it already carries an extension.
    if (path.extname(basePath)) return basePath;
  }
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = basePath + suffix;
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const resolved = resolveFile(path.join(ROOT, "src", specifier.slice(2)));
      if (resolved) return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveFile(path.resolve(parentDir, specifier));
      if (resolved) return { url: pathToFileURL(resolved).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
