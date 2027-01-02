import "server-only";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { AppSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppError, conflict } from "@/lib/errors/app-error";
import { mapAuthError } from "@/lib/auth/auth-errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { listProjectsForUser } from "@/repositories/project.repository";
import { logger } from "@/lib/security/logger";

/**
 * Account deletion (P0-09).
 *
 * Two-step flow:
 *  1. `getAccountDeletionImpact` — what will happen when the account is
 *     deleted: the projects owned by the user (deleted with it, cascade) and
 *     the projects of other people where the user is a collaborator (the user
 *     is removed; those projects remain). The UI shows this before asking for
 *     confirmation.
 *  2. `deleteOwnAccount` — re-authenticates with the current password, then
 *     deletes the Supabase Auth user through the service-role admin client.
 *     The database cascades `auth.users -> profiles -> projects (owned)`,
 *     project memberships, content authored with `ON DELETE SET NULL` where
 *     the record must survive (e.g. a collaborator's comment author), and the
 *     user's AI ledgers/quota rows. Deleting the auth user also revokes every
 *     session for that account.
 *
 * Guard rails:
 *  - The user id always comes from the verified session, never the request.
 *  - The password is re-checked against Supabase Auth right before deletion
 *    (a stolen session alone cannot delete the account).
 *  - A sole owner of a team project cannot delete the account by accident
 *    without seeing the impact: the API reports it and the client must
 *    acknowledge it (`confirmOwnedProjects`) — the owned projects are
 *    cascade-deleted with the account, as the preview states.
 *  - The service-role key is required; deletion fails closed when it is not
 *    configured.
 */

export interface AccountDeletionImpact {
  /** Projects the user owns; they are deleted with the account (cascade). */
  ownedProjects: Array<{ id: string; name: string; memberCount: number }>;
  /** Other people's projects where the user is a collaborator; kept, user removed. */
  collaborativeProjects: Array<{ id: string; name: string; role: string }>;
  /** Number of projects that will be deleted. */
  ownedCount: number;
  collaborativeCount: number;
}

export function requireAdminClient(): AppSupabaseAdminClient {
  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new AppError("INTERNAL_ERROR", "Account deletion is not configured on this server");
  }
  return admin;
}

/**
 * Summarize what deleting the signed-in account would remove or leave behind.
 * Uses the caller's RLS-scoped client (membership listing already only returns
 * projects the user belongs to).
 */
export async function getAccountDeletionImpact(
  supabase: AppSupabaseClient,
  user: User,
): Promise<AccountDeletionImpact> {
  const { projects } = await listProjectsForUser(supabase, user.id, {
    page: 1,
    pageSize: 100,
    sort: "updated_at",
    order: "desc",
  });

  const owned: AccountDeletionImpact["ownedProjects"] = [];
  const collaborative: AccountDeletionImpact["collaborativeProjects"] = [];
  for (const p of projects) {
    if (p.ownerId === user.id && p.role === "owner") {
      // Count members for the impact preview (RLS-scoped select on members).
      const { count } = await supabase
        .from("project_members")
        .select("id", { count: "exact", head: true })
        .eq("project_id", p.id);
      owned.push({ id: p.id, name: p.name, memberCount: count ?? 1 });
    } else {
      collaborative.push({ id: p.id, name: p.name, role: p.role });
    }
  }
  return {
    ownedProjects: owned,
    collaborativeProjects: collaborative,
    ownedCount: owned.length,
    collaborativeCount: collaborative.length,
  };
}

export interface DeleteAccountInput {
  /** Current password, for re-authentication. */
  password: string;
  /** Must be true to confirm owned projects will be deleted with the account. */
  confirmOwnedProjects?: boolean;
}

/**
 * Delete the signed-in user's account after re-authenticating with their
 * password. Returns nothing; the caller signs the client out afterwards.
 */
export async function deleteOwnAccount(
  supabase: AppSupabaseClient,
  user: User,
  input: DeleteAccountInput,
): Promise<void> {
  const email = user.email;
  if (!email) {
    throw new AppError("FORBIDDEN", "This account cannot be deleted from the app");
  }

  // 1. Re-authenticate with the current password on a fresh, isolated client
  // (so the re-auth does not replace this request's session cookies).
  const reauth = await verifyPassword(email, input.password);
  if (!reauth) {
    throw new AppError("UNAUTHENTICATED", "The password is incorrect");
  }

  // 2. If the user owns projects, require explicit acknowledgement that they
  // are deleted together with the account (the impact endpoint lists them).
  const impact = await getAccountDeletionImpact(supabase, user);
  if (impact.ownedCount > 0 && input.confirmOwnedProjects !== true) {
    throw conflict(
      `You own ${impact.ownedCount} project(s) that will be deleted with your account. Confirm to continue.`,
    );
  }

  // 3. Delete the auth user with the service-role admin client. Foreign keys
  // cascade owned projects and remove memberships; authored references on
  // other people's projects are kept with the actor cleared.
  const admin = requireAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    logger.error("Account deletion failed", {
      operation: "account.delete",
      code: typeof error === "object" && error !== null && "code" in error ? (error as { code?: unknown }).code : undefined,
      status: typeof error === "object" && error !== null && "status" in error ? (error as { status?: unknown }).status : undefined,
    });
    throw new AppError("INTERNAL_ERROR", "The account could not be deleted. Please try again.");
  }
}

/**
 * Check the password against Supabase Auth without touching this request's
 * session cookies (a separate browser-less client); returns true when the
 * password is correct.
 */
async function verifyPassword(email: string, password: string): Promise<boolean> {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new AppError("AUTH_UNAVAILABLE", "Authentication service is temporarily unavailable");
  }
  const isolated = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await isolated.auth.signInWithPassword({ email, password });
  if (error) {
    if (typeof error === "object" && error !== null && "code" in error) {
      const code = (error as { code?: string }).code;
      if (code === "invalid_credentials") return false;
    }
    throw mapAuthError(error, "account.reauth");
  }
  // Sign the temporary session out so it does not linger server-side.
  await isolated.auth.signOut({ scope: "local" }).catch(() => undefined);
  return Boolean(data.session);
}
