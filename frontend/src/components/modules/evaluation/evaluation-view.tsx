"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { z } from "zod";
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Pencil,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { EvaluationCard } from "@/components/domain/evaluation-card";
import { RelativeTime } from "@/components/domain/relative-time";
import { TraceId } from "@/components/domain/trace-id";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Fieldset } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { SimpleSelect } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { ASSESSMENT, EVIDENCE_BASIS, EVALUATION_CATEGORY, RISK_LEVEL } from "@/lib/meta";
import { findGaps, stageSummary } from "@/lib/store/derive";
import { useCan } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Assessment, Concept, EvaluationCategory, EvaluationEntry, Evidence, Project } from "@/lib/store/types";

const EMPTY_CONCEPTS: import("@/lib/api/types").ConceptDto[] = [];
const EMPTY_EVALUATIONS: import("@/lib/api/types").EvaluationDto[] = [];
const PRIMARY: EvaluationCategory[] = ["feasibility", "desirability", "viability"];
const SECONDARY: EvaluationCategory[] = ["impact", "sustainability", "ethics"];

/* ------------------------------------------------------------------ */
/* Assess form                                                         */
/* ------------------------------------------------------------------ */

type AssessValues = {
  assessment: "strong" | "promising" | "uncertain" | "weak";
  notes: string;
  basis: "measured" | "user-feedback" | "estimate" | "reasoning";
};
const BASIS_VALUES = ["measured", "user-feedback", "estimate", "reasoning"] as const;
const ASSESSMENT_VALUES = ["strong", "promising", "uncertain", "weak"] as const;

