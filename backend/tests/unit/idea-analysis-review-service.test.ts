import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import { resetServerEnvCache } from "@/lib/env/server";
import { reviewAnalysisSchema } from "@/schemas/idea-analysis-review.schema";

/**
 * Unit tests for the Phase 4B.4 AI review workflow service and schemas.
 * Database/RLS/lineage behaviour is covered in
 * tests/integration/api-analysis-review.test.ts.
 */

const requireProjectPermission = vi.fn();
const findAnalysisRunById = vi.fn();
const recordAnalysisReview = vi.fn();
const listAnalysisReviews = vi.fn();

vi.mock("@/lib/auth/authorization", () => ({
  requireProjectPermission: (...args: unknown[]) => requireProjectPermission(...args),
}));
vi.mock("@/repositories/idea-analysis.repository", () => ({
  findAnalysisRunById: (...args: unknown[]) => findAnalysisRunById(...args),
}));
vi.mock("@/repositories/idea-analysis-review.repository", () => ({
  recordAnalysisReview: (...args: unknown[]) => recordAnalysisReview(...args),
  listAnalysisReviews: (...args: unknown[]) => listAnalysisReviews(...args),
}));

const user = { id: "user-1" } as User;
const supabase = {} as unknown as AppSupabaseClient;

const analysisRun = {
  id: "analysis-1",
  projectId: "project-1",
  ideaId: "idea-1",
  ideaVersionId: "version-1",
  ideaVersionNumber: 1,
  createdBy: "user-1",
  analysisType: "idea_dna",
  origin: "ai_suggestion",
  promptId: "idea.dna",
  promptVersion: "2.0.0",
  modelId: "m",
  requestGroupId: "g",
  corrected: false,
  validationStatus: "schema_validated",
  reviewStatus: "unreviewed",
  reviewedBy: null,
  reviewedAt: null,
  createdAt: "t",
};

function storedReview(decision: string) {
  return {
    id: "review-1",
    projectId: "project-1",
    ideaId: "idea-1",
    analysisId: "analysis-1",
    analysisType: "idea_dna",
    reviewerId: "user-1",
    decision,
    rationale: "Reason",
    createdAt: "2026-01-02T00:00:00Z",
  };
}

describe("reviewAnalysisSchema", () => {
  it("accepts the three review decisions with a rationale", () => {
    for (const decision of ["accepted", "rejected", "revision_requested"] as const) {
      expect(reviewAnalysisSchema.safeParse({ decision, rationale: "Looks right" }).success).toBe(true);
    }
  });

  it("rejects unknown decisions, empty rationale and extra fields", () => {
    expect(reviewAnalysisSchema.safeParse({ decision: "approved", rationale: "x" }).success).toBe(false);
    expect(reviewAnalysisSchema.safeParse({ decision: "accepted", rationale: "  " }).success).toBe(false);
    expect(
      reviewAnalysisSchema.safeParse({ decision: "accepted", rationale: "x", reviewedBy: "someone-else" })
        .success,
    ).toBe(false);
  });
});

describe("idea-analysis-review service (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetServerEnvCache();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    findAnalysisRunById.mockResolvedValue(analysisRun);
    requireProjectPermission.mockResolvedValue({ projectId: "project-1", userId: "user-1", role: "editor" });
    recordAnalysisReview.mockResolvedValue(storedReview("accepted"));
  });

  afterEach(() => {
    resetServerEnvCache();
  });

  it("maps each decision to the right review status and authorizes content:write on the analysis' project", async () => {
    const { reviewAnalysis } = await import("@/services/idea-analysis-review.service");
    const mapping = {
      accepted: "accepted",
      rejected: "rejected",
      revision_requested: "revised",
    } as const;

    for (const [decision, expectedStatus] of Object.entries(mapping)) {
      recordAnalysisReview.mockResolvedValueOnce(storedReview(decision));
      const result = await reviewAnalysis(supabase, user, "analysis-1", {
        decision: decision as keyof typeof mapping,
        rationale: "Reason",
      });
      expect(result.reviewStatus).toBe(expectedStatus);
      expect(result.reviewedBy).toBe("user-1");
      expect(result.reviewedAt).toBe("2026-01-02T00:00:00Z");
    }
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:write");
    expect(recordAnalysisReview).toHaveBeenCalledWith(supabase, {
      analysisId: "analysis-1",
      decision: "accepted",
      rationale: "Reason",
    });
  });

  it("returns NOT_FOUND for a missing analysis and never reviews it", async () => {
    const { reviewAnalysis } = await import("@/services/idea-analysis-review.service");
    findAnalysisRunById.mockResolvedValueOnce(null);
    await expect(
      reviewAnalysis(supabase, user, "missing", { decision: "accepted", rationale: "r" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(recordAnalysisReview).not.toHaveBeenCalled();
  });

  it("returns FORBIDDEN when the caller lacks content:write (e.g. viewer)", async () => {
    const { reviewAnalysis } = await import("@/services/idea-analysis-review.service");
    const { forbidden } = await import("@/lib/errors/app-error");
    requireProjectPermission.mockRejectedValueOnce(forbidden());
    await expect(
      reviewAnalysis(supabase, user, "analysis-1", { decision: "accepted", rationale: "r" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(recordAnalysisReview).not.toHaveBeenCalled();
  });

  it("surfaces RPC failures as safe errors and does not claim the review succeeded", async () => {
    const { reviewAnalysis } = await import("@/services/idea-analysis-review.service");
    const { AppError } = await import("@/lib/errors/app-error");
    recordAnalysisReview.mockRejectedValueOnce(new AppError("INTERNAL_ERROR", "A database error occurred"));
    await expect(
      reviewAnalysis(supabase, user, "analysis-1", { decision: "accepted", rationale: "r" }),
    ).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("listReviewsForAnalysis authorizes content:read and delegates to the repository", async () => {
    const { listReviewsForAnalysis } = await import("@/services/idea-analysis-review.service");
    listAnalysisReviews.mockResolvedValue({ reviews: [storedReview("accepted")], total: 1 });
    const result = await listReviewsForAnalysis(supabase, user, "analysis-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
    });
    expect(requireProjectPermission).toHaveBeenCalledWith(supabase, user, "project-1", "content:read");
    expect(listAnalysisReviews).toHaveBeenCalledWith(supabase, "analysis-1", {
      page: 1,
      pageSize: 20,
      order: "desc",
    });
    expect(result.total).toBe(1);
  });
});
