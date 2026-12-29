import { z } from "zod";
import { emailSchema, httpUrlSchema, textSchema } from "@/schemas/common.schema";

/**
 * Authentication request schemas.
 *
 * Passwords are validated for shape only; Supabase Auth enforces its own
 * policy (minimum length, strength) and hashes credentials. We never store,
 * log, or echo passwords.
 */

export const registerSchema = z
  .object({
    email: emailSchema,
    // Supabase's default bcrypt limit is 72 bytes; cap here to avoid silent
    // truncation and reject trivially short secrets.
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters"),
    displayName: textSchema(1, 100, "Display name").optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    // Do not apply the registration minimum on login: existing passwords may
    // predate policy changes, and rejecting early leaks policy details.
    password: z.string().min(1, "Password is required").max(72),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    displayName: textSchema(1, 100, "Display name").optional(),
    avatarUrl: httpUrlSchema.max(2048).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one profile field must be provided",
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
