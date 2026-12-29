import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";

/**
 * Unit tests for the Phase 3B services using a minimal in-memory Supabase
 * query-builder fake. Integration tests cover real Postgres behavior; these
 * tests pin the authorization/validation decisions in the service layer.
 */

const user = { id: "user-1" } as User;

interface TableData {
  [table: string]: Array<Record<string, unknown>>;
}

/**
 * Very small fake supporting the subset used by the services:
 * from(table).select(...).eq(...).eq(...).maybeSingle() / .single()
 * and from(table).insert(row).select(...).single()
 * and from(table).update(patch).eq(...).select(...).maybeSingle()
 * and from(table).delete().eq(...).select("id")
 */
function makeFake(tables: TableData, membership: Array<{ project_id: string; user_id: string; role: string }>) {
  function builder(table: string) {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: Record<string, unknown> | undefined;
    const filters: Array<[string, unknown]> = [];
    let returnSingle = false;

    const exec = () => {
      let rows = (tables[table] ?? []).map((r) => ({ ...r }));
      if (table === "project_members" && op === "select") {
        // membership lookups see only the caller's membership row(s)
        rows = membership.filter((m) => filters.every(([k, v]) => m[k as keyof typeof m] === v));
      } else if (op === "select" || op === "update" || op === "delete") {
        rows = rows.filter((r) => filters.every(([k, v]) => r[k] === v));
      }
      if (op === "insert") {
        const created = { id: `gen-${table}-${(tables[table]?.length ?? 0) + 1}`, ...payload };
        (tables[table] ??= []).push(created);
        rows = [created];
      } else if (op === "update") {
        for (const row of rows) Object.assign(row, payload);
      } else if (op === "delete") {
        tables[table] = (tables[table] ?? []).filter((r) => !rows.includes(r));
      }
      const data = returnSingle ? (rows[0] ?? null) : rows;
      return { data, error: null, count: rows.length };
    };

    const api = {
      select() {
        return api;
      },
      insert(row: Record<string, unknown>) {
        op = "insert";
        payload = row;
        return api;
      },
      update(patch: Record<string, unknown>) {
        op = "update";
        payload = patch;
        return api;
      },
      delete() {
        op = "delete";
        return api;
      },
      eq(column: string, value: unknown) {
        filters.push([column, value]);
        return api;
      },
      order() {
        return api;
      },
      range() {
        return api;
      },
      maybeSingle() {
        returnSingle = true;
        return Promise.resolve(exec());
      },
      single() {
        returnSingle = true;
        return Promise.resolve(exec());
      },
      then(resolve: (v: unknown) => unknown) {
        return Promise.resolve(exec()).then(resolve);
      },
    };
    return api;
  }

  return { from: (table: string) => builder(table) } as unknown as AppSupabaseClient;
}

