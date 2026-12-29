"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { z } from "zod";
import {
  ArrowRight,
  CalendarDays,
  FlaskConical,
  MessageSquareQuote,
  Pencil,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  UsersRound,
} from "lucide-react";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { EvidenceCard } from "@/components/domain/evidence-card";
import { RecordDecisionDialog } from "@/components/domain/record-decision-dialog";
import { TraceId } from "@/components/domain/trace-id";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Fieldset } from "@/components/ui/field";
import { FilterChip } from "@/components/ui/filter-chip";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { SimpleSelect } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { EVIDENCE_BASIS, TEST_METHOD, TEST_STATUS } from "@/lib/meta";
import { useCan } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Evidence, EvidenceBasis, ID, Project, TestMethod, TestPlan, TestStatus } from "@/lib/store/types";

const BASIS_ORDER: EvidenceBasis[] = ["measured", "user-feedback", "ai-assumption", "estimate"];
const METHODS = Object.keys(TEST_METHOD) as TestMethod[];

/* ------------------------------------------------------------------ */
/* Test plan form                                                      */
/* ------------------------------------------------------------------ */

const TEST_METHOD_VALUES = ["interview", "survey", "prototype-test", "observation", "experiment", "desk-research"] as const;
const TEST_STATUS_VALUES = ["planned", "running", "completed", "cancelled"] as const;

function makeTestSchema(messages: { titleShort: string; hypothesisShort: string; successCriteriaShort: string; endBeforeStart: string; wholeNumber: string }) {
  return z
    .object({
      title: z.string().trim().min(3, messages.titleShort).max(120),
      hypothesis: z.string().trim().min(10, messages.hypothesisShort).max(500),
      method: z.enum(TEST_METHOD_VALUES),
      conceptId: z.string(),
      successCriteria: z.string().trim().min(5, messages.successCriteriaShort).max(300),
      participantsPlanned: z.string(),
      participantsActual: z.string(),
      startDate: z.string(),
      endDate: z.string(),
      status: z.enum(TEST_STATUS_VALUES),
    })
    .superRefine((v, ctx) => {
      if (v.startDate && v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: messages.endBeforeStart });
      for (const k of ["participantsPlanned", "participantsActual"] as const) {
        if (v[k] !== "" && (!/^\d+$/.test(v[k]) || Number(v[k]) < 0 || Number(v[k]) > 100000)) ctx.addIssue({ code: "custom", path: [k], message: messages.wholeNumber });
      }
    });
}
type TestValues = {
  title: string;
  hypothesis: string;
  method: (typeof TEST_METHOD_VALUES)[number];
  conceptId: string;
  successCriteria: string;
  participantsPlanned: string;
  participantsActual: string;
  startDate: string;
  endDate: string;
  status: (typeof TEST_STATUS_VALUES)[number];
};

/* ------------------------------------------------------------------ */
/* Evidence form                                                       */
/* ------------------------------------------------------------------ */

const EVIDENCE_BASIS_VALUES = ["measured", "user-feedback", "estimate"] as const;
const EVIDENCE_STANCE_VALUES = ["supports", "challenges", "neutral"] as const;

