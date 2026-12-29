import { describe, expect, it } from "vitest";
import {
  createIdeaSchema,
  listIdeasQuerySchema,
  updateIdeaSchema,
} from "@/schemas/idea.schema";
import {
  createReferenceSchema,
  listReferencesQuerySchema,
  referenceDecisionSchema,
  updateReferenceSchema,
} from "@/schemas/reference.schema";
import {
  createExtractedElementSchema,
  listElementsQuerySchema,
  updateExtractedElementSchema,
} from "@/schemas/extracted-element.schema";

describe("idea schemas", () => {
  it("accepts valid create input and rejects server-controlled fields", () => {
    expect(createIdeaSchema.safeParse({ title: "T", rawIdea: "R" }).success).toBe(true);
    for (const extra of [
      { projectId: "x" },
      { createdBy: "x" },
      { currentVersion: 2 },
      { analysis: {} },
      { status: "archived" },
    ]) {
      expect(createIdeaSchema.safeParse({ title: "T", rawIdea: "R", ...extra }).success).toBe(false);
    }
  });

  it("trims and bounds fields", () => {
    const parsed = createIdeaSchema.parse({ title: "  Hello  ", rawIdea: "  raw  " });
    expect(parsed.title).toBe("Hello");
    expect(parsed.rawIdea).toBe("raw");
    expect(createIdeaSchema.safeParse({ title: "x".repeat(201), rawIdea: "R" }).success).toBe(false);
    expect(createIdeaSchema.safeParse({ title: "T", rawIdea: "x".repeat(10001) }).success).toBe(false);
  });

  it("requires at least one field on update and allows nullable fields", () => {
    expect(updateIdeaSchema.safeParse({}).success).toBe(false);
    expect(updateIdeaSchema.safeParse({ status: "archived" }).success).toBe(true);
    expect(updateIdeaSchema.safeParse({ problemDescription: null }).success).toBe(true);
  });

  it("restricts list sorting and pagination bounds", () => {
    expect(listIdeasQuerySchema.parse({}).sort).toBe("updated_at");
    expect(listIdeasQuerySchema.safeParse({ sort: "raw_idea" }).success).toBe(false);
    expect(listIdeasQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(listIdeasQuerySchema.safeParse({ status: "bogus" }).success).toBe(false);
  });
});

describe("reference schemas", () => {
  const base = { title: "Ref", sourceType: "web" };

  it("requires at least one real source identifier", () => {
    expect(createReferenceSchema.safeParse(base).success).toBe(false);
    expect(createReferenceSchema.safeParse({ ...base, sourceUrl: "https://example.org" }).success).toBe(true);
    expect(createReferenceSchema.safeParse({ ...base, author: "Someone" }).success).toBe(true);
    expect(createReferenceSchema.safeParse({ ...base, publication: "Journal" }).success).toBe(true);
  });

  it("accepts only http(s) URLs", () => {
    for (const url of ["javascript:alert(1)", "ftp://example.org", "data:text/html,x"]) {
      expect(createReferenceSchema.safeParse({ ...base, sourceUrl: url }).success).toBe(false);
    }
    expect(createReferenceSchema.safeParse({ ...base, sourceUrl: "http://example.org" }).success).toBe(true);
  });

  it("rejects client-supplied approval metadata, origin and status", () => {
    const valid = { ...base, sourceUrl: "https://example.org" };
    for (const extra of [
      { status: "approved" },
      { approvedBy: "u" },
      { origin: "ai_suggestion" },
      { projectId: "p" },
      { createdBy: "u" },
    ]) {
      expect(createReferenceSchema.safeParse({ ...valid, ...extra }).success).toBe(false);
    }
  });

  it("validates publishedAt as YYYY-MM-DD", () => {
    const valid = { ...base, sourceUrl: "https://example.org" };
    expect(createReferenceSchema.safeParse({ ...valid, publishedAt: "2025-03-01" }).success).toBe(true);
    expect(createReferenceSchema.safeParse({ ...valid, publishedAt: "2025-13-01" }).success).toBe(false);
    expect(createReferenceSchema.safeParse({ ...valid, publishedAt: "March 1 2025" }).success).toBe(false);
  });

  it("validates update and decision schemas", () => {
    expect(updateReferenceSchema.safeParse({}).success).toBe(false);
    expect(updateReferenceSchema.safeParse({ summary: "s" }).success).toBe(true);
    expect(referenceDecisionSchema.safeParse({ decision: "approve" }).success).toBe(true);
    expect(referenceDecisionSchema.safeParse({ decision: "maybe" }).success).toBe(false);
  });

  it("restricts list filters", () => {
    expect(listReferencesQuerySchema.safeParse({ ideaId: "not-a-uuid" }).success).toBe(false);
    expect(listReferencesQuerySchema.safeParse({ sort: "source_url" }).success).toBe(false);
  });
});

describe("extracted element schemas", () => {
  it("accepts valid create input and rejects client-controlled links", () => {
    expect(createExtractedElementSchema.safeParse({ label: "L", content: "C" }).success).toBe(true);
    for (const extra of [{ referenceId: "r" }, { projectId: "p" }, { createdBy: "u" }, { origin: "ai_suggestion" }]) {
      expect(createExtractedElementSchema.safeParse({ label: "L", content: "C", ...extra }).success).toBe(false);
    }
  });

  it("validates update and list schemas", () => {
    expect(updateExtractedElementSchema.safeParse({}).success).toBe(false);
    expect(updateExtractedElementSchema.safeParse({ rationale: null }).success).toBe(true);
    expect(listElementsQuerySchema.safeParse({ sort: "content" }).success).toBe(false);
    expect(listElementsQuerySchema.safeParse({ elementType: "mechanism" }).success).toBe(true);
  });
});
