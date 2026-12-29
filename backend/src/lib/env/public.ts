import { z } from "zod";

/**
 * Public environment values that are safe to ship to the browser.
 * Only NEXT_PUBLIC_* variables are allowed here — never secrets.
 */

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export class PublicEnvironmentValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid public environment configuration: ${issues.join("; ")}`);
    this.name = "PublicEnvironmentValidationError";
  }
}

export function getPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new PublicEnvironmentValidationError(issues);
  }

  return parsed.data;
}