function makeEvidenceSchema(messages: { titleShort: string; summaryShort: string; metricNameRequired: string; metricValueRequired: string; sampleSizeRequired: string; sourceNoteRequired: string; quoteRequired: string }) {
  return z
    .object({
      basis: z.enum(EVIDENCE_BASIS_VALUES),
      title: z.string().trim().min(3, messages.titleShort).max(120),
      summary: z.string().trim().min(10, messages.summaryShort).max(800),
      quote: z.string().trim().max(500),
      metricName: z.string().trim().max(80),
      metricValue: z.string(),
      metricUnit: z.string().trim().max(16),
      sampleSize: z.string(),
      sourceNote: z.string().trim().max(160),
      stance: z.enum(EVIDENCE_STANCE_VALUES),
      testId: z.string(),
      conceptIds: z.array(z.string()),
    })
    .superRefine((v, ctx) => {
      if (v.basis === "measured") {
        if (!v.metricName) ctx.addIssue({ code: "custom", path: ["metricName"], message: messages.metricNameRequired });
        if (v.metricValue === "" || Number.isNaN(Number(v.metricValue))) ctx.addIssue({ code: "custom", path: ["metricValue"], message: messages.metricValueRequired });
        if (!/^\d+$/.test(v.sampleSize) || Number(v.sampleSize) < 1) ctx.addIssue({ code: "custom", path: ["sampleSize"], message: messages.sampleSizeRequired });
        if (!v.sourceNote) ctx.addIssue({ code: "custom", path: ["sourceNote"], message: messages.sourceNoteRequired });
      }
      if (v.basis === "user-feedback" && !v.quote) ctx.addIssue({ code: "custom", path: ["quote"], message: messages.quoteRequired });
    });
}
type EvidenceValues = {
  basis: (typeof EVIDENCE_BASIS_VALUES)[number];
  title: string;
  summary: string;
  quote: string;
  metricName: string;
  metricValue: string;
  metricUnit: string;
  sampleSize: string;
  sourceNote: string;
  stance: (typeof EVIDENCE_STANCE_VALUES)[number];
  testId: string;
  conceptIds: string[];
};

