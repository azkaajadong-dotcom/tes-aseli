import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  apiAvailable,
  cleanupUsers,
  createAdminClient,
  registerTestUser,
  requireApiPrerequisites,
  startApiServer,
  type ApiClient,
  type TestUser,
} from "./api-harness";

/**
 * Phase RC — human-decision invalidation on substantive edit (migration 0039).
 *
 * Editing the substance of an approved reference, a validated assumption or
 * verified evidence invalidates the prior human decision (the decision was
 * about different content). Re-approval/re-validation/re-verification remains
 * an explicit human action.
 */

const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";

await requireApiPrerequisites();
const available = await apiAvailable();
const describeApi = REQUIRE_DB ? describe : describe.skipIf(!available);

describeApi("Phase RC — approval/validation invalidation on edit (migration 0039)", () => {
  let client: ApiClient;
  let admin: Awaited<ReturnType<typeof createAdminClient>>;
  const createdEmails: string[] = [];

  const api = <T = unknown>(jar: TestUser["jar"] | null, method: string, path: string, body?: unknown) =>
    client.api<T>(jar, method, path, body);

  beforeAll(async () => {
    admin = await createAdminClient();
    client = await startApiServer();
  }, 60000);

  afterAll(async () => {
    await client?.stop();
    if (admin) {
      await cleanupUsers(admin, createdEmails);
      await admin.end();
    }
  });

  it("editing an approved reference invalidates its approval (status returns to suggested, approver cleared)", async () => {
    const owner = await registerTestUser(client, "inv-ref-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Inv Ref Project" });
    const projectId = projectRes.body.data.id;
    const refRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/references`, {
      title: "Approved reference",
      sourceType: "web",
      sourceUrl: "https://example.org/orig",
      summary: "Original summary",
    });
    const referenceId = refRes.body.data.id;
    const approved = await api<{ data: { status: string; approvedBy: string | null } }>(
      owner.jar,
      "POST",
      `/api/references/${referenceId}/decision`,
      { decision: "approve" },
    );
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({ status: "approved", approvedBy: owner.id });

    // Substantive edit: title/summary change -> approval invalidated.
    const edited = await api<{ data: { status: string; approvedBy: string | null; approvedAt: string | null; title: string } }>(
      owner.jar,
      "PATCH",
      `/api/references/${referenceId}`,
      { title: "Changed title after approval", summary: "Completely different summary" },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ status: "suggested", approvedBy: null, approvedAt: null });
    expect(edited.body.data.title).toBe("Changed title after approval");

    // A non-substantive edit on a non-approved reference is unaffected; a
    // fresh approval is required to approve the changed content again.
    const reapproved = await api<{ data: { status: string; approvedBy: string | null } }>(
      owner.jar,
      "POST",
      `/api/references/${referenceId}/decision`,
      { decision: "approve" },
    );
    expect(reapproved.body.data).toMatchObject({ status: "approved", approvedBy: owner.id });
  }, 60000);

  it("editing a validated assumption's statement invalidates its validation", async () => {
    const owner = await registerTestUser(client, "inv-asm-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Inv Asm Project" });
    const projectId = projectRes.body.data.id;
    const asmRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/assumptions`, {
      statement: "Original assumption statement",
    });
    const assumptionId = asmRes.body.data.id;
    const validated = await api<{ data: { status: string; validatedBy: string | null } }>(
      owner.jar,
      "POST",
      `/api/assumptions/${assumptionId}/validation`,
      { status: "supported", rationale: "Evidence from tests" },
    );
    expect(validated.status).toBe(200);
    expect(validated.body.data).toMatchObject({ status: "supported", validatedBy: owner.id });

    const edited = await api<{ data: { status: string; validatedBy: string | null; validationRationale: string | null } }>(
      owner.jar,
      "PATCH",
      `/api/assumptions/${assumptionId}`,
      { statement: "Different statement after validation" },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({
      status: "unverified",
      validatedBy: null,
      validationRationale: null,
    });
  }, 60000);

  it("editing verified evidence reverts verification to unverified, and refuses editing the last verified evidence of a verified_fact evaluation", async () => {
    const owner = await registerTestUser(client, "inv-ev-owner", createdEmails);
    const projectRes = await api<{ data: { id: string } }>(owner.jar, "POST", "/api/projects", { name: "Inv Ev Project" });
    const projectId = projectRes.body.data.id;

    // Plain verified evidence (not backing a verified_fact evaluation).
    const evRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evidence`, {
      title: "Measurement",
      description: "Measured 5W output",
      provenance: "Lab notebook #4",
      evidenceType: "measurement",
    });
    const evidenceId = evRes.body.data.id;
    expect((await api(owner.jar, "POST", `/api/evidence/${evidenceId}/decision`, { decision: "verify" })).status).toBe(200);
    const edited = await api<{ data: { verificationStatus: string; verifiedBy: string | null; description: string } }>(
      owner.jar,
      "PATCH",
      `/api/evidence/${evidenceId}`,
      { description: "Different measurement after verification" },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ verificationStatus: "unverified", verifiedBy: null });
    expect(edited.body.data.description).toBe("Different measurement after verification");

    // Verified evidence that is the LAST verified evidence of a verified_fact
    // evaluation: editing its substance would unverify the fact, so the edit
    // is refused (409) and the verification stays intact.
    const evalRes = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evaluations`, {
      title: "Feasibility",
      content: "Feasibility evaluation",
      evaluationType: "feasibility",
      dataClassification: "user_provided",
    });
    const evaluationId = evalRes.body.data.id;
    const ev2Res = await api<{ data: { id: string } }>(owner.jar, "POST", `/api/projects/${projectId}/evidence`, {
      title: "Supporting measurement",
      description: "Measured 5W",
      provenance: "Lab notebook #5",
      evidenceType: "measurement",
      evaluationId,
    });
    const ev2Id = ev2Res.body.data.id;
    expect((await api(owner.jar, "POST", `/api/evidence/${ev2Id}/decision`, { decision: "verify" })).status).toBe(200);
    expect(
      (await api(owner.jar, "PATCH", `/api/evaluations/${evaluationId}`, { dataClassification: "verified_fact" })).status,
    ).toBe(200);
    const blocked = await api<{ error: { code: string } }>(owner.jar, "PATCH", `/api/evidence/${ev2Id}`, {
      description: "Attempt to change the evidence behind a verified fact",
    });
    expect(blocked.status).toBe(409);
    const stillVerified = await api<{ data: { verificationStatus: string } }>(owner.jar, "GET", `/api/evidence/${ev2Id}`);
    expect(stillVerified.body.data.verificationStatus).toBe("verified");
  }, 60000);
});
