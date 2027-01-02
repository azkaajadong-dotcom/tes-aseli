"use client";

import { useCallback, useState } from "react";
import { safeHttpUrl } from "@/lib/url";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, OriginBadge, PageHeader, Textarea } from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { ContentApprovalControls } from "@/components/content-approval-controls";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { ElementView, ExtractionView, ProjectView, ReferenceView, TransformationRunView } from "@/lib/ui/types";

const EDITOR_ROLES = ["owner", "admin", "editor"];

export default function ReferenceDetailPage() {
  const params = useParams<{ id: string; referenceId: string }>();
  const { id: projectId, referenceId } = params;
  const loader = useCallback(async () => {
    const [ref, els, exts, proj] = await Promise.all([
      apiFetch<ReferenceView>(`/api/references/${referenceId}`),
      apiFetch<ElementView[]>(`/api/references/${referenceId}/elements?pageSize=100&order=asc`),
      apiFetch<ExtractionView[]>(`/api/references/${referenceId}/extractions?pageSize=50&order=desc`),
      apiFetch<ProjectView>(`/api/projects/${projectId}`),
    ]);
    return { reference: ref.data, elements: els.data, extractions: exts.data, project: proj.data };
  }, [referenceId, projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const reference = data?.reference ?? null;
  const project = data?.project ?? null;
  const elements = data?.elements ?? [];
  const extractions = data?.extractions ?? [];
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function deleteReference() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/references/${referenceId}`, { method: "DELETE" });
      router.replace(`/projects/${projectId}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const [elementLabel, setElementLabel] = useState("");
  const [elementType, setElementType] = useState("other");
  const [elementContent, setElementContent] = useState("");
  const [elementRationale, setElementRationale] = useState("");
  const [referenceText, setReferenceText] = useState("");

  const [editingElementId, setEditingElementId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editRationale, setEditRationale] = useState("");
  const [confirmElementDelete, setConfirmElementDelete] = useState<string | null>(null);

  const [transformations, setTransformations] = useState<Record<string, TransformationRunView[]>>({});
  const [openTransforms, setOpenTransforms] = useState<Record<string, boolean>>({});
  const [instructions, setInstructions] = useState<Record<string, string>>({});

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

  async function decide(decision: "approve" | "reject") {
    await run(async () => {
      await apiFetch(`/api/references/${referenceId}/decision`, { method: "POST", body: { decision } });
    });
  }

  async function toggleTransformations(elementId: string) {
    const next = !openTransforms[elementId];
    setOpenTransforms((prev) => ({ ...prev, [elementId]: next }));
    if (next) {
      try {
        const result = await apiFetch<TransformationRunView[]>(`/api/elements/${elementId}/transformations?pageSize=20&order=desc`);
        setTransformations((prev) => ({ ...prev, [elementId]: result.data }));
      } catch {
        setTransformations((prev) => ({ ...prev, [elementId]: [] }));
      }
    }
  }

  if (loading && !reference) return <Loading label="Loading reference…" />;
  if (!reference) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error ?? "Reference not found."}</Alert>
        <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
          Back to project
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={reference.title}
        description={
          <span>
            <OriginBadge origin={reference.origin} />
            <Badge tone={reference.status === "approved" ? "success" : reference.status === "rejected" ? "danger" : "warning"}>
              {titleCase(reference.status)}
            </Badge>
            {reference.approvedAt ? (
              <span className="text-xs text-neutral-500 dark:text-neutral-400"> · approved {formatDateTime(reference.approvedAt)}</span>
            ) : null}
          </span>
        }
        actions={
          <>
            <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
              Back to project
            </Link>
            {canEdit && reference.status !== "approved" ? (
              <Button size="sm" variant="secondary" onClick={() => void decide("approve")}>Approve (human decision)</Button>
            ) : null}
            {canEdit && reference.status !== "rejected" ? (
              <Button size="sm" variant="ghost" onClick={() => void decide("reject")}>Reject</Button>
            ) : null}
            {canEdit ? (
              confirmDelete ? (
                <>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void deleteReference()}>
                    Confirm delete reference
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete reference</Button>
              )
            ) : null}
          </>
        }
      />

      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <Card title="Source information">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="font-medium">Type</dt><dd>{titleCase(reference.sourceType)}</dd></div>
          <div><dt className="font-medium">Author</dt><dd>{reference.author ?? "Not recorded"}</dd></div>
          <div><dt className="font-medium">Publication</dt><dd>{reference.publication ?? "Not recorded"}</dd></div>
          <div><dt className="font-medium">Published</dt><dd>{reference.publishedAt ?? "Not recorded"}</dd></div>
          <div className="sm:col-span-2">
            <dt className="font-medium">Source URL</dt>
            <dd>
              {safeHttpUrl(reference.sourceUrl) ? (
                <a href={safeHttpUrl(reference.sourceUrl)!} target="_blank" rel="noreferrer noopener" className="text-sky-700 underline dark:text-sky-300">
                  {reference.sourceUrl}
                </a>
              ) : (
                (reference.sourceUrl ?? "Not recorded")
              )}
            </dd>
          </div>
          {reference.summary ? <div className="sm:col-span-2"><dt className="font-medium">Stored summary</dt><dd className="whitespace-pre-wrap">{reference.summary}</dd></div> : null}
        </dl>
      </Card>

      {canEdit ? (
        <Card
          title="Extract creative elements with AI"
          subtitle="The model extracts ONLY from the text you supply (or the stored summary). Every element must quote a verbatim source excerpt or it is discarded."
        >
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const result = await postWithIdempotency<{ extraction: ExtractionView; elements: ElementView[] }>(
                  `/api/references/${referenceId}/extractions`,
                  referenceText.trim() ? { referenceText: referenceText.trim() } : {},
                  newIdempotencyKey(),
                );
                setReferenceText("");
                setNotice(
                  `Extraction complete: ${result.data.elements.length} element(s) stored as AI suggestions; ${result.data.extraction.rejectedCount} ungrounded element(s) rejected.`,
                );
              });
            }}
          >
            <Field
              label="Reference text (paste the relevant passage)"
              htmlFor="reference-text"
              hint="Leave empty to use the stored summary (at least 20 characters). The URL is never fetched."
            >
              <Textarea id="reference-text" maxLength={30000} value={referenceText} onChange={(e) => setReferenceText(e.target.value)} />
            </Field>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Extracting…" : "Extract elements"}
            </Button>
          </form>
        </Card>
      ) : null}

      {canEdit ? (
        <Card title="Add a human-extracted element" subtitle="Manual observations are recorded as human records.">
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await apiFetch(`/api/references/${referenceId}/elements`, {
                  method: "POST",
                  body: {
                    label: elementLabel.trim(),
                    elementType: elementType.trim() || "other",
                    content: elementContent.trim(),
                    rationale: elementRationale.trim() || null,
                  },
                });
                setElementLabel("");
                setElementContent("");
                setElementRationale("");
              });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Label" htmlFor="el-label">
                <Input id="el-label" required maxLength={200} value={elementLabel} onChange={(e) => setElementLabel(e.target.value)} />
              </Field>
              <Field label="Element type" htmlFor="el-type" hint="e.g. material, design_principle, process…">
                <Input id="el-type" maxLength={60} value={elementType} onChange={(e) => setElementType(e.target.value)} />
              </Field>
            </div>
            <Field label="Content" htmlFor="el-content">
              <Textarea id="el-content" required maxLength={5000} value={elementContent} onChange={(e) => setElementContent(e.target.value)} />
            </Field>
            <Field label="Rationale (optional)" htmlFor="el-rationale">
              <Input id="el-rationale" maxLength={3000} value={elementRationale} onChange={(e) => setElementRationale(e.target.value)} />
            </Field>
            <Button type="submit" size="sm" disabled={busy}>Add element</Button>
          </form>
        </Card>
      ) : null}

      <Card title={`Extracted elements (${elements.length})`} subtitle="Elements retain their source reference. AI-extracted elements keep their origin and source excerpt.">
        {elements.length === 0 ? <Empty>No elements extracted from this reference yet.</Empty> : null}
        <ul className="space-y-3">
          {elements.map((el) => (
            <li key={el.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <strong className="text-sm">{el.label}</strong>
                <div className="flex flex-wrap items-center gap-2">
                  <OriginBadge origin={el.origin} />
                  <Badge tone="neutral">{titleCase(el.elementType)}</Badge>
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{el.content}</p>
              {el.sourceExcerpt ? (
                <blockquote className="mt-1 border-l-2 border-neutral-300 pl-2 text-xs italic text-neutral-600 dark:border-neutral-700 dark:text-neutral-400">
                  “{el.sourceExcerpt}”
                </blockquote>
              ) : null}
              {el.rationale ? <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">Rationale: {el.rationale}</p> : null}
              {canEdit && editingElementId === el.id ? (
                <form
                  className="mt-2 space-y-2 rounded-md border border-neutral-200 p-2 dark:border-neutral-800"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await apiFetch(`/api/elements/${el.id}`, {
                        method: "PATCH",
                        body: {
                          label: editLabel.trim(),
                          content: editContent.trim(),
                          rationale: editRationale.trim() || null,
                        },
                      });
                      setEditingElementId(null);
                      setNotice("Element updated.");
                    });
                  }}
                >
                  <Field label="Label" htmlFor={`el-edit-label-${el.id}`}>
                    <Input id={`el-edit-label-${el.id}`} required maxLength={200} value={editLabel} onChange={(e) => setEditLabel(e.target.value)} />
                  </Field>
                  <Field label="Content" htmlFor={`el-edit-content-${el.id}`}>
                    <Textarea id={`el-edit-content-${el.id}`} required maxLength={5000} value={editContent} onChange={(e) => setEditContent(e.target.value)} />
                  </Field>
                  <Field label="Rationale" htmlFor={`el-edit-rationale-${el.id}`}>
                    <Input id={`el-edit-rationale-${el.id}`} maxLength={3000} value={editRationale} onChange={(e) => setEditRationale(e.target.value)} />
                  </Field>
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={busy}>Save element</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditingElementId(null)}>Cancel</Button>
                  </div>
                </form>
              ) : null}
              {canEdit ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setEditingElementId(el.id);
                      setEditLabel(el.label);
                      setEditContent(el.content);
                      setEditRationale(el.rationale ?? "");
                    }}
                  >
                    Edit element
                  </Button>
                  {confirmElementDelete === el.id ? (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await apiFetch(`/api/elements/${el.id}`, { method: "DELETE" });
                            setConfirmElementDelete(null);
                            setNotice("Element deleted.");
                          })
                        }
                      >
                        Confirm delete element
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmElementDelete(null)}>Cancel</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmElementDelete(el.id)}>
                      Delete element
                    </Button>
                  )}
                </div>
              ) : null}
              <ContentApprovalControls
                entityType="extracted_element"
                entityId={el.id}
                origin={el.origin}
                approvedBy={el.approvedBy}
                approvedAt={el.approvedAt}
                canEdit={canEdit}
                onChanged={() => reload()}
              />
              <div className="mt-2">
                <Button size="sm" variant="secondary" onClick={() => void toggleTransformations(el.id)}>
                  {openTransforms[el.id] ? "Hide adaptation ideas" : "Suggest adaptation ideas (AI)"}
                </Button>
                {openTransforms[el.id] ? (
                  <div className="mt-2 space-y-2">
                    {canEdit ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <Input
                          aria-label="Transformation instructions"
                          placeholder="Optional instructions"
                          value={instructions[el.id] ?? ""}
                          onChange={(e) => setInstructions((prev) => ({ ...prev, [el.id]: e.target.value }))}
                          className="max-w-sm"
                        />
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await postWithIdempotency(
                                `/api/elements/${el.id}/transformations`,
                                (instructions[el.id] ?? "").trim() ? { instructions: (instructions[el.id] ?? "").trim() } : {},
                                newIdempotencyKey(),
                              );
                              const result = await apiFetch<TransformationRunView[]>(`/api/elements/${el.id}/transformations?pageSize=20&order=desc`);
                              setTransformations((prev) => ({ ...prev, [el.id]: result.data }));
                              setNotice("Transformation proposal stored as an AI suggestion. No concept was created.");
                            })
                          }
                        >
                          Propose adaptation
                        </Button>
                      </div>
                    ) : null}
                    {(transformations[el.id] ?? []).map((run) => (
                      <div key={run.id} className="rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="ai">AI suggestion — needs human review</Badge>
                          <span className="text-xs text-neutral-500">{formatDateTime(run.createdAt)}</span>
                        </div>
                        <p className="mt-1"><strong>Original source characteristic:</strong> {run.output.originalCharacteristic}</p>
                        <p className="mt-1"><strong>Proposed transformation:</strong> {run.output.proposedTransformation}</p>
                        {run.output.opportunities.map((o, i) => (
                          <div key={i} className="mt-2 rounded border border-neutral-200 p-2 dark:border-neutral-700">
                            <strong>{o.title}</strong>
                            <p>{o.description}</p>
                            <p className="text-xs">Why: {o.rationale}</p>
                            <p className="text-xs">Example: {o.exampleApplication}</p>
                            {o.risks.length > 0 ? <p className="text-xs">Risks: {o.risks.join("; ")}</p> : null}
                            <p className="text-xs">Constraints: {o.constraints}</p>
                          </div>
                        ))}
                        {run.output.risksAndLimitations.length > 0 ? (
                          <p className="mt-1 text-xs"><strong>Risks & limitations:</strong> {run.output.risksAndLimitations.join("; ")}</p>
                        ) : null}
                        <p className="mt-1 text-xs"><strong>Could inspire (not created):</strong> {run.output.couldInspireConcept}</p>
                      </div>
                    ))}
                    {(transformations[el.id] ?? []).length === 0 ? (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">No transformation proposals yet.</p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Extraction history" subtitle="Immutable AI extraction runs for this reference.">
        {extractions.length === 0 ? <Empty>No AI extraction runs yet.</Empty> : (
          <ul className="space-y-2 text-sm">
            {extractions.map((ex) => (
              <li key={ex.id} className="rounded-md border border-neutral-200 p-2 dark:border-neutral-800">
                <span className="font-medium">{formatDateTime(ex.createdAt)}</span> · source: {titleCase(ex.inputSource)} ·{" "}
                {ex.extractedCount} grounded element(s)
                {ex.rejectedCount > 0 ? ` · ${ex.rejectedCount} ungrounded rejected` : ""}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
