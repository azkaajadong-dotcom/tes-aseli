import type { z } from "zod";
import { validationError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Input parsing helpers shared by route handlers.
 *
 * All Zod failures become a VALIDATION_ERROR (422) with a safe list of
 * `{ path, message }` issues — never the raw input.
 */

export interface ValidationIssue {
  path: string;
  message: string;
}

function toIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.infer<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationError(toIssues(result.error));
  }
  return result.data;
}

/** Parse and validate a JSON request body. Malformed JSON is a 422. */
export async function parseJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.infer<Schema>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw validationError(
      [{ path: "", message: "Request body must be valid JSON" }],
      "Invalid JSON body",
    );
  }
  return parseInput(schema, raw);
}

/**
 * Parse URL search params into the given Zod schema. Only the first value of
 * each parameter is used; unknown parameters are rejected by strict schemas.
 */
export function parseSearchParams<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): z.infer<Schema> {
  const url = new URL(request.url);
  const raw: Record<string, string> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const value = url.searchParams.get(key);
    if (value !== null) raw[key] = value;
  }
  return parseInput(schema, raw);
}

/** Validate a single UUID route parameter (422 when malformed). */
export function parseUuidParam(
  value: string | string[] | undefined,
  name: string,
): string {
  if (typeof value !== "string") {
    throw validationError([{ path: name, message: "A single UUID is required" }]);
  }
  return parseInput(uuidSchema, value);
}
