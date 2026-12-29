import { z } from "zod";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Project membership schemas.
 *
 * `role: "owner"` is never accepted here: ownership is fixed at project
 * creation, cannot be transferred through ordinary role updates, and the owner
 * membership cannot be removed or demoted.
 */

export const assignableRoleSchema = z.enum(["admin", "editor", "viewer"]);
export type AssignableRole = z.infer<typeof assignableRoleSchema>;

export const addMemberSchema = z
  .object({
    userId: uuidSchema,
    role: assignableRoleSchema.default("viewer"),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: assignableRoleSchema,
  })
  .strict();

export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