function EvidenceSheet({ project, evidence, open, onOpenChange, defaultTestId, defaultConceptId }: { project: Project; evidence: Evidence | null; open: boolean; onOpenChange: (o: boolean) => void; defaultTestId?: ID; defaultConceptId?: ID }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="lg" className="p-0">
        {open ? <EvidenceForm project={project} evidence={evidence} defaultTestId={defaultTestId} defaultConceptId={defaultConceptId} onDone={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function EvidenceForm({ project, evidence, defaultTestId, defaultConceptId, onDone }: { project: Project; evidence: Evidence | null; defaultTestId?: ID; defaultConceptId?: ID; onDone: () => void }) {
  const addEvidence = useAppStore((s) => s.addEvidence);
  const updateEvidence = useAppStore((s) => s.updateEvidence);
  const t = useTranslations("App.Evaluation.testing");
  const tCommon = useTranslations("Common");
  const isAI = evidence?.basis === "ai-assumption";
  const evidenceSchema = useMemo(
    () =>
      makeEvidenceSchema({
        titleShort: t("evidenceForm.errors.titleShort"),
        summaryShort: t("evidenceForm.errors.summaryShort"),
        metricNameRequired: t("evidenceForm.errors.metricNameRequired"),
        metricValueRequired: t("evidenceForm.errors.metricValueRequired"),
        sampleSizeRequired: t("evidenceForm.errors.sampleSizeRequired"),
        sourceNoteRequired: t("evidenceForm.errors.sourceNoteRequired"),
        quoteRequired: t("evidenceForm.errors.quoteRequired"),
      }),
    [t],
  );
  const form = useForm<EvidenceValues>({
    resolver: zodResolver(evidenceSchema),
    mode: "onTouched",
    defaultValues: {
      basis: evidence && evidence.basis !== "ai-assumption" ? evidence.basis : "measured",
      title: evidence?.title ?? "",
      summary: evidence?.summary ?? "",
      quote: evidence?.quote ?? "",
      metricName: evidence?.metric?.name ?? "",
      metricValue: evidence?.metric?.value !== undefined ? String(evidence.metric.value) : "",
      metricUnit: evidence?.metric?.unit ?? "",
      sampleSize: evidence?.metric?.sampleSize !== undefined ? String(evidence.metric.sampleSize) : "",
      sourceNote: evidence?.sourceNote ?? "",
      stance: evidence?.stance ?? "neutral",
      testId: evidence?.testId ?? defaultTestId ?? "",
      conceptIds: evidence?.conceptIds ?? (defaultConceptId ? [defaultConceptId] : []),
    },
  });
  const basis = form.watch("basis");
  const [saving, setSaving] = useState(false);
  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    const metric = v.basis === "measured" || (v.basis === "estimate" && v.metricValue !== "" && !Number.isNaN(Number(v.metricValue)))
      ? { name: v.metricName || t("evidenceForm.estimateFallback"), value: Number(v.metricValue), unit: v.metricUnit || undefined, sampleSize: v.basis === "measured" ? Number(v.sampleSize) : undefined }
      : undefined;
    const payload = {
      basis: v.basis as EvidenceBasis,
      title: v.title,
      summary: v.summary,
      quote: v.basis === "user-feedback" ? v.quote : undefined,
      metric,
      stance: v.stance,
      conceptIds: v.conceptIds,
      sourceNote: v.sourceNote || undefined,
    };
    setSaving(true);
    const action = evidence
      ? updateEvidence(project.id, evidence.id, payload).then(() => {
          toast.success(t("evidenceForm.toastUpdated", { traceId: evidence.traceId }));
        })
      : addEvidence(project.id, payload).then(() => {
          toast.success(t("evidenceForm.toastRecorded"), { description: t("evidenceForm.toastRecordedDescription") });
        });
    void action
      .then(() => onDone())
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });
  const basisOptions: { value: EvidenceValues["basis"]; title: string; description: string }[] = [
    { value: "measured", title: t("evidenceForm.basisOptions.measured.title"), description: t("evidenceForm.basisOptions.measured.description") },
    { value: "user-feedback", title: t("evidenceForm.basisOptions.user-feedback.title"), description: t("evidenceForm.basisOptions.user-feedback.description") },
    { value: "estimate", title: t("evidenceForm.basisOptions.estimate.title"), description: t("evidenceForm.basisOptions.estimate.description") },
  ];
  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>{evidence ? t("evidenceForm.editTitle", { traceId: evidence.traceId }) : t("evidenceForm.recordTitle")}</SheetTitle>
        <SheetDescription>{t("evidenceForm.description")}</SheetDescription>
      </SheetHeader>
      <SheetBody className="space-y-4">
        {isAI ? (
          <Alert tone="info" icon={Sparkles} title={t("evidenceForm.aiTitle")}>
            {t("evidenceForm.aiBody")}
          </Alert>
        ) : (
          <Controller
            control={form.control}
            name="basis"
            render={({ field }) => (
              <Fieldset legend={t("evidenceForm.kindLegend")} required>
                <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-3">
                  {basisOptions.map((b) => (
                    <RadioCard key={b.value} value={b.value} title={b.title} description={b.description} icon={EVIDENCE_BASIS[b.value].icon} />
                  ))}
                </RadioCardGroup>
                <p className="mt-1 text-caption text-fg-secondary">{t("evidenceForm.kindNote")}</p>
              </Fieldset>
            )}
          />
        )}
        <Field label={t("evidenceForm.titleLabel")} required error={form.formState.errors.title?.message}>
          <Input {...form.register("title")} autoComplete="off" />
        </Field>
        {basis === "measured" ? (
          <div className="grid gap-4 rounded-md border border-border bg-sunken p-3 sm:grid-cols-2">
            <Field label={t("evidenceForm.metricNameLabel")} required error={(form.formState.errors as Record<string, { message?: string }>).metricName?.message}>
              <Input {...form.register("metricName")} autoComplete="off" placeholder={t("evidenceForm.metricNamePlaceholder")} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("evidenceForm.valueLabel")} required error={(form.formState.errors as Record<string, { message?: string }>).metricValue?.message}>
                <Input {...form.register("metricValue")} inputMode="decimal" autoComplete="off" placeholder="6.5" />
              </Field>
              <Field label={t("evidenceForm.unitLabel")} optional>
                <Input {...form.register("metricUnit")} autoComplete="off" placeholder={t("evidenceForm.unitPlaceholder")} />
              </Field>
            </div>
            <Field label={t("evidenceForm.sampleSizeLabel")} required description={t("evidenceForm.sampleSizeDescription")} error={(form.formState.errors as Record<string, { message?: string }>).sampleSize?.message}>
              <Input {...form.register("sampleSize")} inputMode="numeric" autoComplete="off" placeholder={t("evidenceForm.sampleSizePlaceholder")} />
            </Field>
            <Field label={t("evidenceForm.sourceNoteLabel")} required error={(form.formState.errors as Record<string, { message?: string }>).sourceNote?.message}>
              <Input {...form.register("sourceNote")} autoComplete="off" placeholder={t("evidenceForm.sourceNotePlaceholder")} />
            </Field>
          </div>
        ) : null}
        {basis === "user-feedback" ? (
          <>
            <Field label={t("evidenceForm.quoteLabel")} required description={t("evidenceForm.quoteDescription")} error={(form.formState.errors as Record<string, { message?: string }>).quote?.message} counter={{ value: (form.watch("quote") ?? "").length, max: 500 }}>
              <Textarea {...form.register("quote")} autoResize minRows={2} placeholder={t("evidenceForm.quotePlaceholder")} />
            </Field>
            <Field label={t("evidenceForm.whoWhereLabel")} optional description={t("evidenceForm.whoWhereDescription")}>
              <Input {...form.register("sourceNote")} autoComplete="off" />
            </Field>
          </>
        ) : null}
        {basis === "estimate" ? (
          <>
            <div className="grid gap-4 rounded-md border border-border bg-sunken p-3 sm:grid-cols-2">
              <Field label={t("evidenceForm.estimateWhatLabel")} optional>
                <Input {...form.register("metricName")} autoComplete="off" placeholder={t("evidenceForm.estimateWhatPlaceholder")} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("evidenceForm.valueLabel")} optional>
                  <Input {...form.register("metricValue")} inputMode="decimal" autoComplete="off" />
                </Field>
                <Field label={t("evidenceForm.unitLabel")} optional>
                  <Input {...form.register("metricUnit")} autoComplete="off" placeholder={t("evidenceForm.unitIdrPlaceholder")} />
                </Field>
              </div>
              <Field label={t("evidenceForm.estimateHowLabel")} optional>
                <Input {...form.register("sourceNote")} autoComplete="off" placeholder={t("evidenceForm.estimateHowPlaceholder")} />
              </Field>
            </div>
            <p className="text-caption text-fg-secondary">{t("evidenceForm.estimateNote")}</p>
          </>
        ) : null}
        <Field label={t("evidenceForm.summaryLabel")} required description={t("evidenceForm.summaryDescription")} error={form.formState.errors.summary?.message} counter={{ value: (form.watch("summary") ?? "").length, max: 800 }}>
          <Textarea {...form.register("summary")} autoResize minRows={3} />
        </Field>
        <Controller control={form.control} name="stance" render={({ field }) => (
          <Fieldset legend={t("evidenceForm.stanceLegend")} required>
            <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-3">
              <RadioCard value="supports" title={t("evidenceForm.stance.supports.title")} description={t("evidenceForm.stance.supports.description")} />
              <RadioCard value="challenges" title={t("evidenceForm.stance.challenges.title")} description={t("evidenceForm.stance.challenges.description")} />
              <RadioCard value="neutral" title={t("evidenceForm.stance.neutral.title")} description={t("evidenceForm.stance.neutral.description")} />
            </RadioCardGroup>
          </Fieldset>
        )} />
        <Controller control={form.control} name="conceptIds" render={({ field }) => (
          <Fieldset legend={t("evidenceForm.conceptsLegend")} optional>
            {project.concepts.length ? project.concepts.map((c) => (
              <CheckboxField key={c.id} checked={field.value.includes(c.id)} onCheckedChange={(on) => field.onChange(on ? [...field.value, c.id] : field.value.filter((x) => x !== c.id))} label={<span className="flex items-center gap-2"><TraceId id={c.traceId} /><span>{c.title}</span></span>} />
            )) : <p className="text-small text-fg-secondary">{t("evidenceForm.noConcepts")}</p>}
          </Fieldset>
        )} />
      </SheetBody>
      <SheetFooter>
        <Button variant="secondary" onClick={onDone}>{tCommon("cancel")}</Button>
        <Button type="submit" loading={saving}>{evidence ? t("evidenceForm.save") : t("evidenceForm.submit")}</Button>
      </SheetFooter>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const COLUMNS: { status: TestStatus }[] = [
  { status: "planned" },
  { status: "running" },
  { status: "completed" },
];

