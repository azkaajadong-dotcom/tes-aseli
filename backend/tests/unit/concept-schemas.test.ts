import { describe, expect, it } from "vitest";
import {
  createConceptSchema,
  listConceptsQuerySchema,
  updateConceptSchema,
} from "@/schemas/concept.schema";
import { createBranchSchema } from "@/schemas/concept-branch.schema";
import {
  compareConceptsSchema,
  createDecisionSchema,
  createSelectionSchema,
  listDecisionsQuerySchema,
} from "@/schemas/decision.schema";

describe("concept schemas", () => {
  it("accepts valid create input and rejects server-controlled fields", () => {
    expect(createConceptSchema.safeParse({ title: "T", description: "D" }).success).toBe(true);
    for (const extra of [
      { projectId: "p" },
      { ideaId: "i" },
      { createdBy: "u" },
      { origin: "ai_suggestion" },
      { approvedBy: "u" },
      { generationModel: "m" },
      { status: "archived" },
    ]) {
      expect(createConceptSchema.safeParse({ title: "T", description: "D", ...extra }).success).toBe(false);
    }
  });

  it("validates update and list schemas", () => {
    expect(updateConceptSchema.safeParse({}).success).toBe(false);
    expect(updateConceptSchema.safeParse({ status: "archived" }).success).toBe(true);
    expect(updateConceptSchema.safeParse({ benefits: null }).success).toBe(true);
    expect(listConceptsQuerySchema.safeParse({ sort: "description" }).success).toBe(false);
    expect(listConceptsQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
  });
});

describe("concept branch schema", () => {
  it("requires exactly one of targetConceptId or newConcept", () => {
    expect(createBranchSchema.safeParse({ targetConceptId: "00000000-0000-4000-8000-000000000000" }).success).toBe(true);
    expect(
      createBranchSchema.safeParse({ newConcept: { title: "Child", description: "Desc" } }).success,
    ).toBe(true);
    expect(createBranchSchema.safeParse({}).success).toBe(false);
    expect(
      createBranchSchema.safeParse({
        targetConceptId: "00000000-0000-4000-8000-000000000000",
        newConcept: { title: "Child", description: "Desc" },
      }).success,
    ).toBe(false);
  });

  it("rejects invalid ids and oversized branch reasons", () => {
    expect(createBranchSchema.safeParse({ targetConceptId: "nope" }).success).toBe(false);
    expect(
      createBranchSchema.safeParse({
        targetConceptId: "00000000-0000-4000-8000-000000000000",
        branchReason: "x".repeat(3001),
      }).success,
    ).toBe(false);
  });
});

describe("decision and selection schemas", () => {
  it("requires title and rationale and rejects forged actor fields", () => {
    expect(createDecisionSchema.safeParse({ title: "T", rationale: "R" }).success).toBe(true);
    expect(createDecisionSchema.safeParse({ title: "T", rationale: "" }).success).toBe(false);
    for (const extra of [{ decidedBy: "u" }, { projectId: "p" }, { conceptId: "c" }]) {
      expect(createDecisionSchema.safeParse({ title: "T", rationale: "R", ...extra }).success).toBe(false);
    }
    expect(createDecisionSchema.safeParse({ title: "T", rationale: "R", outcome: "selected" }).success).toBe(true);
    expect(createDecisionSchema.safeParse({ title: "T", rationale: "R", outcome: "bogus" }).success).toBe(false);
  });

  it("validates selection and list query schemas", () => {
    expect(createSelectionSchema.safeParse({ reason: "Best" }).success).toBe(true);
    expect(createSelectionSchema.safeParse({ reason: "" }).success).toBe(false);
    expect(createSelectionSchema.safeParse({ reason: "x", selectedBy: "u" }).success).toBe(false);
    expect(listDecisionsQuerySchema.safeParse({ conceptId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("compare schema", () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

  it("accepts 2..5 unique concept ids", () => {
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), id(2)] }).success).toBe(true);
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), id(2), id(3), id(4), id(5)] }).success).toBe(true);
  });

  it("rejects fewer than two, duplicates, too many, and extra fields", () => {
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1)] }).success).toBe(false);
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), id(1)] }).success).toBe(false);
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), id(2), id(3), id(4), id(5), id(6)] }).success).toBe(false);
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), id(2)], extra: true }).success).toBe(false);
    expect(compareConceptsSchema.safeParse({ conceptIds: [id(1), "nope"] }).success).toBe(false);
  });
});