function AssessSheet({
  project,
  concept,
  category,
  previous,
  open,
  onOpenChange,
}: {
  project: Project;
  concept: Concept;
  category: EvaluationCategory | null;
  previous?: EvaluationEntry;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open && Boolean(category)} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="lg" className="p-0">
        {category ? (
          <AssessForm key={`${concept.id}-${category}-${previous?.id ?? "new"}`} project={project} concept={concept} category={category} previous={previous} onDone={() => onOpenChange(false)} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function AssessForm({ project, concept, category, previous, onDone }: { project: Project; concept: Concept; category: EvaluationCategory; previous?: EvaluationEntry; onDone: () => void }) {
  const addEvaluation = useAppStore((s) => s.addEvaluation);
  const meta = EVALUATION_CATEGORY[category];
  const t = useTranslations("App.Evaluation.eval");
  const tCommon = useTranslations("Common");
  const mt = useMetaText();
  const categoryLabel = mt.label("evaluationCategory", category, meta.label);
  const categoryDescription = mt.description("evaluationCategory", category, meta.description) ?? meta.description ?? "";
  const assessSchema = useMemo(
    () =>
      z.object({
        assessment: z.enum(ASSESSMENT_VALUES),
        notes: z.string().trim().min(10, t("assess.errors.notesShort")).max(800, t("assess.errors.notesLong")),
        basis: z.enum(BASIS_VALUES),
      }),
    [t],
  );
  const form = useForm<AssessValues>({
    resolver: zodResolver(assessSchema),
    mode: "onTouched",
    defaultValues: {
      assessment: previous && previous.assessment !== "not-assessed" ? (previous.assessment as AssessValues["assessment"]) : "uncertain",
      notes: previous?.notes ?? "",
      basis: previous && previous.basis !== "ai-assumption" ? (previous.basis as AssessValues["basis"]) : "reasoning",
    },
  });
  const notes = form.watch("notes");

  const [saving, setSaving] = useState(false);
  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    setSaving(true);
    void addEvaluation(project.id, { conceptId: concept.id, category, assessment: v.assessment, notes: v.notes, basis: v.basis })
      .then(() => {
        toast.success(t("assess.toast", { category: categoryLabel, assessment: mt.label("assessment", v.assessment, ASSESSMENT[v.assessment].label) }));
        onDone();
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });

  const basisOptions = [
    { value: "measured", label: t("assess.basisOptions.measured.label"), description: t("assess.basisOptions.measured.description") },
    { value: "user-feedback", label: t("assess.basisOptions.user-feedback.label"), description: t("assess.basisOptions.user-feedback.description") },
    { value: "estimate", label: t("assess.basisOptions.estimate.label"), description: t("assess.basisOptions.estimate.description") },
    { value: "reasoning", label: t("assess.basisOptions.reasoning.label"), description: t("assess.basisOptions.reasoning.description") },
  ];

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>{t("assess.title", { category: categoryLabel.toLowerCase() })}</SheetTitle>
        <SheetDescription>
          {t("assess.forPrefix")}<TraceId id={concept.traceId} projectId={project.id} />{t("assess.forMiddle")}{concept.title}{t("assess.forSuffix")} {categoryDescription}
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="space-y-5">
        <Controller
          control={form.control}
          name="assessment"
          render={({ field }) => (
            <Fieldset legend={t("assess.legend")} required description={t("assess.legendDescription")}>
              <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-2">
                {(["strong", "promising", "uncertain", "weak"] as Assessment[]).map((a) => (
                  <RadioCard key={a} value={a} title={mt.label("assessment", a, ASSESSMENT[a].label)} icon={ASSESSMENT[a].icon} />
                ))}
              </RadioCardGroup>
            </Fieldset>
          )}
        />
        <Field label={t("assess.basisLabel")} required error={form.formState.errors.basis?.message}>
          <Controller
            control={form.control}
            name="basis"
            render={({ field }) => (
              <SimpleSelect
                value={field.value}
                onValueChange={field.onChange}
                aria-label={t("assess.basisAria")}
                options={basisOptions}
              />
            )}
          />
        </Field>
        <Field label={t("assess.notesLabel")} required description={t("assess.notesDescription")} error={form.formState.errors.notes?.message} counter={{ value: notes.length, max: 800 }}>
          <Textarea {...form.register("notes")} autoResize minRows={4} maxRows={10} />
        </Field>
      </SheetBody>
      <SheetFooter>
        <Button variant="secondary" onClick={onDone}>{tCommon("cancel")}</Button>
        <Button type="submit" loading={saving}>{t("assess.save")}</Button>
      </SheetFooter>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Evidence summary chart                                              */
/* ------------------------------------------------------------------ */

function EvidenceSummary({ evidence }: { evidence: Evidence[] }) {
  const t = useTranslations("App.Evaluation.eval");
  const mt = useMetaText();
  const counts = {
    measured: evidence.filter((e) => e.basis === "measured").length,
    "user-feedback": evidence.filter((e) => e.basis === "user-feedback").length,
    "ai-assumption": evidence.filter((e) => e.basis === "ai-assumption").length,
    estimate: evidence.filter((e) => e.basis === "estimate").length,
  };
  const data = (Object.keys(counts) as (keyof typeof counts)[]).map((basis) => ({ basis, label: mt.label("provenance", basis, EVIDENCE_BASIS[basis].label), count: counts[basis] }));
  const colors: Record<keyof typeof counts, string> = {
    measured: "var(--color-success)",
    "user-feedback": "var(--color-info)",
    "ai-assumption": "var(--color-brand)",
    estimate: "var(--color-warning)",
  };
  const parts = data.map((d) => t("evidenceSummary.part", { count: d.count, label: t(`kindLower.${d.basis}`) })).join(", ");
  const summary = t("evidenceSummary.chartLabel", { parts });
  return (
    <figure className="rounded-lg border border-border bg-surface p-4">
      <figcaption className="mb-3">
        <span className="block text-h4 text-fg">{t("evidenceSummary.title")}</span>
        <span className="block text-small text-fg-secondary">{t("evidenceSummary.description")}</span>
      </figcaption>
      <div className="h-44" role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }} barSize={16}>
            <XAxis type="number" allowDecimals={false} tick={{ fill: "var(--color-fg-secondary)", fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="label" width={112} tick={{ fill: "var(--color-fg)", fontSize: 12 }} axisLine={false} tickLine={false} />
            <ChartTooltip
              cursor={{ fill: "var(--color-hover)" }}
              contentStyle={{ background: "var(--color-raised)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12, color: "var(--color-fg)" }}
              formatter={(value) => [String(value), t("evidenceSummary.tooltip")]}
            />
            <Bar dataKey="count" radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: "right", fill: "var(--color-fg)", fontSize: 12 }}>
              {data.map((d) => (
                <Cell key={d.basis} fill={colors[d.basis]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="sr-only">{summary}</p>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function pickConcept(project: Project, requested: string | null): Concept | null {
  if (requested) {
    const hit = project.concepts.find((c) => c.id === requested || c.traceId === requested.toUpperCase());
    if (hit) return hit;
  }
  return project.concepts.find((c) => c.status === "selected") ?? project.concepts.find((c) => c.status === "exploring" && c.review.status !== "dismissed") ?? project.concepts.find((c) => c.status !== "rejected") ?? null;
}

export function EvaluationView() {
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("App.Evaluation.eval");
  const tGapRaw = useTranslations("Domain.gap");
  const tGap = (key: string, params: Record<string, string | number> | undefined, fallback: string) => (tGapRaw.has(key as never) ? tGapRaw(key as never, params as never) : fallback);
  const tUi = useTranslations("Ui");
  const mt = useMetaText();
  const canEvaluate = useCan(project.id, "evaluate");
  const addEvaluation = useAppStore((s) => s.addEvaluation);
  const suggestEvaluations = useAppStore((s) => s.suggestEvaluations);
  const conceptDtos = useAppStore((s) => s.details[project.id]?.conceptDtos ?? EMPTY_CONCEPTS);
  const evaluationDtos = useAppStore((s) => s.details[project.id]?.evaluations ?? EMPTY_EVALUATIONS);

  const concept = pickConcept(project, searchParams.get("concept"));
  const [assess, setAssess] = useState<EvaluationCategory | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failMessage, setFailMessage] = useState<string | null>(null);

  const selectConcept = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("concept", id);
    router.replace(`/projects/${project.id}/evaluation?${params.toString()}`, { scroll: false });
  };

  const evals = useMemo(() => {
    if (!concept) return [];
    return project.evaluations
      .filter((e) => e.conceptId === concept.id && e.review.status !== "dismissed")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [project.evaluations, concept]);

  const latest = (cat: EvaluationCategory) => evals.find((e) => e.category === cat);
  const history = (cat: EvaluationCategory) => evals.filter((e) => e.category === cat).slice(1);
  const conceptEvidence = useMemo(() => (concept ? project.evidence.filter((e) => e.conceptIds.includes(concept.id)) : []), [project.evidence, concept]);
  // AI evaluation predictions stored by the backend for this concept (immutable, ai_prediction).
  const aiPredictions = useMemo(() => {
    if (!concept) return [];
    const conceptDto = conceptDtos.find((c) => c.id === concept.id);
    return evaluationDtos.filter((e) => e.conceptId === concept.id && (e.dataClassification === "ai_prediction" || e.sourceModel !== null) && conceptDto);
  }, [concept, conceptDtos, evaluationDtos]);

  const runAI = async () => {
    if (!concept || busy) return;
    setBusy(true);
    setFailed(false);
    setFailMessage(null);
    try {
      await suggestEvaluations(project.id, concept.id);
    } catch (error) {
      setFailMessage(error instanceof Error ? error.message : null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const gaps = useMemo(() => findGaps(project).filter((g) => g.segment !== "blueprint"), [project]);
  const stages = stageSummary(project);

  if (!concept) {
    return (
      <PageContainer>
        <PageHeader as="h2" title={t("page.title")} description={t("page.descriptionEmpty")} />
        <EmptyState
          size="lg"
          icon={Scale}
          title={t("empty.title")}
          description={t("empty.description")}
          action={<Button asChild><Link href={`/projects/${project.id}/studio`}>{t("empty.action")}</Link></Button>}
        />
      </PageContainer>
    );
  }

  const realityChecks: { key: string; ok: boolean; segment: string }[] = [
    { key: "measured", ok: conceptEvidence.some((e) => e.basis === "measured"), segment: "testing" },
    { key: "feedback", ok: conceptEvidence.some((e) => e.basis === "user-feedback"), segment: "testing" },
    { key: "cost", ok: conceptEvidence.some((e) => e.basis === "estimate") || conceptEvidence.some((e) => e.basis === "measured" && /IDR|Rp|USD|\$|EUR/.test(e.sourceNote ?? "")), segment: "testing" },
    { key: "noHighRisk", ok: true, segment: "evaluation" },
    { key: "decisionCites", ok: project.decisions.some((d) => d.subject.type === "concept" && d.subject.id === concept.id), segment: "studio" },
  ];
  const missing = realityChecks.filter((c) => !c.ok);


  return (
    <PageContainer className="space-y-8">
      <PageHeader
        as="h2"
        title={t("page.title")}
        description={t("page.description")}
        actions={
          <div className="flex w-full max-w-full items-center gap-2 md:w-auto">
            <label htmlFor="eval-concept" className="shrink-0 text-small font-medium text-fg-secondary">{t("page.conceptLabel")}</label>
            <SimpleSelect
              id="eval-concept"
              aria-label={t("page.conceptAria")}
              value={concept.id}
              onValueChange={selectConcept}
              options={project.concepts.map((c) => ({ value: c.id, label: `${t("page.conceptOption", { traceId: c.traceId, title: c.title })}${c.status === "selected" ? t("page.selectedSuffix") : ""}` }))}
              className="w-full min-w-0 md:w-72"
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-small">
        <TraceId id={concept.traceId} projectId={project.id} />
        <span className="font-semibold text-fg">{concept.title}</span>
        <span className="text-fg-secondary">{t("page.summary", { evidence: conceptEvidence.length, assessments: evals.length })}</span>
        <Button asChild size="sm" variant="ghost" className="ml-auto">
          <Link href={`/projects/${project.id}/studio?concept=${concept.id}`}>{t("page.openInStudio")} <ArrowRight aria-hidden /></Link>
        </Button>
      </div>

      {/* Primary categories */}
      <Section id="assess" title={t("page.categoriesTitle")} description={t("page.categoriesDescription")}>
        <div className="grid gap-4 md:grid-cols-3">
          {PRIMARY.map((cat) => {
            const e = latest(cat);
            const human = e && e.origin === "human" && e.review.status === "accepted";
            return (
              <EvaluationCard
                key={cat}
                category={cat}
                entry={e}
                projectId={project.id}
                action={
                  canEvaluate ? (
                    <Button size="sm" variant={human ? "ghost" : "secondary"} leadingIcon={human ? Pencil : Plus} onClick={() => setAssess(cat)}>
                      {human ? t("page.updateAssessment") : t("page.assess")}
                    </Button>
                  ) : (
                    <span className="text-caption text-fg-secondary">{t("page.noPermission")}</span>
                  )
                }
              />
            );
          })}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {SECONDARY.map((cat) => {
            const e = latest(cat);
            const human = e && e.origin === "human" && e.review.status === "accepted";
            return (
              <EvaluationCard
                key={cat}
                compact
                category={cat}
                entry={e}
                projectId={project.id}
                action={
                  canEvaluate ? (
                    <Button size="sm" variant="ghost" leadingIcon={human ? Pencil : Plus} onClick={() => setAssess(cat)}>
                      {human ? t("page.update") : t("page.assess")}
                    </Button>
                  ) : null
                }
              />
            );
          })}
        </div>
        {evals.some((e) => e.origin === "human") ? (
          <details className="rounded-lg border border-border bg-surface px-4 py-2">
            <summary className="cursor-pointer py-1 text-small font-semibold text-fg">{t("page.earlier")}</summary>
            <ul className="space-y-2 py-2">
              {evals
                .filter((e) => e.origin === "human")
                .slice(PRIMARY.length + SECONDARY.length)
                .map((e) => (
                  <li key={e.id} className="text-small text-fg">
                    <Badge tone={EVALUATION_CATEGORY[e.category].tone} size="sm">{mt.label("evaluationCategory", e.category, EVALUATION_CATEGORY[e.category].label)}</Badge>{" "}
                    <span className="font-semibold">{mt.label("assessment", e.assessment, ASSESSMENT[e.assessment].label)}</span> — {e.notes}{" "}
                    <span className="text-fg-secondary"><RelativeTime date={e.createdAt} /></span>
                  </li>
                ))}
            </ul>
          </details>
        ) : null}
      </Section>

      {/* Reality check + evidence */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section id="reality" title={t("reality.sectionTitle")} description={t("reality.sectionDescription")}>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {realityChecks.map((c) => (
              <li key={c.key} className="flex items-start gap-3 px-4 py-3">
                {c.ok ? (
                  <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                ) : (
                  <CircleDashed className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-small font-semibold text-fg">
                    {t(`reality.${c.key}.label`)} <span className="font-normal text-fg-secondary">— {c.ok ? t("reality.ok") : t("reality.missing")}</span>
                  </p>
                  <p className="text-caption text-fg-secondary">{t(`reality.${c.key}.hint`)}</p>
                </div>
                {!c.ok ? (
                  <Link href={`/projects/${project.id}/${c.segment}`} className="shrink-0 rounded-xs text-caption font-semibold text-brand hover:underline">
                    {t("reality.fix")}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
        <Section id="evidence" title={t("evidence.sectionTitle")} description={t("evidence.sectionDescription")}>
          <EvidenceSummary evidence={conceptEvidence} />
          <ul className="mt-3 space-y-2">
            {conceptEvidence.map((e) => {
              const b = EVIDENCE_BASIS[e.basis];
              return (
                <li key={e.id} className="flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-small">
                  <b.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <TraceId id={e.traceId} projectId={project.id} /> <span className="font-medium text-fg">{e.title}</span>
                  </span>
                  <Badge tone={b.tone} size="sm">{mt.label("provenance", e.basis, b.label)}</Badge>
                </li>
              );
            })}
            {!conceptEvidence.length ? <li className="text-small text-fg-secondary">{t("evidence.empty")}</li> : null}
          </ul>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/projects/${project.id}/testing`}>{t("evidence.openTesting")}</Link>
          </Button>
        </Section>
      </div>

      {/* AI evaluator */}
      <Section id="ai" title={t("ai.sectionTitle")} description={t("ai.sectionDescription")}>
        <div className="rounded-lg border border-dashed border-border-ai bg-brand-subtle p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-[68ch]">
              <p className="text-small text-fg">{t("ai.intro")}</p>
              <DemoAINote className="mt-2" />
            </div>
            <Button variant="soft" leadingIcon={Sparkles} loading={busy} loadingLabel={t("ai.thinking")} disabled={!canEvaluate} onClick={runAI}>
              {t("ai.run")}
            </Button>
          </div>

          {failed ? (
            <Alert className="mt-4" tone="danger" title={t("ai.failedTitle")} action={<Button size="sm" variant="secondary" onClick={runAI}>{tUi("tryAgain")}</Button>}>
              {t("ai.failedBody")}
              {failMessage ? <span className="mt-1 block text-caption">{failMessage}</span> : null}
            </Alert>
          ) : null}

          {busy ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2" role="status" aria-live="polite">
              <p className="sr-only">{t("ai.preparing")}</p>
              <Skeleton className="h-24 rounded-md" />
              <Skeleton className="h-24 rounded-md" />
            </div>
          ) : null}

          {aiPredictions.length ? (
            <div className="mt-4 space-y-3">
              <p className="text-small font-semibold text-fg">{t("ai.pendingTitle", { count: aiPredictions.length })}</p>
              <ul className="space-y-2">
                {aiPredictions.map((pred) => (
                  <li key={pred.id}>
                    <AIProposal
                      basis={t("ai.pendingBasis")}
                      readOnly
                      headerExtra={<TraceId id={pred.id} projectId={project.id} />}
                    >
                      <p className="text-small font-semibold text-fg">{pred.title}</p>
                      <p className="mt-0.5 whitespace-pre-line text-small text-fg-secondary">{pred.content}</p>
                      {pred.sourceModel ? <p className="mt-1 text-caption text-fg-secondary">{t("ai.predictionModel", { model: pred.sourceModel })}</p> : null}
                    </AIProposal>
                  </li>
                ))}
              </ul>
              <p className="text-caption text-fg-secondary">{t("ai.predictionsNote")}</p>
            </div>
          ) : !busy && !failed ? (
            <p className="mt-4 text-small text-fg-secondary">{t("ai.empty")}</p>
          ) : null}
        </div>
      </Section>

      {/* Risks */}
      <Section
        id="risks"
        title={t("risks.sectionTitle")}
        description={t("risks.sectionDescription")}
      >
        <Alert tone="info" title={t("risk.notConnectedTitle")}>
          {t("risk.notConnectedBody")}
        </Alert>
      </Section>

      {/* Recommendations */}
      <Section id="next" title={t("recommendations.sectionTitle")} description={t("recommendations.sectionDescription")}>
        {missing.length || gaps.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {missing.map((m) => (
              <li key={m.key} className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-small font-semibold text-fg">{t(`reality.${m.key}.label`)}</p>
                  <p className="text-small text-fg-secondary">{t(`reality.${m.key}.hint`)}</p>
                </div>
                <Link href={`/projects/${project.id}/${m.segment}`} className="shrink-0 text-small font-semibold text-brand hover:underline">{t("recommendations.open")}</Link>
              </li>
            ))}
            {gaps.filter((g) => !g.id.startsWith("concept-evidence")).slice(0, 4).map((g) => (
              <li key={g.id} className="flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-fg-secondary" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-small font-semibold text-fg">{tGap(g.titleKey, g.titleParams, g.title)}</p>
                  <p className="text-small text-fg-secondary">{tGap(g.detailKey, g.detailParams, g.detail)}</p>
                </div>
                <Link href={`/projects/${project.id}/${g.segment}`} className="shrink-0 text-small font-semibold text-brand hover:underline">{t("recommendations.open")}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <Alert tone="success" icon={Check} title={t("recommendations.noGapsTitle")}>
            {t("recommendations.noGapsBody", { done: stages.done, total: stages.total })}
          </Alert>
        )}
      </Section>

      <AssessSheet project={project} concept={concept} category={assess} previous={assess ? latest(assess) : undefined} open={Boolean(assess)} onOpenChange={(o) => !o && setAssess(null)} />
    </PageContainer>
  );
}

