"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { ActivityView, CommentView, ContributorView } from "@/lib/ui/types";

const TARGET_TYPES = ["project", "idea", "reference", "extracted_element", "concept", "evaluation", "evidence", "blueprint"];

export function CollaborationTab({
  projectId,
  targets,
  currentUserId,
  canManage,
}: {
  projectId: string;
  targets: { ideas: Array<{ id: string; title: string }>; concepts: Array<{ id: string; title: string }> };
  currentUserId: string;
  canManage: boolean;
}) {
  const loader = useCallback(async () => {
    const [c, a, contrib, sum] = await Promise.all([
      apiFetch<CommentView[]>(`/api/projects/${projectId}/comments?pageSize=100&order=desc`),
      apiFetch<ActivityView[]>(`/api/projects/${projectId}/activity?pageSize=100&order=desc`),
      apiFetch<ContributorView[]>(`/api/projects/${projectId}/contributors`),
      apiFetch<{ total: number; latestActivityAt: string | null; byAction: Array<{ action: string; count: number }> }>(
        `/api/projects/${projectId}/activity/summary?days=7`,
      ),
    ]);
    return { comments: c.data, activity: a.data, contributors: contrib.data, summary: sum.data };
  }, [projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const comments = data?.comments ?? [];
  const activity = data?.activity ?? [];
  const contributors = data?.contributors ?? [];
  const summary = data?.summary ?? null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [targetType, setTargetType] = useState("project");
  const [targetId, setTargetId] = useState("");
  const [body, setBody] = useState("");

  const resolvedTargetId = useMemo(() => {
    if (targetType === "project") return projectId;
    if (targetType === "idea") return targets.ideas[0]?.id ?? "";
    if (targetType === "concept") return targets.concepts[0]?.id ?? "";
    return targetId;
  }, [targetType, projectId, targetId, targets]);

  async function handleComment(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    const id = targetType === "project" ? projectId : targetId || resolvedTargetId;
    if (!id) {
      setError("Pick a target record (only project, idea and concept are selectable here).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/comments`, {
        method: "POST",
        body: { targetType, targetId: id, body: body.trim() },
      });
      setBody("");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteComment(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/comments/${id}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Activity indicator" subtitle="Derived from the append-only activity history (last 7 days).">
          {summary ? (
            <div className="space-y-2 text-sm">
              <p>
                <strong>{summary.total}</strong> recorded action(s) · latest{" "}
                {summary.latestActivityAt ? formatDateTime(summary.latestActivityAt) : "—"}
              </p>
              {summary.byAction.length > 0 ? (
                <ul className="space-y-1">
                  {summary.byAction.slice(0, 8).map((a) => (
                    <li key={a.action} className="flex justify-between gap-2">
                      <span>{titleCase(a.action)}</span>
                      <span className="text-neutral-500">{a.count}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <Loading />
          )}
        </Card>

        <Card title="Contributors" subtitle="Attribution from real recorded actions — never fabricated.">
          {contributors.length === 0 ? (
            <Empty>No members.</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {contributors.map((c) => (
                <li key={c.userId} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{c.displayName ?? "Member"}</strong>{" "}
                    <Badge tone="neutral">{titleCase(c.role)}</Badge>
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {c.activityCount} actions · {c.commentCount} comments · {c.decisionCount} decisions ·{" "}
                    {c.lastActiveAt ? formatDateTime(c.lastActiveAt) : "no recorded activity"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Comments" subtitle="Any member may comment as themselves; author, target and project are immutable.">
        <form onSubmit={(e) => void handleComment(e)} className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Comment on" htmlFor="comment-target-type">
              <Select id="comment-target-type" value={targetType} onChange={(e) => setTargetType(e.target.value)}>
                {TARGET_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {titleCase(t)}
                  </option>
                ))}
              </Select>
            </Field>
            {targetType === "project" ? (
              <div className="text-xs text-neutral-500 dark:text-neutral-400 self-end">
                Commenting on this project.
              </div>
            ) : targetType === "idea" ? (
              <Field label="Idea" htmlFor="comment-idea">
                <Select id="comment-idea" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                  <option value="">Pick an idea…</option>
                  {targets.ideas.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : targetType === "concept" ? (
              <Field label="Concept" htmlFor="comment-concept">
                <Select id="comment-concept" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                  <option value="">Pick a concept…</option>
                  {targets.concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Field label="Target record id" htmlFor="comment-target-id" hint="Open the record page to comment on it.">
                <Input id="comment-target-id" value={targetId} onChange={(e) => setTargetId(e.target.value)} placeholder="uuid" />
              </Field>
            )}
          </div>
          <Field label="Comment" htmlFor="comment-body">
            <Textarea id="comment-body" required maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy || body.trim().length === 0}>
            {busy ? "Posting…" : "Post comment"}
          </Button>
        </form>

        <div className="mt-4 space-y-2">
          {comments.length === 0 ? <Empty>No comments yet.</Empty> : null}
          {comments.map((c) => (
            <div key={c.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  <strong className="text-neutral-800 dark:text-neutral-200">{c.author?.displayName ?? "Member"}</strong> on{" "}
                  {titleCase(c.targetType)} · {formatDateTime(c.createdAt)}
                  {c.parentCommentId ? " · reply" : ""}
                </span>
                {c.authorId === currentUserId || canManage ? (
                  <Button size="sm" variant="ghost" onClick={() => void deleteComment(c.id)}>
                    Delete
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{c.body}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Activity history" subtitle="Append-only audit trail of real actions. Clients cannot insert or edit entries.">
        {loading ? <Loading /> : null}
        {!loading && activity.length === 0 ? <Empty>No activity recorded yet.</Empty> : null}
        <ul className="max-h-96 space-y-2 overflow-auto text-sm">
          {activity.map((a) => (
            <li key={a.id} className="rounded-md border border-neutral-200 p-2 dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <Badge tone="neutral">{titleCase(a.action)}</Badge>{" "}
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    by {a.actor?.displayName ?? "system"} · {formatDateTime(a.createdAt)}
                  </span>
                </span>
                {a.entityType ? (
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">{titleCase(a.entityType)}</span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
