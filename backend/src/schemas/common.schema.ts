import { z } from "zod";

/**
 * Shared validation primitives.
 *
 * Note: `z.uuid()` in Zod 4 accepts the nil UUID; route ids come from the
 * database, so nil is harmless but never matches a real row.
 */

export const uuidSchema = z.uuid("Must be a valid UUID");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email must be at most 254 characters")
  .pipe(z.email("Must be a valid email address"));

export const httpUrlSchema = z.url({
  protocol: /^https?$/,
  message: "Must be an http(s) URL",
});

/** Trimmed, non-empty text with a maximum length. */
export function textSchema(min: number, max: number, label = "Value") {
  return z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} character(s)`)
    .max(max, `${label} must be at most ${max} characters`);
}
