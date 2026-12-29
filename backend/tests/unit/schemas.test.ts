import { describe, expect, it } from "vitest";
import {
  addMemberSchema,
  updateMemberRoleSchema,
} from "@/schemas/member.schema";
import {
  createProjectSchema,
  listProjectsQuerySchema,
  updateProjectSchema,
} from "@/schemas/project.schema";
import {
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from "@/schemas/auth.schema";
import { parseInput } from "@/lib/validation/parse";
import { toPaginationMeta } from "@/lib/api/pagination";
import { AppError } from "@/lib/errors/app-error";

describe("auth schemas", () => {
  it("normalizes email and rejects weak/oversized passwords", () => {
    const parsed = registerSchema.parse({
      email: "  User@Example.COM ",
      password: "12345678",
    });
    expect(parsed.email).toBe("user@example.com");

    expect(registerSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
    expect(
      registerSchema.safeParse({ email: "a@b.co", password: "x".repeat(73) }).success,
    ).toBe(false);
  });

  it("rejects unknown fields (no mass assignment)", () => {
    expect(
      registerSchema.safeParse({ email: "a@b.co", password: "12345678", role: "admin" })
        .success,
    ).toBe(false);
  });

  it("requires at least one profile field and http(s) avatar URLs", () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: "New" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ avatarUrl: null }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ avatarUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ avatarUrl: "https://cdn.example.com/a.png" }).success).toBe(true);
  });

  it("accepts login without registration-length constraints", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });
});

describe("project schemas", () => {
  it("rejects client-supplied owner_id", () => {
    expect(
      createProjectSchema.safeParse({
        name: "P",
        owner_id: "00000000-0000-0000-0000-000000000000",
      }).success,
    ).toBe(false);
  });

  it("validates name length and status", () => {
    expect(createProjectSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "P", status: "archived" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "P", status: "active" }).success).toBe(true);
  });

  it("requires at least one field on update", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.safeParse({ status: "archived" }).success).toBe(true);
  });

  it("restricts sorting to the allowlist and bounds pageSize", () => {
    expect(listProjectsQuerySchema.parse({}).sort).toBe("updated_at");
    expect(listProjectsQuerySchema.parse({ sort: "name", order: "asc" }).sort).toBe("name");
    expect(listProjectsQuerySchema.safeParse({ sort: "owner_id" }).success).toBe(false);
    expect(listProjectsQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(listProjectsQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  });
});

describe("member schemas", () => {
  it("never accepts the owner role", () => {
    expect(
      addMemberSchema.safeParse({
        userId: "00000000-0000-4000-8000-000000000000",
        role: "owner",
      }).success,
    ).toBe(false);
    expect(updateMemberRoleSchema.safeParse({ role: "owner" }).success).toBe(false);
  });

  it("defaults role to viewer and requires a UUID user id", () => {
    const parsed = addMemberSchema.parse({
      userId: "00000000-0000-4000-8000-000000000000",
    });
    expect(parsed.role).toBe("viewer");
    expect(addMemberSchema.safeParse({ userId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("parseInput", () => {
  it("throws a 422 AppError with safe issue details", () => {
    try {
      parseInput(loginSchema, { email: "nope", password: "" });
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe("VALIDATION_ERROR");
      expect(appError.status).toBe(422);
      expect(Array.isArray(appError.details)).toBe(true);
    }
  });
});

describe("pagination meta", () => {
  it("computes total pages", () => {
    expect(toPaginationMeta(45, 2, 20)).toEqual({
      page: 2,
      pageSize: 20,
      total: 45,
      totalPages: 3,
    });
    expect(toPaginationMeta(0, 1, 20).totalPages).toBe(0);
  });
});
