"use client";

import { useCallback, useState } from "react";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage, newIdempotencyKey, postWithIdempotency } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type {
  AssumptionView,
  EvaluationCriterionView,
  EvaluationView,
  EvidenceView,
} from "@/lib/ui/types";

const EVAL_TYPES = ["feasibility", "user_feedback", "testing", "risk", "sustainability", "improvement"];
const STANCES = ["supports", "contradicts", "mixed", "unclear"];
const EVIDENCE_TYPES = ["user_test", "measurement", "external_source", "observation", "other"];
const HUMAN_CLASSIFICATIONS = ["user_provided", "assumption"];

const classificationTone: Record<string, "success" | "info" | "warning" | "ai" | "neutral"> = {
  verified_fact: "success",
  user_provided: "info",
  assumption: "warning",
  ai_prediction: "ai",
};

export function EvaluationsTab({
  projectId,
  canEdit,
  concepts,
}: {
  projectId: string;
  canEdit: boolean;
  concepts: Array<{ id: string; title: string }>;
}) {
  const loader = useCallback(async () => {
    const [c, e, ev, asm] = await Promise.all([
      apiFetch<EvaluationCriterionView[]>(`/api/projects/${projectId}/evaluation-criteria?pageSize=100&order=asc`),
      apiFetch<EvaluationView[]>(`/api/projects/${projectId}/evaluations?pageSize=100&order=desc`),
      apiFetch<EvidenceView[]>(`/api/projects/${projectId}/evidence?pageSize=100&order=desc`),
      apiFetch<AssumptionView[]>(`/api/projects/${projectId}/assumptions?pageSize=100&order=desc`),
    ]);
    return { criteria: c.data, evaluations: e.data, evidence: ev.data, assumptions: asm.data };
  }, [projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const criteria = data?.criteria ?? [];
  const evaluations = data?.evaluations ?? [];
  const evidence = data?.evidence ?? [];
  const assumptions = data?.assumptions ?? [];
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // criterion form
  const [criterionName, setCriterionName] = useState("");
  const [criterionDescription, setCriterionDescription] = useState("");
  // evaluation form
  const [evalTitle, setEvalTitle] = useState("");
  const [evalContent, setEvalContent] = useState("");
  const [evalType, setEvalType] = useState("feasibility");
  const [evalClass, setEvalClass] = useState("user_provided");
  const [evalScore, setEvalScore] = useState("");
  const [evalCriterionId, setEvalCriterionId] = useState("");
  const [evalConceptId, setEvalConceptId] = useState("");
  // evidence form
  const [evTitle, setEvTitle] = useState("");
  const [evDescription, setEvDescription] = useState("");
  const [evProvenance, setEvProvenance] = useState("");
  const [evType, setEvType] = useState("observation");
  const [evStance, setEvStance] = useState("supports");
  const [evEvaluationId, setEvEvaluationId] = useState("");
  const [evConceptId, setEvConceptId] = useState("");
  // AI evaluation suggestion
  const [suggestConceptId, setSuggestConceptId] = useState("");
  const [suggestInstructions, setSuggestInstructions] = useState("");
  // comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<Array<{
    conceptId: string;
    title: string;
    evaluationCount: number;
    scoreSummary: Array<{ dataClassification: string; count: number; scoredCount: number; averageScore: number | null }>;
    evaluations: Array<{ id: string; evaluationType: string; dataClassification: string; title: string; score: number | null }>;
    evidence: Array<{ id: string; stance: string; verificationStatus: string; title: string }>;
  }> | null>(null);

  // assumption form
  const [asmStatement, setAsmStatement] = useState("");
  const [asmConceptId, setAsmConceptId] = useState("");
  const [validationDrafts, setValidationDrafts] = useState<Record<string, { status: string; rationale: string }>>({});

  const [busy, setBusy] = useState(false);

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

  return (
    <div className="space-y-4">
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <Alert tone="info">
        AI predictions, human observations, measurements and verified facts are kept distinct. A
        <strong> verified fact</strong> evaluation requires at least one human-verified evidence record; evidence is
        only verified by an explicit human decision.
      </Alert>

      {canEdit ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Evaluation criteria" subtitle="Define what you evaluate (project-scoped).">
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (!criterionName.trim()) return;
                  await apiFetch(`/api/projects/${projectId}/evaluation-criteria`, {
                    method: "POST",
                    body: { name: criterionName.trim(), description: criterionDescription.trim() || null },
                  });
                  setCriterionName("");
                  setCriterionDescription("");
                });
              }}
            >
              <Field label="Criterion name" htmlFor="crit-name">
                <Input id="crit-name" required maxLength={200} value={criterionName} onChange={(e) => setCriterionName(e.target.value)} />
              </Field>
              <Field label="Description (optional)" htmlFor="crit-desc">
                <Input id="crit-desc" maxLength={2000} value={criterionDescription} onChange={(e) => setCriterionDescription(e.target.value)} />
              </Field>
              <Button type="submit" size="sm" disabled={busy}>
                Add criterion
              </Button>
            </form>
            {criteria.length > 0 ? (
              <ul className="mt-3 space-y-1 text-sm">
                {criteria.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    <span>
                      <strong>{c.name}</strong>
                      {c.description ? <span className="text-neutral-600 dark:text-neutral-400"> — {c.description}</span> : null}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void run(async () => {
                        await apiFetch(`/api/evaluation-criteria/${c.id}`, { method: "DELETE" });
                      })}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>

          <Card title="Record an evaluation (human)" subtitle="Recorded as the authenticated evaluator with a timestamp.">
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (!evalTitle.trim() || !evalContent.trim()) return;
                  await apiFetch(`/api/projects/${projectId}/evaluations`, {
                    method: "POST",
                    body: {
                      title: evalTitle.trim(),
                      content: evalContent.trim(),
                      evaluationType: evalType,
                      dataClassification: evalClass,
                      score: evalScore.trim() === "" ? null : Number(evalScore),
                      criterionId: evalCriterionId || null,
                      conceptId: evalConceptId || null,
                    },
                  });
                  setEvalTitle("");
                  setEvalContent("");
                  setEvalScore("");
                });
              }}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Title" htmlFor="eval-title">
                  <Input id="eval-title" required maxLength={200} value={evalTitle} onChange={(e) => setEvalTitle(e.target.value)} />
                </Field>
                <Field label="Type" htmlFor="eval-type">
                  <Select id="eval-type" value={evalType} onChange={(e) => setEvalType(e.target.value)}>
                    {EVAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {titleCase(t)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Classification" htmlFor="eval-class" hint="verified_fact requires verified evidence first.">
                  <Select id="eval-class" value={evalClass} onChange={(e) => setEvalClass(e.target.value)}>
                    {HUMAN_CLASSIFICATIONS.map((c) => (
                      <option key={c} value={c}>
                        {titleCase(c)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Score 0–100 (optional)" htmlFor="eval-score">
                  <Input id="eval-score" type="number" min={0} max={100} step="0.01" value={evalScore} onChange={(e) => setEvalScore(e.target.value)} />
                </Field>
                <Field label="Criterion (optional)" htmlFor="eval-crit">
                  <Select id="eval-crit" value={evalCriterionId} onChange={(e) => setEvalCriterionId(e.target.value)}>
                    <option value="">None</option>
                    {criteria.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Concept (optional)" htmlFor="eval-concept">
                  <Select id="eval-concept" value={evalConceptId} onChange={(e) => setEvalConceptId(e.target.value)}>
                    <option value="">None</option>
                    {concepts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="Content" htmlFor="eval-content">
                <Textarea id="eval-content" required maxLength={10000} value={evalContent} onChange={(e) => setEvalContent(e.target.value)} />
              </Field>
              <Button type="submit" size="sm" disabled={busy}>
                Record evaluation
              </Button>
            </form>
          </Card>
        </div>
      ) : null}

      {canEdit && concepts.length > 0 ? (
        <Card
          title="AI evaluation suggestions"
          subtitle="Ask the AI to propose qualitative evaluation suggestions for one concept. They are stored as AI predictions (ai_prediction) — never as verified results, and they cannot be edited or deleted."
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Concept" htmlFor="suggest-concept">
              <Select id="suggest-concept" value={suggestConceptId} onChange={(e) => setSuggestConceptId(e.target.value)}>
                <option value="">Pick a concept…</option>
                {concepts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Instructions (optional)" htmlFor="suggest-instructions">
              <Input
                id="suggest-instructions"
                maxLength={2000}
                value={suggestInstructions}
                onChange={(e) => setSuggestInstructions(e.target.value)}
                placeholder="e.g. focus on durability risks"
              />
            </Field>
            <div className="flex items-end">
              <Button
                size="sm"
                disabled={busy || !suggestConceptId}
                onClick={() =>
                  void run(async () => {
                    const result = await postWithIdempotency<{ evaluations: EvaluationView[] }>(
                      `/api/concepts/${suggestConceptId}/evaluations/suggest`,
                      suggestInstructions.trim() ? { instructions: suggestInstructions.trim() } : {},
                      newIdempotencyKey(),
                    );
                    setSuggestInstructions("");
                    setNotice(
                      `AI suggested ${result.data.evaluations.length} evaluation prediction(s). They are labelled AI prediction and are separate from human or verified results.`,
                    );
                  })
                }
              >
                {busy ? "Working…" : "Suggest evaluations"}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {loading ? <Loading label="Loading evaluations…" /> : null}

      {concepts.length >= 2 ? (
        <Card title="Compare evaluations" subtitle="Stored results grouped by data classification — AI predictions are never merged with human or verified results.">
          <div className="flex flex-wrap gap-2">
            {concepts.map((c) => {
              const checked = compareIds.includes(c.id);
              return (
                <label key={c.id} className="flex items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setCompareIds((prev) =>
                        checked ? prev.filter((id) => id !== c.id) : prev.length >= 5 ? prev : [...prev, c.id],
                      )
                    }
                  />
                  {c.title}
                </label>
              );
            })}
          </div>
          <div className="mt-2">
            <Button
              size="sm"
              disabled={busy || compareIds.length < 2 || compareIds.length > 5}
              onClick={() =>
                void run(async () => {
                  const result = await apiFetch<{
                    concepts: Array<{
                      conceptId: string;
                      title: string;
                      evaluationCount: number;
                      scoreSummary: Array<{ dataClassification: string; count: number; scoredCount: number; averageScore: number | null }>;
                      evaluations: Array<{ id: string; evaluationType: string; dataClassification: string; title: string; score: number | null }>;
                      evidence: Array<{ id: string; stance: string; verificationStatus: string; title: string }>;
                    }>;
                  }>(`/api/projects/${projectId}/evaluations/compare?conceptIds=${compareIds.join(",")}`);
                  setComparison(result.data.concepts);
                })
              }
            >
              Compare selected ({compareIds.length}/5)
            </Button>
          </div>
          {comparison ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {comparison.map((c) => (
                <div key={c.conceptId} className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
                  <h4 className="font-semibold">{c.title}</h4>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">{c.evaluationCount} evaluation(s)</p>
                  {c.scoreSummary.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {c.scoreSummary.map((s) => (
                        <li key={s.dataClassification}>
                          <Badge tone={classificationTone[s.dataClassification] ?? "neutral"}>{titleCase(s.dataClassification)}</Badge>{" "}
                          {s.count} item(s)
                          {s.averageScore !== null ? ` · avg score ${s.averageScore} (${s.scoredCount} scored)` : " · no stored scores"}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {c.evidence.length > 0 ? (
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                      Evidence: {c.evidence.map((e) => `${titleCase(e.stance)} (${e.verificationStatus})`).join(", ")}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card title="Evaluations" subtitle="Grouped by provenance classification. AI predictions are separated from human and verified results.">
        {evaluations.length === 0 ? (
          <Empty>No evaluations recorded yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {evaluations.map((ev) => (
              <li key={ev.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong className="text-sm">{ev.title}</strong>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={classificationTone[ev.dataClassification] ?? "neutral"}>
                      {titleCase(ev.dataClassification)}
                    </Badge>
                    <Badge tone="neutral">{titleCase(ev.evaluationType)}</Badge>
                    {ev.score !== null ? <Badge tone="info">Score {ev.score}</Badge> : null}
                    {ev.validationOutcome ? <Badge tone="neutral">{titleCase(ev.validationOutcome)}</Badge> : null}
                  </div>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-300">{ev.content}</p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Recorded {formatDateTime(ev.createdAt)}
                  {ev.sourceModel ? ` · source model ${ev.sourceModel} (AI)` : " · human-recorded"}
                </p>
                {canEdit && ev.sourceModel === null && ev.dataClassification !== "verified_fact" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await apiFetch(`/api/evaluations/${ev.id}`, {
                          method: "PATCH",
                          body: { dataClassification: "verified_fact" },
                        });
                        setNotice("Evaluation reclassified as verified_fact (backed by verified evidence).");
                      })
                    }
                  >
                    Reclassify as verified fact (needs verified evidence)
                  </Button>
                ) : null}
                {canEdit && ev.sourceModel === null ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-2 ml-2"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await apiFetch(`/api/evaluations/${ev.id}`, { method: "DELETE" });
                        setNotice("Evaluation deleted.");
                      })
                    }
                  >
                    Delete evaluation
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canEdit ? (
        <Card title="Record evidence" subtitle="Every evidence record needs real provenance (how it was obtained). New evidence starts unverified.">
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (!evTitle.trim() || !evDescription.trim() || !evProvenance.trim()) return;
                await apiFetch(`/api/projects/${projectId}/evidence`, {
                  method: "POST",
                  body: {
                    title: evTitle.trim(),
                    description: evDescription.trim(),
                    provenance: evProvenance.trim(),
                    evidenceType: evType,
                    stance: evStance,
                    evaluationId: evEvaluationId || null,
                    conceptId: evConceptId || null,
                  },
                });
                setEvTitle("");
                setEvDescription("");
                setEvProvenance("");
              });
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Title" htmlFor="ev-title">
                <Input id="ev-title" required maxLength={200} value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
              </Field>
              <Field label="Evidence type" htmlFor="ev-type">
                <Select id="ev-type" value={evType} onChange={(e) => setEvType(e.target.value)}>
                  {EVIDENCE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {titleCase(t)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Stance" htmlFor="ev-stance" hint="Contradictory evidence is recorded, not hidden.">
                <Select id="ev-stance" value={evStance} onChange={(e) => setEvStance(e.target.value)}>
                  {STANCES.map((s) => (
                    <option key={s} value={s}>
                      {titleCase(s)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Attach to evaluation (optional)" htmlFor="ev-eval">
                <Select id="ev-eval" value={evEvaluationId} onChange={(e) => setEvEvaluationId(e.target.value)}>
                  <option value="">None</option>
                  {evaluations.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Concept (optional)" htmlFor="ev-concept">
                <Select id="ev-concept" value={evConceptId} onChange={(e) => setEvConceptId(e.target.value)}>
                  <option value="">None</option>
                  {concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Description" htmlFor="ev-desc">
              <Textarea id="ev-desc" required maxLength={5000} value={evDescription} onChange={(e) => setEvDescription(e.target.value)} />
            </Field>
            <Field label="Provenance (how it was obtained)" htmlFor="ev-prov">
              <Input id="ev-prov" required maxLength={2000} value={evProvenance} onChange={(e) => setEvProvenance(e.target.value)} placeholder="Lab log #4, user test notes, measurement file…" />
            </Field>
            <Button type="submit" size="sm" disabled={busy}>
              Record evidence
            </Button>
          </form>
        </Card>
      ) : null}

      <Card title="Evidence" subtitle="Supporting and contradictory observations. Verification is an explicit human decision.">
        {evidence.length === 0 ? (
          <Empty>No evidence recorded yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {evidence.map((ev) => (
              <li key={ev.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <strong className="text-sm">{ev.title}</strong>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={ev.stance === "contradicts" ? "danger" : ev.stance === "supports" ? "success" : "neutral"}>
                      {titleCase(ev.stance)}
                    </Badge>
                    <Badge tone={ev.verificationStatus === "verified" ? "success" : ev.verificationStatus === "disputed" ? "danger" : "warning"}>
                      {titleCase(ev.verificationStatus)}
                    </Badge>
                    <Badge tone="neutral">{titleCase(ev.evidenceType)}</Badge>
                  </div>
                </div>
                <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">{ev.description}</p>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  Provenance: {ev.provenance} · collected {formatDateTime(ev.collectedAt)}
                  {ev.verifiedAt ? ` · verified ${formatDateTime(ev.verifiedAt)}` : ""}
                </p>
                {canEdit ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ev.verificationStatus !== "verified" ? (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(async () => {
                        await apiFetch(`/api/evidence/${ev.id}/decision`, { method: "POST", body: { decision: "verify" } });
                      })}>
                        Verify (human decision)
                      </Button>
                    ) : null}
                    {ev.verificationStatus !== "disputed" ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => {
                        await apiFetch(`/api/evidence/${ev.id}/decision`, { method: "POST", body: { decision: "dispute" } });
                      })}>
                        Dispute
                      </Button>
                    ) : null}
                    {ev.verificationStatus !== "unverified" ? (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => {
                        await apiFetch(`/api/evidence/${ev.id}/decision`, { method: "POST", body: { decision: "reset" } });
                      })}>
                        Reset to unverified
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void run(async () => {
                        await apiFetch(`/api/evidence/${ev.id}`, { method: "DELETE" });
                        setNotice("Evidence deleted.");
                      })}
                    >
                      Delete evidence
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canEdit ? (
        <Card title="Record an assumption" subtitle="Assumptions start unverified and are validated explicitly by a human with a rationale.">
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (!asmStatement.trim()) return;
                await apiFetch(`/api/projects/${projectId}/assumptions`, {
                  method: "POST",
                  body: { statement: asmStatement.trim(), conceptId: asmConceptId || null },
                });
                setAsmStatement("");
              });
            }}
          >
            <Field label="Assumption statement" htmlFor="asm-statement">
              <Textarea id="asm-statement" required maxLength={3000} value={asmStatement} onChange={(e) => setAsmStatement(e.target.value)} />
            </Field>
            <Field label="Related concept (optional)" htmlFor="asm-concept">
              <Select id="asm-concept" value={asmConceptId} onChange={(e) => setAsmConceptId(e.target.value)}>
                <option value="">None</option>
                {concepts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" size="sm" disabled={busy}>
              Record assumption
            </Button>
          </form>
        </Card>
      ) : null}

      <Card title="Assumptions">
        {assumptions.length === 0 ? (
          <Empty>No assumptions recorded yet.</Empty>
        ) : (
          <ul className="space-y-3">
            {assumptions.map((a) => {
              const draft = validationDrafts[a.id] ?? { status: a.status === "unverified" ? "supported" : a.status, rationale: "" };
              return (
                <li key={a.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm">{a.statement}</p>
                    <Badge tone={a.status === "supported" ? "success" : a.status === "refuted" ? "danger" : a.status === "inconclusive" ? "warning" : "neutral"}>
                      {titleCase(a.status)}
                    </Badge>
                  </div>
                  {a.validationRationale ? (
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                      Validated: {a.validationRationale} · {formatDateTime(a.validatedAt)}
                    </p>
                  ) : null}
                  {canEdit ? (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <Select
                        aria-label={`Validation status for ${a.statement.slice(0, 30)}`}
                        value={draft.status}
                        onChange={(e) =>
                          setValidationDrafts((prev) => ({ ...prev, [a.id]: { ...draft, status: e.target.value } }))
                        }
                        className="w-40"
                      >
                        {["supported", "refuted", "inconclusive", "unverified"].map((s) => (
                          <option key={s} value={s}>
                            {titleCase(s)}
                          </option>
                        ))}
                      </Select>
                      <Input
                        aria-label="Validation rationale"
                        placeholder="Rationale (required to validate)"
                        value={draft.rationale}
                        onChange={(e) =>
                          setValidationDrafts((prev) => ({ ...prev, [a.id]: { ...draft, rationale: e.target.value } }))
                        }
                        className="max-w-xs"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || (draft.status !== "unverified" && draft.rationale.trim().length === 0)}
                        onClick={() =>
                          void run(async () => {
                            await apiFetch(`/api/assumptions/${a.id}/validation`, {
                              method: "POST",
                              body: {
                                status: draft.status,
                                ...(draft.status !== "unverified" ? { rationale: draft.rationale.trim() } : {}),
                              },
                            });
                          })
                        }
                      >
                        Record validation
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await apiFetch(`/api/assumptions/${a.id}`, { method: "DELETE" });
                            setNotice("Assumption deleted.");
                          })
                        }
                      >
                        Delete assumption
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
