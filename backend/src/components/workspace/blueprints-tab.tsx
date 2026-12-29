"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, ApprovalBadge, Badge, Button, Card, Empty, Field, Input, Loading, OriginBadge, Select } from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { BlueprintView } from "@/lib/ui/types";

export function BlueprintsTab({
  projectId,
  canEdit,
  ideas,
  concepts,
}: {
  projectId: string;
  canEdit: boolean;
  ideas: Array<{ id: string; title: string }>;
  concepts: Array<{ id: string; title: string }>;
}) {
  const loader = useCallback(
    () => apiFetch<BlueprintView[]>(`/api/projects/${projectId}/blueprints?pageSize=100&order=desc`).then((r) => r.data),
    [projectId],
  );
  const { data: blueprintsData, loading, error: loadError, reload } = useApiQuery(loader);
  const blueprints = blueprintsData ?? [];
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [conceptId, setConceptId] = useState("");
  const [includeNarrative, setIncludeNarrative] = useState(false);
  const [sourceBlueprintId, setSourceBlueprintId] = useState("");

  async function handleGenerate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(ideaId ? { ideaId } : {}),
        ...(conceptId ? { conceptId } : {}),
        includeNarrative,
        ...(sourceBlueprintId ? { sourceBlueprintId } : {}),
      };
      if (includeNarrative) {
        await postWithIdempotency(`/api/projects/${projectId}/blueprints`, body, newIdempotencyKey());
      } else {
        await apiFetch(`/api/projects/${projectId}/blueprints`, { method: "POST", body });
      }
      setTitle("");
      setSourceBlueprintId("");
      setNotice(
        includeNarrative
          ? "Blueprint generated as a new version with an AI narrative grounded in the recorded snapshot (marked AI suggestion, pending review)."
          : "Deterministic snapshot blueprint generated as a new version (no paid AI call).",
      );
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {canEdit ? (
        <Card
          title="Generate a blueprint version"
          subtitle="Assembled from actual project records only. Every generation creates a NEW immutable version; missing sections are listed as missing."
        >
          <form onSubmit={(e) => void handleGenerate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Title (optional)" htmlFor="bp-title">
                <Input id="bp-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Default: Innovation blueprint: <project>" />
              </Field>
              <Field label="Focus idea (optional)" htmlFor="bp-idea">
                <Select id="bp-idea" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
                  <option value="">All project ideas</option>
                  {ideas.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Focus concept (optional)" htmlFor="bp-concept">
                <Select id="bp-concept" value={conceptId} onChange={(e) => setConceptId(e.target.value)}>
                  <option value="">Selected concept (if any)</option>
                  {concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Based on previous version (optional)" htmlFor="bp-source">
                <Select id="bp-source" value={sourceBlueprintId} onChange={(e) => setSourceBlueprintId(e.target.value)}>
                  <option value="">None</option>
                  {blueprints.map((b) => (
                    <option key={b.id} value={b.id}>
                      v{b.version} — {b.title}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeNarrative}
                onChange={(e) => setIncludeNarrative(e.target.checked)}
              />
              Include an AI narrative grounded strictly in the snapshot (uses the configured AI provider)
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? "Generating…" : "Generate blueprint version"}
            </Button>
          </form>
        </Card>
      ) : null}

      {loading ? <Loading label="Loading blueprints…" /> : null}
      {!loading && blueprints.length === 0 ? <Empty>No blueprints generated yet.</Empty> : null}

      <div className="space-y-3">
        {blueprints.map((bp) => (
          <div key={bp.id} className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Link href={`/projects/${projectId}/blueprints/${bp.id}`} className="text-base font-semibold hover:underline">
                {bp.title}
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">v{bp.version}</Badge>
                <OriginBadge origin={bp.generationType === "ai" ? "ai_suggestion" : "human"} />
                <ApprovalBadge
                  origin={bp.generationType === "ai" ? "ai_suggestion" : "human"}
                  approvalStatus={bp.generationType === "ai" ? "pending" : "approved"}
                />
              </div>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Generated {formatDateTime(bp.createdAt)}
              {bp.sourceBlueprintId ? " · regeneration of an earlier version" : ""}
              {bp.generationModel ? ` · narrative model ${bp.generationModel}` : " · deterministic snapshot only"}
            </p>
            {bp.content.snapshot.missing.length > 0 ? (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                Missing sections: {bp.content.snapshot.missing.map(titleCase).join(", ")}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2 text-xs text-neutral-600 dark:text-neutral-400">
              <span>{bp.content.snapshot.creativeLineageSummary.nodeCount} lineage nodes</span>
              <span>·</span>
              <span>{bp.content.snapshot.evaluationResults.length} evaluations</span>
              <span>·</span>
              <span>{bp.content.snapshot.supportingEvidence.length} evidence records</span>
              <span>·</span>
              <span>{bp.content.snapshot.referenceSources.length} references</span>
            </div>
            <Link
              href={`/projects/${projectId}/blueprints/${bp.id}`}
              className="mt-2 inline-block text-sm text-sky-700 hover:underline dark:text-sky-300"
            >
              Read blueprint v{bp.version}
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