describe("idea service authorization", () => {
  it("denies creation for a viewer and allows an editor", async () => {
    const { createIdea } = await import("@/services/idea.service");
    const tables: TableData = { ideas: [] };
    const membership = [{ project_id: "p1", user_id: "user-1", role: "viewer" }];
    const viewerClient = makeFake(tables, membership);

    await expect(
      createIdea(viewerClient, user, "p1", { title: "T", rawIdea: "R" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    membership[0]!.role = "editor";
    const created = await createIdea(viewerClient, user, "p1", { title: "T", rawIdea: "R" });
    expect(created.projectId).toBe("p1");
    expect(created.createdBy).toBe("user-1");
  });

  it("returns 404 for a non-member", async () => {
    const { createIdea } = await import("@/services/idea.service");
    const tables: TableData = { ideas: [] };
    const client = makeFake(tables, [{ project_id: "p2", user_id: "someone", role: "owner" }]);
    await expect(createIdea(client, user, "p1", { title: "T", rawIdea: "R" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("never writes idea_versions in the service layer", async () => {
    const { createIdea, updateIdea } = await import("@/services/idea.service");
    const tables: TableData = {
      ideas: [
        {
          id: "i1",
          project_id: "p1",
          created_by: "user-1",
          title: "T",
          raw_idea: "R",
          problem_description: null,
          target_users: null,
          status: "draft",
          current_version: 1,
          analysis: null,
          analysis_model: null,
          analysis_prompt_version: null,
          analysis_generated_at: null,
          created_at: "t",
          updated_at: "t",
        },
      ],
      idea_versions: [],
    };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "owner" }]);
    await createIdea(client, user, "p1", { title: "T2", rawIdea: "R2" });
    await updateIdea(client, user, "i1", { title: "T3" });
    expect(tables.idea_versions).toHaveLength(0);
  });
});

describe("reference service provenance", () => {
  it("rejects linking a reference to an idea from another project", async () => {
    const { createReference } = await import("@/services/reference.service");
    const tables: TableData = {
      references: [],
      ideas: [{ id: "idea-other", project_id: "p-other", title: "x" }],
    };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "editor" }]);
    await expect(
      createReference(client, user, "p1", {
        title: "Ref",
        sourceType: "web",
        sourceUrl: "https://example.org",
        ideaId: "idea-other",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("records approval metadata only through decideReference", async () => {
    const { createReference, decideReference, updateReference } = await import(
      "@/services/reference.service"
    );
    const tables: TableData = { references: [], ideas: [] };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "editor" }]);

    const created = await createReference(client, user, "p1", {
      title: "Ref",
      sourceType: "web",
      sourceUrl: "https://example.org",
    });
    expect(tables.references?.[0]?.approved_by).toBeUndefined();

    await updateReference(client, user, created.id, { summary: "s" });
    expect(tables.references?.[0]?.approved_by).toBeUndefined();

    const approved = await decideReference(client, user, created.id, "approve");
    expect(approved.status).toBe("approved");
    expect(approved.approvedBy).toBe("user-1");
    expect(approved.approvedAt).toBeTruthy();

    const rejected = await decideReference(client, user, created.id, "reject");
    expect(rejected.status).toBe("rejected");
    expect(rejected.approvedBy).toBeNull();
  });

  it("rejects an update that removes the last source identifier", async () => {
    const { updateReference } = await import("@/services/reference.service");
    const tables: TableData = {
      references: [
        {
          id: "r1",
          project_id: "p1",
          idea_id: null,
          created_by: "user-1",
          title: "Ref",
          source_type: "web",
          source_url: "https://example.org",
          author: null,
          publication: null,
          published_at: null,
          summary: null,
          relevance_explanation: null,
          status: "suggested",
          origin: "human",
          approved_by: null,
          approved_at: null,
          created_at: "t",
          updated_at: "t",
        },
      ],
      ideas: [],
    };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "editor" }]);
    await expect(
      updateReference(client, user, "r1", { sourceUrl: null }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
  });
});

describe("extracted element service", () => {
  it("inherits the project from the reference and checks membership", async () => {
    const { createExtractedElement } = await import("@/services/extracted-element.service");
    const tables: TableData = {
      references: [
        { id: "r1", project_id: "p1", title: "Ref", source_url: "https://example.org" },
      ],
      extracted_elements: [],
    };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "editor" }]);
    const element = await createExtractedElement(client, user, "r1", {
      label: "L",
      content: "C",
    });
    expect(element.projectId).toBe("p1");
    expect(element.referenceId).toBe("r1");
    expect(element.createdBy).toBe("user-1");
  });

  it("returns 404 when the reference is missing", async () => {
    const { createExtractedElement } = await import("@/services/extracted-element.service");
    const tables: TableData = { references: [], extracted_elements: [] };
    const client = makeFake(tables, [{ project_id: "p1", user_id: "user-1", role: "editor" }]);
    await expect(
      createExtractedElement(client, user, "missing", { label: "L", content: "C" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
