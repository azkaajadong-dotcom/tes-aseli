"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Alert,
  ApprovalBadge,
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Input,
  Loading,
  OriginBadge,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { ContentApprovalControls } from "@/components/content-approval-controls";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type {
  AnalysisRunView,
  ConceptView,
  DecisionView,
  IdeaVersionView,
  IdeaView,
  LineageNodeView,
  ProjectView,
  ReviewView,
} from "@/lib/ui/types";

type TabKey = "overview" | "versions" | "analyses" | "concepts" | "decisions";

const EDITOR_ROLES = ["owner", "admin", "editor"];

export default function IdeaDetailPage() {
  const params = useParams<{ id: string; ideaId: string }>();
  const { id: projectId, ideaId } = params;
  const [tab, setTab] = useState<TabKey>("overview");
  const loader = useCallback(async () => {
    const [i, v, a, p, d, c, proj] = await Promise.all([
      apiFetch<IdeaView>(`/api/ideas/${ideaId}`),
      apiFetch<IdeaVersionView[]>(`/api/ideas/${ideaId}/versions`),
      apiFetch<AnalysisRunView[]>(`/api/ideas/${ideaId}/analysis?pageSize=50&order=desc`),
      apiFetch<AnalysisRunView[]>(`/api/ideas/${ideaId}/problem-identification?pageSize=50&order=desc`),
      apiFetch<AnalysisRunView[]>(`/api/ideas/${ideaId}/dna?pageSize=50&order=desc`),
      apiFetch<ConceptView[]>(`/api/ideas/${ideaId}/concepts?pageSize=100&order=desc`),
      apiFetch<ProjectView>(`/api/projects/${projectId}`),
    ]);
    return {
      idea: i.data,
      versions: v.data,
      analyses: a.data,
      problemAnalyses: p.data,
      dnaAnalyses: d.data,
      concepts: c.data,
      project: proj.data,
    };
  }, [ideaId, projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const idea = data?.idea ?? null;
  const versions = data?.versions ?? [];
  const analyses = data?.analyses ?? [];
  const problemAnalyses = data?.problemAnalyses ?? [];
  const dnaAnalyses = data?.dnaAnalyses ?? [];
  const concepts = data?.concepts ?? [];
  const project = data?.project ?? null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // edit idea form
  const [editTitle, setEditTitle] = useState("");
  const [editRaw, setEditRaw] = useState("");
  const [editProblem, setEditProblem] = useState("");
  const [editUsers, setEditUsers] = useState("");
  const [editStatus, setEditStatus] = useState("draft");
  const [editing, setEditing] = useState(false);
  const [changeSummary, setChangeSummary] = useState("");

  const canEdit = project ? EDITOR_ROLES.includes(project.role) : false;
  const isOwner = project?.role === "owner";
  const ideaIsArchived = idea?.status === "archived";
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();

  async function deleteIdea() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/ideas/${ideaId}`, { method: "DELETE" });
      router.replace(`/projects/${projectId}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  function startEdit() {
    if (!idea) return;
    setEditTitle(idea.title);
    setEditRaw(idea.rawIdea);
    setEditProblem(idea.problemDescription ?? "");
    setEditUsers(idea.targetUsers ?? "");
    setEditStatus(idea.status);
    setChangeSummary("");
    setEditing(true);
  }

  async function saveIdea(event: FormEvent) {
    event.preventDefault();
    if (!idea) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/ideas/${ideaId}`, {
        method: "PATCH",
        body: {
          title: editTitle.trim(),
          rawIdea: editRaw.trim(),
          problemDescription: editProblem.trim() || null,
          targetUsers: editUsers.trim() || null,
          status: editStatus,
        },
      });
      setEditing(false);
      setNotice(
        editTitle.trim() !== idea.title || editRaw.trim() !== idea.rawIdea || (editProblem.trim() || null) !== idea.problemDescription || (editUsers.trim() || null) !== idea.targetUsers
          ? "Idea saved. A new immutable version was recorded by the database trigger."
          : "Idea saved.",
      );
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function runAnalysis(kind: "analysis" | "problem-identification" | "dna") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const path =
        kind === "analysis"
          ? `/api/ideas/${ideaId}/analysis`
          : kind === "problem-identification"
            ? `/api/ideas/${ideaId}/problem-identification`
            : `/api/ideas/${ideaId}/dna`;
      const label = kind === "analysis" ? "idea analysis" : kind === "problem-identification" ? "problem identification" : "Idea DNA";
      await postWithIdempotency(path, {}, newIdempotencyKey());
      setNotice(`A new immutable ${label} run was recorded as an AI suggestion (pending human review).`);
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function reviewAnalysis(analysisId: string, decision: "accepted" | "rejected" | "revision_requested", rationale: string) {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/analyses/${analysisId}/reviews`, { method: "POST", body: { decision, rationale } });
      setNotice("Review decision recorded. The AI output itself is never modified.");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (loading && !idea) return <Loading label="Loading idea…" />;
  if (!idea) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error ?? loadError ?? "Idea not found."}</Alert>
        <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
          Back to project
        </Link>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "overview", label: "Overview" },
    { key: "versions", label: `Versions (${versions.length})` },
    { key: "analyses", label: "AI analyses & review" },
    { key: "concepts", label: `Concepts (${concepts.length})` },
    { key: "decisions", label: "Decisions & selection" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={idea.title}
        description={
          <span>
            <Badge tone={idea.status === "active" ? "success" : idea.status === "archived" ? "neutral" : "info"}>
              {titleCase(idea.status)}
            </Badge>{" "}
            <Badge tone="neutral">Version {idea.currentVersion}</Badge>{" "}
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Updated {formatDateTime(idea.updatedAt)}
            </span>
          </span>
        }
        actions={
          <>
            <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
              Back to project
            </Link>
            {canEdit && !editing ? (
              <Button size="sm" variant="secondary" onClick={startEdit}>
                Edit idea
              </Button>
            ) : null}
            {isOwner && !editing ? (
              confirmDelete ? (
                <>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void deleteIdea()}>
                    Confirm delete idea
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
                  Delete idea
                </Button>
              )
            ) : null}
          </>
        }
      />

      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {editing ? (
        <Card title="Edit idea" subtitle="Content edits create a new immutable version. The history is never overwritten.">
          <form onSubmit={(e) => void saveIdea(e)} className="space-y-3">
            <Field label="Title" htmlFor="edit-idea-title">
              <Input id="edit-idea-title" required maxLength={200} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </Field>
            <Field label="Raw idea" htmlFor="edit-idea-raw">
              <Textarea id="edit-idea-raw" required maxLength={10000} value={editRaw} onChange={(e) => setEditRaw(e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Problem description" htmlFor="edit-idea-problem">
                <Textarea id="edit-idea-problem" maxLength={5000} value={editProblem} onChange={(e) => setEditProblem(e.target.value)} />
              </Field>
              <Field label="Target users" htmlFor="edit-idea-users">
                <Textarea id="edit-idea-users" maxLength={2000} value={editUsers} onChange={(e) => setEditUsers(e.target.value)} />
              </Field>
            </div>
            <Field label="Status" htmlFor="edit-idea-status">
              <Select id="edit-idea-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save idea"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
            <input type="hidden" value={changeSummary} onChange={(e) => setChangeSummary(e.target.value)} />
          </form>
        </Card>
      ) : null}

      <nav className="flex flex-wrap gap-1 border-b border-neutral-200 pb-1 dark:border-neutral-800" aria-label="Idea sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-t-md px-3 py-1.5 text-sm font-medium ${
              tab === t.key
                ? "border-b-2 border-sky-600 text-sky-800 dark:text-sky-300"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" ? (
        <Card title="Idea" subtitle={`Version ${idea.currentVersion} is immutable and pinned for analyses and concepts.`}>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="font-medium text-neutral-700 dark:text-neutral-300">Raw idea</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">{idea.rawIdea}</dd>
            </div>
            <div>
              <dt className="font-medium text-neutral-700 dark:text-neutral-300">Problem description</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
                {idea.problemDescription ?? "Not recorded."}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-neutral-700 dark:text-neutral-300">Target users</dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-neutral-800 dark:text-neutral-200">
                {idea.targetUsers ?? "Not recorded."}
              </dd>
            </div>
          </dl>
        </Card>
      ) : null}

      {tab === "versions" ? (
        <Card title="Version history" subtitle="Immutable snapshots created automatically whenever the idea content changes.">
          <ol className="space-y-3">
            {versions.map((v) => (
              <li key={v.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">
                    Version {v.versionNumber}: {v.title}
                  </strong>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {formatDateTime(v.createdAt)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-300">{v.rawIdea}</p>
                {v.changeSummary ? (
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Change: {v.changeSummary}</p>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      {tab === "analyses" ? (
        <div className="space-y-4">
          {canEdit && ideaIsArchived ? (
            <Alert tone="warning">Archived ideas cannot be analysed. Set the status back to draft or active first.</Alert>
          ) : null}
          {canEdit ? (
            <Card title="Run AI analysis" subtitle="Each run is pinned to the current immutable version and recorded as an AI suggestion requiring human review.">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy || ideaIsArchived} onClick={() => void runAnalysis("analysis")}>
                  Idea analysis
                </Button>
                <Button size="sm" variant="secondary" disabled={busy || ideaIsArchived} onClick={() => void runAnalysis("problem-identification")}>
                  Problem identification
                </Button>
                <Button size="sm" variant="secondary" disabled={busy || ideaIsArchived} onClick={() => void runAnalysis("dna")}>
                  Idea DNA
                </Button>
              </div>
            </Card>
          ) : null}
          <AnalysisSection title="Idea analysis" runs={analyses} canReview={canEdit} onReview={reviewAnalysis} />
          <AnalysisSection title="Problem identification" runs={problemAnalyses} canReview={canEdit} onReview={reviewAnalysis} />
          <AnalysisSection title="Idea DNA" runs={dnaAnalyses} canReview={canEdit} onReview={reviewAnalysis} />
        </div>
      ) : null}

      {tab === "concepts" ? (
        <ConceptsSection
          projectId={projectId}
          ideaId={ideaId}
          concepts={concepts}
          canEdit={canEdit}
          ideaIsArchived={ideaIsArchived}
          onChanged={async () => reload()}
        />
      ) : null}

      {tab === "decisions" ? (
        <DecisionsSection projectId={projectId} concepts={concepts} conceptIds={concepts.map((c) => c.id)} onChanged={async () => reload()} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Analyses with human review
// ---------------------------------------------------------------------------

function AnalysisSection({
  title,
  runs,
  canReview,
  onReview,
}: {
  title: string;
  runs: AnalysisRunView[];
  canReview: boolean;
  onReview: (id: string, decision: "accepted" | "rejected" | "revision_requested", rationale: string) => Promise<void>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, ReviewView[]>>({});
  const [rationale, setRationale] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggle(runId: string) {
    if (openId === runId) {
      setOpenId(null);
      return;
    }
    setOpenId(runId);
    try {
      const result = await apiFetch<ReviewView[]>(`/api/analyses/${runId}/reviews?pageSize=50&order=desc`);
      setReviews((prev) => ({ ...prev, [runId]: result.data }));
    } catch {
      setReviews((prev) => ({ ...prev, [runId]: [] }));
    }
  }

  async function submitReview(runId: string, decision: "accepted" | "rejected" | "revision_requested") {
    const text = (rationale[runId] ?? "").trim();
    if (!text) return;
    setBusyId(runId);
    try {
      await onReview(runId, decision, text);
      setRationale((prev) => ({ ...prev, [runId]: "" }));
      const result = await apiFetch<ReviewView[]>(`/api/analyses/${runId}/reviews?pageSize=50&order=desc`);
      setReviews((prev) => ({ ...prev, [runId]: result.data }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card title={title}>
      {runs.length === 0 ? (
        <Empty>No runs yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {runs.map((run) => (
            <li key={run.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <OriginBadge origin={run.origin} />
                  <ApprovalBadge origin={run.origin} approvalStatus={reviewStatusToApproval(run.reviewStatus)} />
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    version {run.ideaVersionNumber ?? "?"} · {run.modelId} · prompt {run.promptVersion}
                  </span>
                </div>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">{formatDateTime(run.createdAt)}</span>
              </div>
              <button
                type="button"
                className="mt-2 text-sm text-sky-700 underline dark:text-sky-300"
                onClick={() => void toggle(run.id)}
              >
                {openId === run.id ? "Hide output & review" : "View output & review"}
              </button>
              {openId === run.id ? (
                <div className="mt-3 space-y-3">
                  <AnalysisOutput type={run.analysisType} output={run.output} />
                  {canReview ? (
                    <div className="space-y-2 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                      <Field label="Review rationale (required)" htmlFor={`rationale-${run.id}`}>
                        <Textarea
                          id={`rationale-${run.id}`}
                          value={rationale[run.id] ?? ""}
                          onChange={(e) => setRationale((prev) => ({ ...prev, [run.id]: e.target.value }))}
                          placeholder="Why do you accept, reject or request a revision?"
                        />
                      </Field>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={busyId === run.id || !(rationale[run.id] ?? "").trim()} onClick={() => void submitReview(run.id, "accepted")}>
                          Accept (human decision)
                        </Button>
                        <Button size="sm" variant="secondary" disabled={busyId === run.id || !(rationale[run.id] ?? "").trim()} onClick={() => void submitReview(run.id, "revision_requested")}>
                          Request revision
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busyId === run.id || !(rationale[run.id] ?? "").trim()} onClick={() => void submitReview(run.id, "rejected")}>
                          Reject
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  <div>
                    <h4 className="text-sm font-semibold">Review history (append-only)</h4>
                    {(reviews[run.id] ?? []).length === 0 ? (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">No review decisions yet.</p>
                    ) : (
                      <ul className="mt-1 space-y-1 text-sm">
                        {(reviews[run.id] ?? []).map((r) => (
                          <li key={r.id}>
                            <Badge tone={r.decision === "accepted" ? "success" : r.decision === "rejected" ? "danger" : "warning"}>
                              {titleCase(r.decision)}
                            </Badge>{" "}
                            {r.rationale}{" "}
                            <span className="text-xs text-neutral-500">{formatDateTime(r.createdAt)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function reviewStatusToApproval(status: string): string {
  if (status === "accepted") return "approved";
  if (status === "rejected") return "rejected";
  return "pending";
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Render the persisted analysis output without inventing anything. */
function AnalysisOutput({ type, output }: { type: string; output: Record<string, unknown> }) {
  if (type === "problem_identification") {
    const affected = Array.isArray(output.affectedGroups) ? (output.affectedGroups as Array<Record<string, unknown>>) : [];
    const painPoints = Array.isArray(output.painPoints) ? (output.painPoints as Array<Record<string, unknown>>) : [];
    const evidence = Array.isArray(output.evidence) ? (output.evidence as Array<Record<string, unknown>>) : [];
    const assumptions = Array.isArray(output.assumptions) ? (output.assumptions as Array<Record<string, unknown>>) : [];
    return (
      <div className="space-y-2 text-sm">
        <p><strong>Core problem:</strong> {str(output.coreProblem)}</p>
        <p><strong>Problem statement:</strong> {str(output.problemStatement)}</p>
        <p><strong>Context:</strong> {str(output.problemContext)}</p>
        {affected.length > 0 ? (
          <div>
            <strong>Affected groups:</strong>
            <ul className="list-disc pl-5">
              {affected.map((g, i) => (
                <li key={i}>{str(g.group)} — {str(g.description)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {painPoints.length > 0 ? (
          <div>
            <strong>Pain points:</strong>
            <ul className="list-disc pl-5">
              {painPoints.map((p, i) => (
                <li key={i}>{str(p.painPoint)} ({str(p.affectedGroup)}): {str(p.description)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {assumptions.length > 0 ? (
          <div>
            <strong>Assumptions:</strong>
            <ul className="list-disc pl-5">
              {assumptions.map((a, i) => (
                <li key={i}>{str(a.assumption)} — {str(a.rationale)}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {evidence.length > 0 ? (
          <div>
            <strong>Evidence (as stated, not verified):</strong>
            <ul className="list-disc pl-5">
              {evidence.map((e, i) => (
                <li key={i}>{str(e.claim)} — strength {str(e.supportStrength)}{e.source ? ` (source: ${String(e.source)})` : " (no source)"}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {list(output.validationQuestions).length > 0 ? (
          <div>
            <strong>Questions to validate:</strong>
            <ul className="list-disc pl-5">
              {list(output.validationQuestions).map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          </div>
        ) : null}
        {list(output.limitations).length > 0 ? (
          <div>
            <strong>Limitations:</strong>
            <ul className="list-disc pl-5">
              {list(output.limitations).map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          </div>
        ) : null}
      </div>
    );
  }
  if (type === "idea_dna") {
    const attrs = (key: string) => (Array.isArray(output[key]) ? (output[key] as Array<Record<string, unknown>>) : []);
    return (
      <div className="space-y-2 text-sm">
        <p><strong>Core purpose:</strong> {str(output.corePurpose)}</p>
        <p><strong>Fundamental mechanism:</strong> {str(output.fundamentalMechanism)}</p>
        {["keyAttributes", "functionalCharacteristics", "experientialCharacteristics"].map((key) =>
          attrs(key).length > 0 ? (
            <div key={key}>
              <strong>{titleCase(key)}:</strong>
              <ul className="list-disc pl-5">
                {attrs(key).map((a, i) => (
                  <li key={i}>{str(a.attribute)} — {str(a.description)} <Badge tone={a.basis === "user_provided" ? "info" : "ai"}>{titleCase(str(a.basis))}</Badge></li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
        {list(output.differentiatingElements).length > 0 ? (
          <div><strong>Differentiating elements:</strong><ul className="list-disc pl-5">{list(output.differentiatingElements).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        ) : null}
        {list(output.transformationDirections).length > 0 ? (
          <div><strong>Transformation directions:</strong><ul className="list-disc pl-5">{list(output.transformationDirections).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        ) : null}
        {list(output.constraints).length > 0 ? (
          <div><strong>Constraints:</strong><ul className="list-disc pl-5">{list(output.constraints).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        ) : null}
      </div>
    );
  }
  // idea_analysis (default)
  return (
    <div className="space-y-2 text-sm">
      <p><strong>Summary:</strong> {str(output.summary)}</p>
      <p><strong>Purpose:</strong> {str(output.purpose)}</p>
      <p><strong>Problem space:</strong> {str(output.problemSpace)}</p>
      {list(output.targetAudience).length > 0 ? (
        <div><strong>Target audience:</strong><ul className="list-disc pl-5">{list(output.targetAudience).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
      {list(output.keyCharacteristics).length > 0 ? (
        <div><strong>Key characteristics:</strong><ul className="list-disc pl-5">{list(output.keyCharacteristics).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
      {list(output.potentialStrengths).length > 0 ? (
        <div><strong>Potential strengths:</strong><ul className="list-disc pl-5">{list(output.potentialStrengths).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
      {list(output.assumptionsToValidate).length > 0 ? (
        <div><strong>Assumptions to validate:</strong><ul className="list-disc pl-5">{list(output.assumptionsToValidate).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
      {list(output.uncertainties).length > 0 ? (
        <div><strong>Uncertainties:</strong><ul className="list-disc pl-5">{list(output.uncertainties).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
      {list(output.explorationQuestions).length > 0 ? (
        <div><strong>Exploration questions:</strong><ul className="list-disc pl-5">{list(output.explorationQuestions).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Concepts: create, AI generate, branch, compare, select, decide
// ---------------------------------------------------------------------------

function ConceptsSection({
  projectId,
  ideaId,
  concepts,
  canEdit,
  ideaIsArchived,
  onChanged,
}: {
  projectId: string;
  ideaId: string;
  concepts: ConceptView[];
  canEdit: boolean;
  ideaIsArchived: boolean;
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // manual create
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [differences, setDifferences] = useState("");
  const [benefits, setBenefits] = useState("");
  const [limitations, setLimitations] = useState("");
  const [nextSteps, setNextSteps] = useState("");

  // AI generation
  const [genCount, setGenCount] = useState("3");
  const [genInstructions, setGenInstructions] = useState("");
  const [dnaId, setDnaId] = useState("");
  const [dnaOptions, setDnaOptions] = useState<AnalysisRunView[]>([]);
  const [problemId, setProblemId] = useState("");
  const [problemOptions, setProblemOptions] = useState<AnalysisRunView[]>([]);
  const [elementIds, setElementIds] = useState<string[]>([]);
  const [elementOptions, setElementOptions] = useState<Array<{ id: string; label: string; elementType: string; origin: string }>>([]);

  // compare
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [comparison, setComparison] = useState<Array<{ id: string; title: string; description: string; differences: string | null; benefits: string | null; limitations: string | null; nextSteps: string | null }> | null>(null);

  useEffect(() => {
    apiFetch<AnalysisRunView[]>(`/api/ideas/${ideaId}/dna?pageSize=20&order=desc`)
      .then((r) => setDnaOptions(r.data))
      .catch(() => setDnaOptions([]));
    apiFetch<AnalysisRunView[]>(`/api/ideas/${ideaId}/problem-identification?pageSize=20&order=desc`)
      .then((r) => setProblemOptions(r.data))
      .catch(() => setProblemOptions([]));
    // Only elements usable as generation input are offered: human-created or
    // human-approved AI-extracted elements.
    apiFetch<Array<{ id: string; label: string; elementType: string; origin: string }>>(
      `/api/projects/${projectId}/elements?pageSize=100&usableOnly=true&order=desc`,
    )
      .then((r) => setElementOptions(r.data))
      .catch(() => setElementOptions([]));
  }, [ideaId, projectId]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function compare() {
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ concepts: Array<{ id: string; title: string; description: string; differences: string | null; benefits: string | null; limitations: string | null; nextSteps: string | null }> }>(
        `/api/projects/${projectId}/concepts/compare`,
        { method: "POST", body: { conceptIds: selectedForCompare } },
      );
      setComparison(result.data.concepts);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {canEdit ? (
        <Card title="Concept exploration" subtitle="AI-generated concepts are AI suggestions (never auto-approved). You can also add a concept manually.">
          <div className="space-y-3">
            <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <h3 className="text-sm font-semibold">Generate concepts with AI</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <Field label="Count (1–5)" htmlFor="gen-count">
                  <Select id="gen-count" value={genCount} onChange={(e) => setGenCount(e.target.value)}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Use problem identification (optional)" htmlFor="gen-problem">
                  <Select id="gen-problem" value={problemId} onChange={(e) => setProblemId(e.target.value)}>
                    <option value="">None</option>
                    {problemOptions.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.reviewStatus === "rejected" || p.reviewStatus === "revised"}>
                        v{p.ideaVersionNumber ?? "?"} · {titleCase(p.reviewStatus)} · {formatDateTime(p.createdAt)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Use Idea DNA (optional)" htmlFor="gen-dna">
                  <Select id="gen-dna" value={dnaId} onChange={(e) => setDnaId(e.target.value)}>
                    <option value="">None</option>
                    {dnaOptions.map((d) => (
                      <option key={d.id} value={d.id} disabled={d.reviewStatus === "rejected" || d.reviewStatus === "revised"}>
                        v{d.ideaVersionNumber ?? "?"} · {titleCase(d.reviewStatus)} · {formatDateTime(d.createdAt)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Instructions (optional)" htmlFor="gen-instructions">
                  <Input id="gen-instructions" maxLength={2000} value={genInstructions} onChange={(e) => setGenInstructions(e.target.value)} />
                </Field>
              </div>
              {elementOptions.length > 0 ? (
                <div className="mt-2">
                  <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Approved extracted elements to use (optional)
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {elementOptions.map((el) => {
                      const checked = elementIds.includes(el.id);
                      return (
                        <label key={el.id} className="flex items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setElementIds((prev) =>
                                checked ? prev.filter((id) => id !== el.id) : prev.length >= 20 ? prev : [...prev, el.id],
                              )
                            }
                          />
                          {el.label} <span className="text-neutral-500">({titleCase(el.elementType)})</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <Button
                size="sm"
                className="mt-2"
                disabled={busy || ideaIsArchived}
                onClick={() =>
                  void run(async () => {
                    const result = await postWithIdempotency<{ concepts: ConceptView[]; corrected: boolean }>(
                      `/api/ideas/${ideaId}/concepts/generate`,
                      {
                        count: Number(genCount),
                        ...(genInstructions.trim() ? { instructions: genInstructions.trim() } : {}),
                        ...(dnaId ? { dnaAnalysisId: dnaId } : {}),
                        ...(problemId ? { problemAnalysisId: problemId } : {}),
                        ...(elementIds.length > 0 ? { elementIds } : {}),
                      },
                      newIdempotencyKey(),
                    );
                    setNotice(
                      `Generated ${result.data.concepts.length} concept(s) as AI suggestions in draft status (not approved).`,
                    );
                  })
                }
              >
                {busy ? "Working…" : "Generate concepts"}
              </Button>
              {ideaIsArchived ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Archived ideas cannot be used for concept generation.</p> : null}
            </div>

            <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Add a concept manually</h3>
                <Button size="sm" variant="ghost" onClick={() => setShowForm((v) => !v)}>
                  {showForm ? "Hide" : "Show form"}
                </Button>
              </div>
              {showForm ? (
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await apiFetch(`/api/ideas/${ideaId}/concepts`, {
                        method: "POST",
                        body: {
                          title: title.trim(),
                          description: description.trim(),
                          differences: differences.trim() || null,
                          benefits: benefits.trim() || null,
                          limitations: limitations.trim() || null,
                          nextSteps: nextSteps.trim() || null,
                        },
                      });
                      setTitle("");
                      setDescription("");
                      setDifferences("");
                      setBenefits("");
                      setLimitations("");
                      setNextSteps("");
                      setShowForm(false);
                    });
                  }}
                >
                  <Field label="Title" htmlFor="concept-title">
                    <Input id="concept-title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
                  </Field>
                  <Field label="Description" htmlFor="concept-description">
                    <Textarea id="concept-description" required maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} />
                  </Field>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="Differences (optional)" htmlFor="concept-differences">
                      <Textarea id="concept-differences" value={differences} onChange={(e) => setDifferences(e.target.value)} />
                    </Field>
                    <Field label="Benefits (optional)" htmlFor="concept-benefits">
                      <Textarea id="concept-benefits" value={benefits} onChange={(e) => setBenefits(e.target.value)} />
                    </Field>
                    <Field label="Limitations (optional)" htmlFor="concept-limitations">
                      <Textarea id="concept-limitations" value={limitations} onChange={(e) => setLimitations(e.target.value)} />
                    </Field>
                    <Field label="Next steps (optional)" htmlFor="concept-next">
                      <Textarea id="concept-next" value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} />
                    </Field>
                  </div>
                  <Button type="submit" size="sm" disabled={busy}>
                    Create concept
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {concepts.length === 0 ? <Empty>No concepts for this idea yet.</Empty> : null}

      <div className="space-y-3">
        {concepts.map((concept) => (
          <ConceptItem
            key={concept.id}
            projectId={projectId}
            concept={concept}
            allConcepts={concepts}
            canEdit={canEdit}
            selectedForCompare={selectedForCompare.includes(concept.id)}
            onToggleCompare={() =>
              setSelectedForCompare((prev) =>
                prev.includes(concept.id)
                  ? prev.filter((id) => id !== concept.id)
                  : prev.length >= 5
                    ? prev
                    : [...prev, concept.id],
              )
            }
            run={run}
          />
        ))}
      </div>

      {concepts.length >= 2 ? (
        <Card title="Compare concepts" subtitle="Stored fields only — no scores or rankings are invented.">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-neutral-600 dark:text-neutral-400">
              Selected {selectedForCompare.length}/5 (choose 2–5)
            </span>
            <Button size="sm" disabled={busy || selectedForCompare.length < 2 || selectedForCompare.length > 5} onClick={() => void compare()}>
              Compare selected
            </Button>
          </div>
          {comparison ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {comparison.map((c) => (
                <div key={c.id} className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
                  <h4 className="font-semibold">{c.title}</h4>
                  <p className="mt-1">{c.description}</p>
                  {c.differences ? <p className="mt-1"><strong>Differences:</strong> {c.differences}</p> : null}
                  {c.benefits ? <p className="mt-1"><strong>Benefits:</strong> {c.benefits}</p> : null}
                  {c.limitations ? <p className="mt-1"><strong>Limitations:</strong> {c.limitations}</p> : null}
                  {c.nextSteps ? <p className="mt-1"><strong>Next steps:</strong> {c.nextSteps}</p> : null}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

function ConceptItem({
  projectId,
  concept,
  allConcepts,
  canEdit,
  selectedForCompare,
  onToggleCompare,
  run,
}: {
  projectId: string;
  concept: ConceptView;
  allConcepts: ConceptView[];
  canEdit: boolean;
  selectedForCompare: boolean;
  onToggleCompare: () => void;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [branches, setBranches] = useState<Array<{ id: string; targetConceptId: string; branchReason: string | null }>>([]);
  const [decisions, setDecisions] = useState<DecisionView[]>([]);
  const [open, setOpen] = useState(false);
  const [branchTitle, setBranchTitle] = useState("");
  const [branchDescription, setBranchDescription] = useState("");
  const [branchReason, setBranchReason] = useState("");
  const [decisionTitle, setDecisionTitle] = useState("");
  const [decisionRationale, setDecisionRationale] = useState("");
  const [decisionOutcome, setDecisionOutcome] = useState("needs_revision");
  const [selectReason, setSelectReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    try {
      const [b, d] = await Promise.all([
        apiFetch<{ outgoing: Array<{ id: string; targetConceptId: string; branchReason: string | null }> }>(`/api/concepts/${concept.id}/branches`),
        apiFetch<DecisionView[]>(`/api/concepts/${concept.id}/decisions`),
      ]);
      setBranches(b.data.outgoing);
      setDecisions(d.data);
    } catch {
      // details are optional
    }
  }, [concept.id]);

  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/projects/${projectId}/concepts/${concept.id}`} className="text-base font-semibold hover:underline">
            {concept.title}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <OriginBadge origin={concept.origin} />
            <Badge tone={concept.status === "active" ? "success" : concept.status === "archived" ? "neutral" : "info"}>
              {titleCase(concept.status)}
            </Badge>
            {concept.origin === "ai_suggestion" && !concept.approvedAt ? <Badge tone="ai">Not approved</Badge> : null}
            {concept.approvedAt ? <Badge tone="success">Approved by human</Badge> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400">
            <input type="checkbox" checked={selectedForCompare} onChange={onToggleCompare} />
            Compare
          </label>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              if (!open) void loadDetails();
              setOpen(!open);
            }}
          >
            {open ? "Hide details" : "Details, branch, decide"}
          </Button>
        </div>
      </div>
      <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-300">{concept.description}</p>
      {concept.differences ? <p className="mt-1 text-sm"><strong>Differences:</strong> {concept.differences}</p> : null}
      {concept.benefits ? <p className="mt-1 text-sm"><strong>Benefits:</strong> {concept.benefits}</p> : null}
      {concept.limitations ? <p className="mt-1 text-sm"><strong>Limitations:</strong> {concept.limitations}</p> : null}
      {concept.nextSteps ? <p className="mt-1 text-sm"><strong>Next steps:</strong> {concept.nextSteps}</p> : null}

      {open ? (
        <div className="mt-3 space-y-3 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          {localError ? <Alert tone="error">{localError}</Alert> : null}

          <ContentApprovalControls
            entityType="concept"
            entityId={concept.id}
            origin={concept.origin}
            approvedBy={concept.approvedBy}
            approvedAt={concept.approvedAt}
            canEdit={canEdit}
            onChanged={() => void run(async () => {})}
          />

          {canEdit ? (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <h4 className="text-sm font-semibold">Branch into a new child concept</h4>
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setLocalError(null);
                    void run(async () => {
                      await apiFetch(`/api/concepts/${concept.id}/branches`, {
                        method: "POST",
                        body: {
                          newConcept: { title: branchTitle.trim(), description: branchDescription.trim() },
                          ...(branchReason.trim() ? { branchReason: branchReason.trim() } : {}),
                        },
                      });
                      setBranchTitle("");
                      setBranchDescription("");
                      setBranchReason("");
                      await loadDetails();
                    });
                  }}
                >
                  <Field label="Child concept title" htmlFor={`branch-title-${concept.id}`}>
                    <Input id={`branch-title-${concept.id}`} required maxLength={200} value={branchTitle} onChange={(e) => setBranchTitle(e.target.value)} />
                  </Field>
                  <Field label="Child description" htmlFor={`branch-desc-${concept.id}`}>
                    <Textarea id={`branch-desc-${concept.id}`} required value={branchDescription} onChange={(e) => setBranchDescription(e.target.value)} />
                  </Field>
                  <Field label="Branch reason (optional)" htmlFor={`branch-reason-${concept.id}`}>
                    <Input id={`branch-reason-${concept.id}`} maxLength={3000} value={branchReason} onChange={(e) => setBranchReason(e.target.value)} />
                  </Field>
                  <Button type="submit" size="sm" variant="secondary">
                    Create branch
                  </Button>
                </form>
                {branches.length > 0 ? (
                  <ul className="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
                    {branches.map((b) => {
                      const target = allConcepts.find((c) => c.id === b.targetConceptId);
                      return (
                        <li key={b.id}>
                          → {target?.title ?? b.targetConceptId.slice(0, 8)}
                          {b.branchReason ? ` (${b.branchReason})` : ""}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>

              <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <h4 className="text-sm font-semibold">Record a human decision (append-only)</h4>
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setLocalError(null);
                    void run(async () => {
                      await apiFetch(`/api/concepts/${concept.id}/decisions`, {
                        method: "POST",
                        body: { title: decisionTitle.trim(), rationale: decisionRationale.trim(), outcome: decisionOutcome },
                      });
                      setDecisionTitle("");
                      setDecisionRationale("");
                      await loadDetails();
                    });
                  }}
                >
                  <Field label="Decision title" htmlFor={`dec-title-${concept.id}`}>
                    <Input id={`dec-title-${concept.id}`} required maxLength={200} value={decisionTitle} onChange={(e) => setDecisionTitle(e.target.value)} />
                  </Field>
                  <Field label="Rationale" htmlFor={`dec-rationale-${concept.id}`}>
                    <Textarea id={`dec-rationale-${concept.id}`} required maxLength={5000} value={decisionRationale} onChange={(e) => setDecisionRationale(e.target.value)} />
                  </Field>
                  <Field label="Outcome" htmlFor={`dec-outcome-${concept.id}`}>
                    <Select id={`dec-outcome-${concept.id}`} value={decisionOutcome} onChange={(e) => setDecisionOutcome(e.target.value)}>
                      {["selected", "rejected", "needs_revision", "alternative_chosen"].map((o) => (
                        <option key={o} value={o}>{titleCase(o)}</option>
                      ))}
                    </Select>
                  </Field>
                  <Button type="submit" size="sm" variant="secondary">
                    Record decision
                  </Button>
                </form>
                {decisions.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-xs text-neutral-600 dark:text-neutral-400">
                    {decisions.map((d) => (
                      <li key={d.id}>
                        <Badge tone="neutral">{titleCase(d.outcome ?? "note")}</Badge> {d.title} — {d.rationale}{" "}
                        <span className="text-neutral-500">{formatDateTime(d.decidedAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}

          {canEdit ? (
            <div className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <h4 className="text-sm font-semibold">Select this concept as the current selection</h4>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Input
                  aria-label="Selection reason"
                  placeholder="Reason for selecting this concept"
                  value={selectReason}
                  onChange={(e) => setSelectReason(e.target.value)}
                  className="max-w-md"
                />
                <Button
                  size="sm"
                  disabled={!selectReason.trim()}
                  onClick={() => {
                    setLocalError(null);
                    void run(async () => {
                      await apiFetch(`/api/concepts/${concept.id}/selection`, {
                        method: "POST",
                        body: { reason: selectReason.trim() },
                      });
                      setSelectReason("");
                      await loadDetails();
                    });
                  }}
                >
                  Select concept (human decision)
                </Button>
              </div>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Appends a selection record and a “selected” decision; competing concepts are untouched.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Decisions & selection summary for the idea
// ---------------------------------------------------------------------------

function DecisionsSection({
  projectId,
  concepts,
  conceptIds,
  onChanged,
}: {
  projectId: string;
  concepts: ConceptView[];
  conceptIds: string[];
  onChanged: () => Promise<void>;
}) {
  const [decisions, setDecisions] = useState<Array<{ id: string; conceptId: string | null; title: string; rationale: string; outcome: string | null; decidedAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [lineageNodes, setLineageNodes] = useState<LineageNodeView[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const lists = await Promise.all(
        conceptIds.map((id) =>
          apiFetch<Array<{ id: string; conceptId: string | null; title: string; rationale: string; outcome: string | null; decidedAt: string }>>(
            `/api/concepts/${id}/decisions`,
          )
            .then((r) => r.data)
            .catch(() => []),
        ),
      );
      if (!cancelled) {
        setDecisions(lists.flat().sort((a, b) => b.decidedAt.localeCompare(a.decidedAt)));
        setLoading(false);
      }
    }
    void load();
    apiFetch<{ nodes: LineageNodeView[] }>(`/api/projects/${projectId}/lineage?nodeType=DECISION`)
      .then((r) => setLineageNodes(r.data.nodes))
      .catch(() => setLineageNodes([]));
    return () => {
      cancelled = true;
    };
  }, [projectId, conceptIds, onChanged]);

  return (
    <Card title="Decisions across the idea's concepts" subtitle="Human decisions are append-only and attributed to the deciding user.">
      {loading ? <Loading /> : null}
      {!loading && decisions.length === 0 ? <Empty>No decisions recorded yet.</Empty> : null}
      <ul className="space-y-2">
        {decisions.map((d) => {
          const concept = concepts.find((c) => c.id === d.conceptId);
          return (
            <li key={d.id} className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{d.title}</strong>
                <Badge tone="neutral">{titleCase(d.outcome ?? "note")}</Badge>
              </div>
              <p className="mt-1 text-neutral-700 dark:text-neutral-300">{d.rationale}</p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {concept ? `Concept: ${concept.title} · ` : ""}
                {formatDateTime(d.decidedAt)}
              </p>
            </li>
          );
        })}
      </ul>
      {lineageNodes.length > 0 ? (
        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
          {lineageNodes.length} decision node(s) recorded in the creative lineage graph.
        </p>
      ) : null}
    </Card>
  );
}
