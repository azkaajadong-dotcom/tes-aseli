import { z } from "zod";
import { emailSchema, httpUrlSchema, textSchema } from "@/schemas/common.schema";

/**
 * Authentication request schemas.
 *
 * Passwords are validated for shape only; Supabase Auth enforces its own
 * policy (minimum length, strength) and hashes credentials. We never store,
 * log, or echo passwords.
 */

/** Age groups a person can declare at sign-up (persisted on the profile). */
export const AGE_GROUPS = ["under-13", "13-17", "18-plus"] as const;
export const ageGroupSchema = z.enum(AGE_GROUPS);

/**
 * Guardian consent recorded at sign-up for a minor.
 *
 * Only a summary is transmitted and persisted (guardian display name + an
 * explicit affirmative consent); the guardian's e-mail address is validated
 * here only to reject obviously malformed input and is never stored.
 */
export const guardianConsentSchema = z
  .object({
    guardianName: textSchema(2, 80, "Guardian name"),
    guardianEmail: emailSchema,
    consent: z.literal(true),
  })
  .strict();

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
    /** Declared age group; persisted on the profile and immutable afterwards. */
    ageGroup: ageGroupSchema.optional(),
    /** Required when ageGroup is a minor group (under-13 / 13-17). */
    guardianConsent: guardianConsentSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.ageGroup && value.ageGroup !== "18-plus" && !value.guardianConsent) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianConsent"],
        message: "A parent or guardian must agree before a minor can create an account",
      });
    }
    if (value.ageGroup === "18-plus" && value.guardianConsent) {
      ctx.addIssue({
        code: "custom",
        path: ["guardianConsent"],
        message: "Guardian consent is only recorded for minor accounts",
      });
    }
  });

export const loginSchema = z
  .object({
    email: emailSchema,
    // Do not apply the registration minimum on login: existing passwords may
    // predate policy changes, and rejecting early leaks policy details.
    password: z.string().min(1, "Password is required").max(72),
  })
  .strict();

/**
 * POST /api/auth/confirm — completes an emailed link.
 *
 * Either `code` (PKCE authorization code, same browser that started the flow)
 * or `token_hash` + `type` (cross-device / token-hash template link).
 */
export const confirmAuthSchema = z
  .object({
    code: z.string().min(1).max(512).optional(),
    token_hash: z.string().min(1).max(512).optional(),
    type: z.enum(["signup", "recovery", "email_change", "email", "invite", "magiclink"]).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const hasCode = value.code !== undefined;
    const hasToken = value.token_hash !== undefined;
    if (hasCode === hasToken) {
      ctx.addIssue({
        code: "custom",
        path: ["code"],
        message: "Provide either a code or a token_hash",
      });
    }
    if (hasToken && value.type === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "type is required with token_hash",
      });
    }
  });

export const resendConfirmationSchema = z
  .object({ email: emailSchema })
  .strict();

export const requestPasswordResetSchema = z
  .object({ email: emailSchema })
  .strict();

/**
 * POST /api/auth/delete-account
 * `password` re-authenticates the user right before deletion; `confirmOwnedProjects`
 * must be true when the account owns projects that will be cascade-deleted.
 */
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, "Password is required").max(72),
    confirmOwnedProjects: z.boolean().optional(),
  })
  .strict();

export const updatePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters"),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    displayName: textSchema(1, 100, "Display name").optional(),
    avatarUrl: httpUrlSchema.max(2048).nullable().optional(),
    /**
     * One-time age declaration for accounts created before age groups were
     * persisted. The database trigger refuses to change a recorded value, so
     * a recorded age group can never be changed.
     */
    ageGroup: ageGroupSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one profile field must be provided",
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ConfirmAuthInput = z.infer<typeof confirmAuthSchema>;
export type ResendConfirmationInput = z.infer<typeof resendConfirmationSchema>;
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type AgeGroup = z.infer<typeof ageGroupSchema>;