export function TestingView() {
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("App.Evaluation.testing");
  const mt = useMetaText();
  const canAddEvidence = useCan(project.id, "add-evidence");
  const removeEvidence = useAppStore((s) => s.removeEvidence);

  const [evidenceSheet, setEvidenceSheet] = useState<{ open: boolean; evidence: Evidence | null; testId?: ID }>({ open: false, evidence: null });
  const [removingEvidence, setRemovingEvidence] = useState<Evidence | null>(null);
  const [basisFilter, setBasisFilter] = useState<Set<EvidenceBasis>>(new Set());

  const evParam = searchParams.get("evidence");
  const highlighted = evParam ? project.evidence.find((e) => e.id === evParam) ?? null : null;
  const highlightRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (highlighted) highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlighted]);

  const counts = useMemo(() => {
    const m = new Map<EvidenceBasis, number>();
    for (const e of project.evidence) m.set(e.basis, (m.get(e.basis) ?? 0) + 1);
    return m;
  }, [project.evidence]);

  const visibleEvidence = useMemo(
    () => [...project.evidence].sort((a, b) => b.collectedAt.localeCompare(a.collectedAt)).filter((e) => !basisFilter.size || basisFilter.has(e.basis)),
    [project.evidence, basisFilter],
  );
  const quotes = visibleEvidence.filter((e) => e.basis === "user-feedback");
  const selectedConceptId = project.concepts.find((c) => c.status === "selected")?.id ?? project.concepts[0]?.id;

  return (
    <PageContainer className="space-y-8">
      <PageHeader
        as="h2"
        title={t("header.title")}
        description={t("header.description")}
        actions={
          <Button size="sm" leadingIcon={Plus} disabled={!canAddEvidence} onClick={() => setEvidenceSheet({ open: true, evidence: null })}>
            {t("header.recordEvidence")}
          </Button>
        }
      />

      {!canAddEvidence ? (
        <Alert tone="info" title={t("header.readOnlyTitle")}>
          {t("header.readOnlyBody")}
        </Alert>
      ) : null}

      {/* Tests */}
      <Section id="tests" title={t("tests.sectionTitle")} description={t("tests.sectionDescription")}>
        <Alert tone="info" title={t("tests.notConnectedTitle")}>
          {t("tests.notConnectedBody")}
        </Alert>
      </Section>

      {/* Evidence library */}
      <Section
        id="evidence"
        title={t("library.sectionTitle")}
        description={t("library.sectionDescription")}
        actions={
          <Button size="sm" variant="secondary" leadingIcon={Plus} disabled={!canAddEvidence} onClick={() => setEvidenceSheet({ open: true, evidence: null })}>
            {t("header.recordEvidence")}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("library.filterAria")}>
          {BASIS_ORDER.map((b) => {
            const meta = EVIDENCE_BASIS[b];
            const n = counts.get(b) ?? 0;
            return (
              <FilterChip key={b} icon={meta.icon} count={n} pressed={basisFilter.has(b)} onPressedChange={(p) => setBasisFilter((prev) => { const next = new Set(prev); if (p) next.add(b); else next.delete(b); return next; })}>
                {mt.label("provenance", b, meta.label)}
              </FilterChip>
            );
          })}
          {basisFilter.size ? <Button size="sm" variant="ghost" onClick={() => setBasisFilter(new Set())}>{t("library.clear")}</Button> : null}
        </div>
        <p className="text-caption text-fg-secondary">
          {t("library.note")}
        </p>

        {highlighted ? (
          <div ref={highlightRef} className="flex flex-wrap items-center gap-2 rounded-md border border-brand bg-brand-subtle px-3 py-2 text-small">
            <span className="text-fg">{t("library.showingPrefix")}<TraceId id={highlighted.traceId} projectId={project.id} />{t("library.showingSuffix")}</span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => router.replace(`/projects/${project.id}/testing`, { scroll: false })}>{t("library.showAll")}</Button>
          </div>
        ) : null}

        {project.evidence.length ? (
          visibleEvidence.length ? (
            <>
              {quotes.length ? (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-2 text-h4 text-fg"><MessageSquareQuote className="size-4 text-info" aria-hidden /> {t("library.whatUsersSaid")} <span className="text-caption font-normal text-fg-secondary">{t("library.quotes", { count: quotes.length })}</span></h3>
                  <ul className="grid gap-3 md:grid-cols-2">
                    {quotes.map((e) => (
                      <li key={e.id}>
                        <EvidenceCard evidence={e} projectId={project.id} highlighted={highlighted?.id === e.id} variant="compact" onEdit={canAddEvidence ? () => setEvidenceSheet({ open: true, evidence: e }) : undefined} onRemove={canAddEvidence ? () => setRemovingEvidence(e) : undefined} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <ul className="grid gap-4 lg:grid-cols-2">
                {visibleEvidence.filter((e) => e.basis !== "user-feedback").map((e) => (
                  <li key={e.id} className="flex flex-col">
                    <EvidenceCard
                      evidence={e}
                      projectId={project.id}
                      highlighted={highlighted?.id === e.id}
                      onEdit={canAddEvidence ? () => setEvidenceSheet({ open: true, evidence: e }) : undefined}
                      onRemove={canAddEvidence ? () => setRemovingEvidence(e) : undefined}
                      className="flex-1"
                    />
                  </li>
                ))}
              </ul>
              <p className="text-caption text-fg-secondary">
                <Sparkles className="mr-1 inline size-3.5 text-brand" aria-hidden />
                {t("library.challengeNote")}
              </p>
              {selectedConceptId ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/projects/${project.id}/studio?concept=${selectedConceptId}`}>{t("library.reviseInStudio")}</Link>
                </Button>
              ) : null}
            </>
          ) : (
            <EmptyState size="sm" icon={FlaskConical} title={t("library.noFilterTitle")} description={t("library.noFilterDescription")} action={<Button variant="secondary" size="sm" onClick={() => setBasisFilter(new Set())}>{t("library.clearFilter")}</Button>} />
          )
        ) : (
          <EmptyState
            size="lg"
            icon={FlaskConical}
            title={t("library.emptyTitle")}
            description={t("library.emptyDescription")}
            action={canAddEvidence ? <Button leadingIcon={Plus} onClick={() => setEvidenceSheet({ open: true, evidence: null })}>{t("library.emptyAction")}</Button> : undefined}
          />
        )}
      </Section>

      <EvidenceSheet project={project} evidence={evidenceSheet.evidence} open={evidenceSheet.open} onOpenChange={(o) => setEvidenceSheet((s) => ({ ...s, open: o }))} defaultConceptId={selectedConceptId} />
      <ConfirmDialog
        open={Boolean(removingEvidence)}
        onOpenChange={(o) => !o && setRemovingEvidence(null)}
        tone="destructive"
        title={t("removeEvidence.title", { traceId: removingEvidence?.traceId ?? "" })}
        description={t("removeEvidence.description")}
        confirmLabel={t("removeEvidence.confirm")}
        onConfirm={() => {
          if (removingEvidence) {
            void removeEvidence(project.id, removingEvidence.id)
              .then(() => toast.success(t("removeEvidence.toast", { traceId: removingEvidence.traceId })))
              .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
          }
          setRemovingEvidence(null);
        }}
      />
    </PageContainer>
  );
}

