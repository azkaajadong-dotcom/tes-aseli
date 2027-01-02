"use client";

import { useCallback, useState, type FormEvent } from "react";
import { safeHttpUrl } from "@/lib/url";
import Link from "next/link";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, OriginBadge, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { ReferenceSuggestionView, ReferenceView } from "@/lib/ui/types";

export function ReferencesTab({
  projectId,
  canEdit,
  ideas,
}: {
  projectId: string;
  canEdit: boolean;
  ideas: Array<{ id: string; title: string }>;
}) {
  const loader = useCallback(async () => {
    const [refs, sugg] = await Promise.all([
      apiFetch<ReferenceView[]>(`/api/projects/${projectId}/references?pageSize=100&order=desc`),
      apiFetch<ReferenceSuggestionView[]>(`/api/projects/${projectId}/references/discover?pageSize=100`),
    ]);
    return { references: refs.data, suggestions: sugg.data };
  }, [projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const references = data?.references ?? [];
  const suggestions = data?.suggestions ?? [];
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [sourceType, setSourceType] = useState("web");
  const [sourceUrl, setSourceUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [publication, setPublication] = useState("");
  const [summary, setSummary] = useState("");
  const [ideaId, setIdeaId] = useState("");
  const [sourceSuggestionId, setSourceSuggestionId] = useState("");

  const [discoverIdeaId, setDiscoverIdeaId] = useState("");
  const [keywords, setKeywords] = useState("");
  const [industry, setIndustry] = useState("");

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const hasSource = sourceUrl.trim() || author.trim() || publication.trim();
      if (!hasSource) {
        setError("A reference needs at least one real source identifier: URL, author or publication.");
        return;
      }
      await apiFetch<ReferenceView>(`/api/projects/${projectId}/references`, {
        method: "POST",
        body: {
          title: title.trim(),
          sourceType: sourceType.trim() || "web",
          sourceUrl: sourceUrl.trim() || null,
          author: author.trim() || null,
          publication: publication.trim() || null,
          summary: summary.trim() || null,
          ideaId: ideaId || null,
          ...(sourceSuggestionId ? { sourceSuggestionId } : {}),
        },
      });
      setTitle("");
      setSourceUrl("");
      setAuthor("");
      setPublication("");
      setSummary("");
      setIdeaId("");
      setSourceSuggestionId("");
      setNotice("Reference recorded. It stays pending until a human approves it.");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscover(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const keywordsList = keywords
        .split(",")
        .map((k) => k.trim())
        .filter((k) => k.length > 0);
      const result = await postWithIdempotency<{ suggestions: ReferenceSuggestionView[] }>(
        `/api/projects/${projectId}/references/discover`,
        {
          ...(discoverIdeaId ? { ideaId: discoverIdeaId } : {}),
          ...(keywordsList.length > 0 ? { searchKeywords: keywordsList } : {}),
          ...(industry.trim() ? { industry: industry.trim() } : {}),
        },
        newIdempotencyKey(),
      );
      setNotice(
        `AI suggested ${result.data.suggestions.length} research lead(s). These are NOT references — no URLs are invented; verify a real source and record it yourself.`,
      );
      setKeywords("");
      setIndustry("");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function decide(referenceId: string, decision: "approve" | "reject") {
    setError(null);
    try {
      await apiFetch(`/api/references/${referenceId}/decision`, { method: "POST", body: { decision } });
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {canEdit ? (
        <>
          <Card
            title="Record a reference"
            subtitle="A reference must carry real source information (URL, author or publication). Humans record sources — AI never invents one."
          >
            <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Title" htmlFor="ref-title">
                <Input id="ref-title" required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
              </Field>
              <Field label="Source type" htmlFor="ref-type" hint="e.g. academic, web, book, standard">
                <Input id="ref-type" maxLength={60} value={sourceType} onChange={(e) => setSourceType(e.target.value)} />
              </Field>
              <Field label="Source URL (optional)" htmlFor="ref-url">
                <Input id="ref-url" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" />
              </Field>
              <Field label="Author (optional)" htmlFor="ref-author">
                <Input id="ref-author" maxLength={300} value={author} onChange={(e) => setAuthor(e.target.value)} />
              </Field>
              <Field label="Publication (optional)" htmlFor="ref-pub">
                <Input id="ref-pub" maxLength={300} value={publication} onChange={(e) => setPublication(e.target.value)} />
              </Field>
              <Field label="Related idea (optional)" htmlFor="ref-idea">
                <Select id="ref-idea" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
                  <option value="">No specific idea</option>
                  {ideas.map((idea) => (
                    <option key={idea.id} value={idea.id}>
                      {idea.title}
                    </option>
                  ))}
                </Select>
              </Field>
              {suggestions.length > 0 ? (
                <Field label="Created from AI lead (optional)" htmlFor="ref-sugg" hint="Marks the reference origin as ai_suggestion (still pending approval).">
                  <Select id="ref-sugg" value={sourceSuggestionId} onChange={(e) => setSourceSuggestionId(e.target.value)}>
                    <option value="">Not from a suggestion</option>
                    {suggestions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <div className="sm:col-span-2">
                <Field label="Summary (optional)" htmlFor="ref-summary">
                  <Textarea id="ref-summary" maxLength={5000} value={summary} onChange={(e) => setSummary(e.target.value)} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={busy || title.trim().length === 0}>
                  {busy ? "Saving…" : "Add reference"}
                </Button>
              </div>
            </form>
          </Card>

          <Card
            title="Discover reference leads (AI)"
            subtitle="The assistant proposes kinds of sources and verification steps only — it has no browsing capability and never fabricates URLs, authors or publications."
          >
            <form onSubmit={(e) => void handleDiscover(e)} className="grid gap-3 sm:grid-cols-3">
              <Field label="Idea context (optional)" htmlFor="disc-idea">
                <Select id="disc-idea" value={discoverIdeaId} onChange={(e) => setDiscoverIdeaId(e.target.value)}>
                  <option value="">Whole project</option>
                  {ideas.map((idea) => (
                    <option key={idea.id} value={idea.id}>
                      {idea.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Search keywords (comma separated)" htmlFor="disc-keywords">
                <Input id="disc-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
              </Field>
              <Field label="Industry (optional)" htmlFor="disc-industry">
                <Input id="disc-industry" value={industry} onChange={(e) => setIndustry(e.target.value)} />
              </Field>
              <div className="sm:col-span-3">
                <Button type="submit" disabled={busy}>
                  {busy ? "Working…" : "Suggest reference leads"}
                </Button>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {loading ? <Loading label="Loading references…" /> : null}

      {suggestions.length > 0 ? (
        <Card title="AI reference leads (not references)" subtitle="A human must verify a real source before it becomes a reference.">
          <ul className="space-y-3">
            {suggestions.map((s) => (
              <li key={s.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong className="text-sm">{s.title}</strong>
                  <div className="flex items-center gap-2">
                    <OriginBadge origin="ai_suggestion" />
                    <Badge tone="neutral">{titleCase(s.sourceType)}</Badge>
                  </div>
                </div>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{s.relevanceExplanation}</p>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
                  <span className="font-medium">Look for:</span> {s.whatToLookFor}
                </p>
                {s.verificationSteps.length > 0 ? (
                  <div className="mt-1 text-sm">
                    <span className="font-medium">Verify:</span>
                    <ul className="list-disc pl-5 text-neutral-600 dark:text-neutral-400">
                      {s.verificationSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {s.searchKeywords.length > 0 ? (
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    Keywords: {s.searchKeywords.join(", ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {!loading && references.length === 0 ? <Empty>No references yet.</Empty> : null}
      <div className="space-y-3">
        {references.map((ref) => (
          <div
            key={ref.id}
            className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <Link href={`/projects/${projectId}/references/${ref.id}`} className="text-base font-semibold hover:underline">
                {ref.title}
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                <OriginBadge origin={ref.origin} />
                <Badge tone={ref.status === "approved" ? "success" : ref.status === "rejected" ? "danger" : "warning"}>
                  {titleCase(ref.status)}
                </Badge>
                {ref.approvedBy ? <span className="text-xs text-neutral-500">approved by a human</span> : null}
              </div>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {titleCase(ref.sourceType)}
              {ref.author ? ` · ${ref.author}` : ""}
              {ref.publication ? ` · ${ref.publication}` : ""}
              {safeHttpUrl(ref.sourceUrl) ? (
                <>
                  {" · "}
                  <a href={safeHttpUrl(ref.sourceUrl)!} target="_blank" rel="noreferrer noopener" className="text-sky-700 underline dark:text-sky-300">
                    source link
                  </a>
                </>
              ) : null}
            </p>
            {ref.summary ? <p className="mt-1 line-clamp-2 text-sm text-neutral-600 dark:text-neutral-400">{ref.summary}</p> : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link href={`/projects/${projectId}/references/${ref.id}`} className="text-sm text-sky-700 hover:underline dark:text-sky-300">
                Open reference & extracted elements
              </Link>
              {canEdit && ref.status !== "approved" ? (
                <Button size="sm" variant="secondary" onClick={() => void decide(ref.id, "approve")}>
                  Approve (human decision)
                </Button>
              ) : null}
              {canEdit && ref.status !== "rejected" ? (
                <Button size="sm" variant="ghost" onClick={() => void decide(ref.id, "reject")}>
                  Reject
                </Button>
              ) : null}
              <span className="text-xs text-neutral-500 dark:text-neutral-400">{formatDateTime(ref.createdAt)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
