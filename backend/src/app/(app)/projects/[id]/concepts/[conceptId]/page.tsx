"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, OriginBadge, PageHeader, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { ContentApprovalControls } from "@/components/content-approval-controls";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { ConceptView, DecisionView, ProjectView } from "@/lib/ui/types";

const EDITOR_ROLES = ["owner", "admin", "editor"];

export default function ConceptDetailPage() {
  const params = useParams<{ id: string; conceptId: string }>();
  const router = useRouter();
  const { id: projectId, conceptId } = params;
  const loader = useCallback(async () => {
    const [c, d, b, proj] = await Promise.all([
      apiFetch<ConceptView>(`/api/concepts/${conceptId}`),
      apiFetch<DecisionView[]>(`/api/concepts/${conceptId}/decisions`),
      apiFetch<{
        outgoing: Array<{ id: string; targetConceptId: string; branchReason: string | null; createdAt: string }>;
        incoming: Array<{ id: string; sourceConceptId: string; branchReason: string | null; createdAt: string }>;
      }>(`/api/concepts/${conceptId}/branches`),
      apiFetch<ProjectView>(`/api/projects/${projectId}`),
    ]);
    return { concept: c.data, decisions: d.data, outgoing: b.data.outgoing, incoming: b.data.incoming, project: proj.data };
  }, [conceptId, projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const concept = data?.concept ?? null;
  const project = data?.project ?? null;
  const decisions = data?.decisions ?? [];
  const outgoing = data?.outgoing ?? [];
  const incoming = data?.incoming ?? [];
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [differences, setDifferences] = useState("");
  const [benefits, setBenefits] = useState("");
  const [limitations, setLimitations] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [status, setStatus] = useState("draft");
  const [editing, setEditing] = useState(false);

  const [decTitle, setDecTitle] = useState("");
  const [decRationale, setDecRationale] = useState("");
  const [decOutcome, setDecOutcome] = useState("needs_revision");
  const [branchTitle, setBranchTitle] = useState("");
  const [branchDescription, setBranchDescription] = useState("");
  const [branchReason, setBranchReason] = useState("");
  const [selectReason, setSelectReason] = useState("");

  const canEdit = project ? EDITOR_ROLES.includes(project.role) : false;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function startEdit() {
    if (!concept) return;
    setTitle(concept.title);
    setDescription(concept.description);
    setDifferences(concept.differences ?? "");
    setBenefits(concept.benefits ?? "");
    setLimitations(concept.limitations ?? "");
    setNextSteps(concept.nextSteps ?? "");
    setStatus(concept.status);
    setEditing(true);
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      await apiFetch(`/api/concepts/${conceptId}`, {
        method: "PATCH",
        body: {
          title: title.trim(),
          description: description.trim(),
          differences: differences.trim() || null,
          benefits: benefits.trim() || null,
          limitations: limitations.trim() || null,
          nextSteps: nextSteps.trim() || null,
          status,
        },
      });
      setEditing(false);
      setNotice("Concept updated.");
    });
  }

  if (loading && !concept) return <Loading label="Loading concept…" />;
  if (!concept) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error ?? "Concept not found."}</Alert>
        <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
          Back to project
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={concept.title}
        description={
          <span>
            <OriginBadge origin={concept.origin} />
            {concept.origin === "ai_suggestion" && !concept.approvedAt ? <> <Badge tone="ai">Not approved by a human yet</Badge></> : null}
            {concept.approvedAt ? <> <Badge tone="success">Approved by a human</Badge></> : null}{" "}
            <Badge tone={concept.status === "active" ? "success" : concept.status === "archived" ? "neutral" : "info"}>
              {titleCase(concept.status)}
            </Badge>
            {concept.generationModel ? (
              <span className="text-xs text-neutral-500 dark:text-neutral-400"> · generated by {concept.generationModel}</span>
            ) : null}
          </span>
        }
        actions={
          <>
            {concept.ideaId ? (
              <Link href={`/projects/${projectId}/ideas/${concept.ideaId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
                Back to idea
              </Link>
            ) : null}
            {canEdit && !editing ? (
              <Button size="sm" variant="secondary" onClick={startEdit}>
                Edit concept
              </Button>
            ) : null}
            {canEdit ? (
              confirmDelete ? (
                <>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await apiFetch(`/api/concepts/${conceptId}`, { method: "DELETE" });
                        router.replace(`/projects/${projectId}`);
                      })
                    }
                  >
                    Confirm delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
                  Delete concept
                </Button>
              )
            ) : null}
          </>
        }
      />
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {editing ? (
        <Card title="Edit concept">
          <form onSubmit={(e) => void saveEdit(e)} className="space-y-2">
            <Field label="Title" htmlFor="c-title">
              <Input id="c-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Description" htmlFor="c-desc">
              <Textarea id="c-desc" required maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Differences" htmlFor="c-diff">
                <Textarea id="c-diff" value={differences} onChange={(e) => setDifferences(e.target.value)} />
              </Field>
              <Field label="Benefits" htmlFor="c-ben">
                <Textarea id="c-ben" value={benefits} onChange={(e) => setBenefits(e.target.value)} />
              </Field>
              <Field label="Limitations" htmlFor="c-lim">
                <Textarea id="c-lim" value={limitations} onChange={(e) => setLimitations(e.target.value)} />
              </Field>
              <Field label="Next steps" htmlFor="c-next">
                <Textarea id="c-next" value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} />
              </Field>
            </div>
            <Field label="Status" htmlFor="c-status">
              <Select id="c-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>Save</Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card
        title="Human approval"
        subtitle="AI-suggested concepts require an explicit, auditable human decision before they are treated as approved."
      >
        <ContentApprovalControls
          entityType="concept"
          entityId={concept.id}
          origin={concept.origin}
          approvedBy={concept.approvedBy}
          approvedAt={concept.approvedAt}
          canEdit={canEdit}
          onChanged={() => reload()}
        />
      </Card>

      <Card title="Concept details">
        <dl className="space-y-2 text-sm">
          <div><dt className="font-medium">Description</dt><dd className="whitespace-pre-wrap">{concept.description}</dd></div>
          {concept.differences ? <div><dt className="font-medium">Differences</dt><dd className="whitespace-pre-wrap">{concept.differences}</dd></div> : null}
          {concept.benefits ? <div><dt className="font-medium">Benefits</dt><dd className="whitespace-pre-wrap">{concept.benefits}</dd></div> : null}
          {concept.limitations ? <div><dt className="font-medium">Limitations</dt><dd className="whitespace-pre-wrap">{concept.limitations}</dd></div> : null}
          {concept.nextSteps ? <div><dt className="font-medium">Next steps</dt><dd className="whitespace-pre-wrap">{concept.nextSteps}</dd></div> : null}
          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            Created {formatDateTime(concept.createdAt)} · updated {formatDateTime(concept.updatedAt)}
            {concept.generationPromptVersion ? ` · prompt v${concept.generationPromptVersion}` : ""}
          </div>
        </dl>
      </Card>

      <Card title="Branching" subtitle="Append-only exploration tree: alternatives never overwrite the source concept.">
        {outgoing.length === 0 && incoming.length === 0 ? <Empty>No branches yet.</Empty> : null}
        {outgoing.length > 0 ? (
          <div className="text-sm">
            <h3 className="font-semibold">Branches from this concept</h3>
            <ul className="mt-1 list-disc pl-5">
              {outgoing.map((b) => (
                <li key={b.id}>
                  <Link href={`/projects/${projectId}/concepts/${b.targetConceptId}`} className="text-sky-700 underline dark:text-sky-300">
                    child concept {b.targetConceptId.slice(0, 8)}…
                  </Link>
                  {b.branchReason ? ` — ${b.branchReason}` : ""}
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-2"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await apiFetch(`/api/concepts/${conceptId}/branches/${b.id}`, { method: "DELETE" });
                          setNotice("Branch link removed; the child concept is preserved.");
                        })
                      }
                    >
                      Remove branch link
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {incoming.length > 0 ? (
          <div className="mt-2 text-sm">
            <h3 className="font-semibold">Branched from</h3>
            <ul className="mt-1 list-disc pl-5">
              {incoming.map((b) => (
                <li key={b.id}>
                  <Link href={`/projects/${projectId}/concepts/${b.sourceConceptId}`} className="text-sky-700 underline dark:text-sky-300">
                    parent concept {b.sourceConceptId.slice(0, 8)}…
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {canEdit ? (
          <form
            className="mt-3 space-y-2 rounded-md border border-neutral-200 p-3 dark:border-neutral-800"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await apiFetch(`/api/concepts/${conceptId}/branches`, {
                  method: "POST",
                  body: {
                    newConcept: { title: branchTitle.trim(), description: branchDescription.trim() },
                    ...(branchReason.trim() ? { branchReason: branchReason.trim() } : {}),
                  },
                });
                setBranchTitle("");
                setBranchDescription("");
                setBranchReason("");
                setNotice("Child concept created and branch recorded.");
              });
            }}
          >
            <h3 className="text-sm font-semibold">Branch into a new child concept</h3>
            <Field label="Child title" htmlFor="branch-title">
              <Input id="branch-title" required maxLength={200} value={branchTitle} onChange={(e) => setBranchTitle(e.target.value)} />
            </Field>
            <Field label="Child description" htmlFor="branch-description">
              <Textarea id="branch-description" required value={branchDescription} onChange={(e) => setBranchDescription(e.target.value)} />
            </Field>
            <Field label="Branch reason" htmlFor="branch-reason">
              <Input id="branch-reason" maxLength={3000} value={branchReason} onChange={(e) => setBranchReason(e.target.value)} />
            </Field>
            <Button type="submit" size="sm" disabled={busy}>Create branch</Button>
          </form>
        ) : null}
      </Card>

      <Card title="Decisions" subtitle="Append-only human decisions on this concept.">
        {canEdit ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await apiFetch(`/api/concepts/${conceptId}/decisions`, {
                  method: "POST",
                  body: { title: decTitle.trim(), rationale: decRationale.trim(), outcome: decOutcome },
                });
                setDecTitle("");
                setDecRationale("");
                setNotice("Decision recorded.");
              });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Decision title" htmlFor="dec-title">
                <Input id="dec-title" required maxLength={200} value={decTitle} onChange={(e) => setDecTitle(e.target.value)} />
              </Field>
              <Field label="Outcome" htmlFor="dec-outcome">
                <Select id="dec-outcome" value={decOutcome} onChange={(e) => setDecOutcome(e.target.value)}>
                  {["selected", "rejected", "needs_revision", "alternative_chosen"].map((o) => (
                    <option key={o} value={o}>{titleCase(o)}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Rationale" htmlFor="dec-rationale">
              <Textarea id="dec-rationale" required maxLength={5000} value={decRationale} onChange={(e) => setDecRationale(e.target.value)} />
            </Field>
            <Button type="submit" size="sm" disabled={busy}>Record decision</Button>
          </form>
        ) : null}
        {decisions.length === 0 ? <Empty>No decisions yet.</Empty> : <ul className="mt-3 space-y-2 text-sm">{decisions.map((d) => (
          <li key={d.id} className="rounded-md border border-neutral-200 p-2 dark:border-neutral-800">
            <Badge tone="neutral">{titleCase(d.outcome ?? "note")}</Badge> <strong>{d.title}</strong> — {d.rationale}{" "}
            <span className="text-xs text-neutral-500">{formatDateTime(d.decidedAt)}</span>
          </li>
        ))}</ul>}
      </Card>

      {canEdit ? (
        <Card title="Select this concept" subtitle="Records the current selection for the idea and a selected decision.">
          <div className="flex flex-wrap items-end gap-2">
            <Input placeholder="Reason" value={selectReason} onChange={(e) => setSelectReason(e.target.value)} className="max-w-md" />
            <Button
              disabled={busy || !selectReason.trim()}
              onClick={() =>
                void run(async () => {
                  await apiFetch(`/api/concepts/${conceptId}/selection`, { method: "POST", body: { reason: selectReason.trim() } });
                  setSelectReason("");
                  setNotice("Concept selected (human decision recorded).");
                })
              }
            >
              Select concept
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
