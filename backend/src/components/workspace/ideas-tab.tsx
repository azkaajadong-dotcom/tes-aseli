"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Textarea } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { IdeaView } from "@/lib/ui/types";

export function IdeasTab({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const ideasLoader = useCallback(
    () => apiFetch<IdeaView[]>(`/api/projects/${projectId}/ideas?sort=updated_at&order=desc&pageSize=100`).then((r) => r.data),
    [projectId],
  );
  const { data: ideasData, loading, error: loadError, reload } = useApiQuery(ideasLoader);
  const ideas = ideasData ?? [];
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [rawIdea, setRawIdea] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [targetUsers, setTargetUsers] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch<IdeaView>(`/api/projects/${projectId}/ideas`, {
        method: "POST",
        body: {
          title: title.trim(),
          rawIdea: rawIdea.trim(),
          problemDescription: problemDescription.trim() || null,
          targetUsers: targetUsers.trim() || null,
        },
      });
      setTitle("");
      setRawIdea("");
      setProblemDescription("");
      setTargetUsers("");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {canEdit ? (
        <Card title="New idea" subtitle="Each content edit creates an immutable new version (history is kept).">
          {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
          <form onSubmit={(e) => void handleCreate(e)} className="mt-2 space-y-3">
            <Field label="Title" htmlFor="idea-title">
              <Input
                id="idea-title"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Raw idea" htmlFor="idea-raw">
              <Textarea
                id="idea-raw"
                required
                maxLength={10000}
                value={rawIdea}
                onChange={(e) => setRawIdea(e.target.value)}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Problem description (optional)" htmlFor="idea-problem">
                <Textarea
                  id="idea-problem"
                  value={problemDescription}
                  maxLength={5000}
                  onChange={(e) => setProblemDescription(e.target.value)}
                />
              </Field>
              <Field label="Target users (optional)" htmlFor="idea-users">
                <Textarea
                  id="idea-users"
                  value={targetUsers}
                  maxLength={2000}
                  onChange={(e) => setTargetUsers(e.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" disabled={busy || title.trim().length === 0 || rawIdea.trim().length === 0}>
              {busy ? "Creating…" : "Create idea"}
            </Button>
          </form>
        </Card>
      ) : (
        <Alert tone="info">Viewers can read ideas but cannot create or edit them.</Alert>
      )}

      {loading ? <Loading label="Loading ideas…" /> : null}
      {!loading && ideas.length === 0 ? <Empty>No ideas in this project yet.</Empty> : null}
      <div className="space-y-3">
        {ideas.map((idea) => (
          <Link
            key={idea.id}
            href={`/projects/${projectId}/ideas/${idea.id}`}
            className="block rounded-lg border border-neutral-200 bg-white p-4 hover:border-sky-300 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-sky-700"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-base font-semibold">{idea.title}</h3>
              <div className="flex items-center gap-2">
                <Badge tone={idea.status === "active" ? "success" : idea.status === "archived" ? "neutral" : "info"}>
                  {titleCase(idea.status)}
                </Badge>
                <Badge tone="neutral">v{idea.currentVersion}</Badge>
              </div>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-neutral-600 dark:text-neutral-400">{idea.rawIdea}</p>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              Updated {formatDateTime(idea.updatedAt)}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
