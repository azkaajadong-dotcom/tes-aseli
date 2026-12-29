"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Loading, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { AssistantQueryView } from "@/lib/ui/types";

export function AssistantTab({
  projectId,
  canAsk,
  ideas,
}: {
  projectId: string;
  canAsk: boolean;
  ideas: Array<{ id: string; title: string }>;
}) {
  const loader = useCallback(
    () => apiFetch<AssistantQueryView[]>(`/api/projects/${projectId}/assistant?pageSize=50&order=desc`).then((r) => r.data),
    [projectId],
  );
  const { data: historyData, loading, error: loadError, reload } = useApiQuery(loader);
  const history = historyData ?? [];
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<AssistantQueryView | null>(null);

  async function handleAsk(event: FormEvent) {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await postWithIdempotency<{ query: AssistantQueryView }>(
        `/api/projects/${projectId}/assistant`,
        { question: question.trim(), ...(ideaId ? { ideaId } : {}) },
        newIdempotencyKey(),
      );
      setLatest(result.data.query);
      setQuestion("");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const shown = latest ?? history[0] ?? null;

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}

      {canAsk ? (
        <Card
          title="Ask the project assistant"
          subtitle="Answers use ONLY a bounded, authorized context of this project's records. Citations are validated against the sources actually included; invented citations are removed."
        >
          <form onSubmit={(e) => void handleAsk(e)} className="space-y-3">
            <Field label="Question" htmlFor="assistant-question">
              <Textarea
                id="assistant-question"
                required
                maxLength={4000}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="What assumptions are still unvalidated? What does the lineage show?"
              />
            </Field>
            <Field label="Focus idea (optional)" htmlFor="assistant-idea">
              <Select id="assistant-idea" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
                <option value="">Whole project context</option>
                {ideas.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={busy || question.trim().length === 0}>
              {busy ? "Thinking…" : "Ask assistant"}
            </Button>
          </form>
        </Card>
      ) : (
        <Alert tone="info">Viewers can read previous answers; asking questions requires an editor role.</Alert>
      )}

      {shown ? (
        <Card
          title="Answer"
          subtitle={`${formatDateTime(shown.createdAt)} · model ${shown.modelId}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ai">AI suggestion — needs human review</Badge>
              <Badge tone="neutral">Confidence: {titleCase(shown.output.confidence.level)}</Badge>
            </div>
          }
        >
          <p className="whitespace-pre-wrap text-sm text-neutral-800 dark:text-neutral-200">{shown.output.answer}</p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            {shown.output.confidence.rationale}
          </p>
          {shown.output.limitations.length > 0 ? (
            <div className="mt-3">
              <h3 className="text-sm font-semibold">Limitations</h3>
              <ul className="list-disc pl-5 text-sm text-neutral-600 dark:text-neutral-400">
                {shown.output.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {shown.output.citations.length > 0 ? (
            <div className="mt-3">
              <h3 className="text-sm font-semibold">Sources cited from the project context</h3>
              <ul className="mt-1 space-y-1 text-sm">
                {shown.output.citations.map((c, i) => (
                  <li key={i}>
                    <Badge tone="neutral">{titleCase(c.sourceType)}</Badge> {c.note}{" "}
                    <span className="text-xs text-neutral-500">({c.sourceId.slice(0, 8)}…)</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">No stored records were cited.</p>
          )}
          {shown.rejectedCitations > 0 ? (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
              {shown.rejectedCitations} citation(s) referencing sources outside the supplied context were removed.
            </p>
          ) : null}
          {shown.contextTruncated ? (
            <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
              The project context was truncated to fit the configured context limit.
            </p>
          ) : null}
        </Card>
      ) : null}

      <Card title="Question history" subtitle="Every answer is stored as an immutable record with its provenance.">
        {loading ? <Loading label="Loading history…" /> : null}
        {!loading && history.length === 0 ? <Empty>No assistant questions yet.</Empty> : null}
        <ul className="space-y-2">
          {history.map((q) => (
            <li key={q.id}>
              <button
                type="button"
                onClick={() => setLatest(q)}
                className="w-full rounded-md border border-neutral-200 p-2 text-left text-sm hover:border-sky-300 dark:border-neutral-800 dark:hover:border-sky-700"
              >
                <span className="font-medium">{q.question}</span>
                <span className="mt-0.5 block text-xs text-neutral-500 dark:text-neutral-400">
                  {formatDateTime(q.createdAt)} · confidence {q.output.confidence.level} ·{" "}
                  {q.output.citations.length} citation(s)
                  {q.rejectedCitations > 0 ? ` · ${q.rejectedCitations} rejected` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
