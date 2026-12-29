"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleX,
  Dna,
  History,
  Lightbulb,
  ListChecks,
  Pencil,
  RotateCcw,
  Save,
  ScanSearch,
  Sparkles,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { ProvenanceBadge } from "@/components/domain/provenance-badge";
import { RelativeTime } from "@/components/domain/relative-time";
import { TraceId } from "@/components/domain/trace-id";
import { UserChip } from "@/components/domain/user-chip";
import { VersionHistory } from "@/components/domain/version-history";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useCan, useCurrentUser, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { IdeaFields, IdeaInsight, IdeaInsightKind, ID, UserProfile } from "@/lib/store/types";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const FIELDS: {
  key: keyof IdeaFields;
  max: number;
  rows: number;
}[] = [
  {
    key: "rawIdea",
    max: 1200,
    rows: 5,
  },
  {
    key: "problem",
    max: 600,
    rows: 3,
  },
  {
    key: "targetUsers",
    max: 400,
    rows: 2,
  },
  {
    key: "expectedOutcome",
    max: 400,
    rows: 2,
  },
  {
    key: "limitations",
    max: 400,
    rows: 2,
  },
];

const INSIGHT_GROUPS: { key: string; kinds: IdeaInsightKind[]; icon: typeof Lightbulb }[] = [
  { key: "problem", kinds: ["problem"], icon: Target },
  { key: "users", kinds: ["target-user"], icon: UserRound },
  { key: "goals", kinds: ["goal", "function"], icon: ListChecks },
  { key: "gaps", kinds: ["gap"], icon: ScanSearch },
  { key: "suggestions", kinds: ["suggestion"], icon: Lightbulb },
];

const APPLY_TARGETS: Record<IdeaInsightKind, { field: keyof IdeaFields }[]> = {
  problem: [{ field: "problem" }],
  "target-user": [
    { field: "targetUsers" },
    { field: "problem" },
  ],
  goal: [{ field: "expectedOutcome" }],
  function: [
    { field: "rawIdea" },
    { field: "expectedOutcome" },
  ],
  gap: [
    { field: "problem" },
    { field: "targetUsers" },
    { field: "expectedOutcome" },
    { field: "limitations" },
  ],
  suggestion: [
    { field: "limitations" },
    { field: "expectedOutcome" },
    { field: "rawIdea" },
  ],
};

const SIGNAL: Record<"clear" | "partial" | "missing", { icon: typeof CircleCheck; className: string }> = {
  clear: { icon: CircleCheck, className: "text-success" },
  partial: { icon: CircleDashed, className: "text-warning" },
  missing: { icon: CircleX, className: "text-fg-secondary" },
};

function makeIdeaSchema(messages: {
  rawIdea: string;
  problem: string;
  targetUsers: string;
  expectedOutcome: string;
  limitations: string;
}) {
  return z.object({
    rawIdea: z.string().trim().max(1200, messages.rawIdea),
    problem: z.string().trim().max(600, messages.problem),
    targetUsers: z.string().trim().max(400, messages.targetUsers),
    expectedOutcome: z.string().trim().max(400, messages.expectedOutcome),
    limitations: z.string().trim().max(400, messages.limitations),
  });
}
type IdeaValues = z.infer<ReturnType<typeof makeIdeaSchema>>;

function toValues(f: IdeaFields): IdeaValues {
  return { rawIdea: f.rawIdea, problem: f.problem, targetUsers: f.targetUsers, expectedOutcome: f.expectedOutcome, limitations: f.limitations };
}

function displayName(users: Record<ID, UserProfile>, meId: string | undefined, id: ID | undefined, you: string) {
  if (!id) return undefined;
  if (id === meId) return you;
  return users[id]?.name;
}

/* ------------------------------------------------------------------ */
/* Insight card                                                        */
/* ------------------------------------------------------------------ */

function InsightCard({
  insight,
  basedOnVersion,
  stale,
  onApply,
}: {
  insight: IdeaInsight;
  basedOnVersion: number;
  stale: boolean;
  onApply: (insight: IdeaInsight) => void;
}) {
  const t = useTranslations("App.Idea");
  const tPeople = useTranslations("App.Domain.people");
  const project = useWorkspaceProject();
  const users = useUsers();
  const me = useCurrentUser();
  const canEdit = useCan(project.id, "edit-idea");
  const targets = APPLY_TARGETS[insight.kind] ?? [];
  const reviewer = displayName(users, me?.id, insight.review.reviewedBy, tPeople("youLower"));
  return (
    <AIProposal
      status={insight.review.status}
      basis={insight.basis}
      reviewedBy={reviewer}
      readOnly
      headerExtra={<TraceId id={insight.traceId} projectId={project.id} />}
      actions={
        targets.length && canEdit ? (
          <Button size="sm" variant="ghost" leadingIcon={Pencil} onClick={() => onApply(insight)} disabled={stale}>
            {t("insightCard.apply")}
          </Button>
        ) : null
      }
    >
      <p className="font-semibold text-fg">{insight.title}</p>
      <p className="mt-1 text-small text-fg-secondary">{insight.detail}</p>
      {stale && insight.review.status === "proposed" ? (
        <p className="mt-2 text-caption text-fg-secondary">{t("insightCard.stale")}</p>
      ) : null}
      <span className="sr-only">{t("insightCard.basedOnVersion", { version: basedOnVersion })}</span>
    </AIProposal>
  );
}

/* ------------------------------------------------------------------ */
/* Apply dialog                                                        */
/* ------------------------------------------------------------------ */

function ApplyDialog({ insight, onClose }: { insight: IdeaInsight | null; onClose: () => void }) {
  const t = useTranslations("App.Idea");
  const tCommon = useTranslations("Common");
  const project = useWorkspaceProject();
  const applyInsightToIdea = useAppStore((s) => s.applyInsightToIdea);
  const [applying, setApplying] = useState(false);
  const targets = insight ? APPLY_TARGETS[insight.kind] : [];
  const [field, setField] = useState<keyof IdeaFields>(targets[0]?.field ?? "rawIdea");
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const analysis = insight ? project.analyses.find((a) => a.insights.some((i) => i.id === insight.id)) : undefined;

  // Reset the editable text when a different insight is opened.
  const [lastId, setLastId] = useState<string | null>(null);
  if (insight && insight.id !== lastId) {
    setLastId(insight.id);
    setField(targets[0]?.field ?? "rawIdea");
    setText(insight.kind === "problem" ? insight.title : `${insight.title}\n${insight.detail}`);
    setTouched(false);
  }
  if (!insight || !analysis) return null;

  const current = project.idea[field];
  const error = touched && text.trim().length < 3 ? t("applyDialog.minWords") : undefined;
  const tooLong = text.length > 1200;
  const same = current.trim() === text.trim();

  return (
    <Dialog open={Boolean(insight)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("applyDialog.title")}</DialogTitle>
          <DialogDescription>
            <TraceId id={insight.traceId} projectId={project.id} /> {t("applyDialog.description")}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 pb-4">
          <div className="rounded-md border border-dashed border-border-ai bg-brand-subtle p-3 text-small">
            <p className="font-semibold text-fg">{insight.title}</p>
            <p className="mt-0.5 text-fg-secondary">{insight.detail}</p>
          </div>
          {targets.length > 1 ? (
            <fieldset>
              <legend className="mb-1.5 text-small font-semibold text-fg">{t("applyDialog.whichField")}</legend>
              <div className="flex flex-wrap gap-2">
                {targets.map((target) => (
                  <button
                    key={target.field}
                    type="button"
                    aria-pressed={field === target.field}
                    onClick={() => setField(target.field)}
                    className={cn(
                      "h-9 rounded-full border px-3 text-small font-medium",
                      field === target.field ? "border-transparent bg-brand-soft text-brand-soft-fg" : "border-border-strong bg-surface text-fg-secondary hover:text-fg",
                    )}
                  >
                    {t(`targetLabels.${target.field}`)}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}
          <Field
            label={t("applyDialog.fieldLabel", { field: t(`fields.${field}.label`) })}
            description={t("applyDialog.fieldDescription")}
            error={error ?? (tooLong ? t("applyDialog.tooLong") : undefined)}
            counter={{ value: text.length, max: 1200 }}
          >
            <Textarea value={text} onChange={(e) => { setText(e.target.value); setTouched(true); }} autoResize minRows={4} />
          </Field>
          {current.trim() ? (
            <details className="rounded-md border border-border bg-sunken px-3 py-2 text-small">
              <summary className="cursor-pointer font-semibold text-fg">{t("applyDialog.currentText")}</summary>
              <p className="mt-2 whitespace-pre-line text-fg-secondary">{current}</p>
            </details>
          ) : null}
          {same ? <p className="text-caption text-fg-secondary">{t("applyDialog.identical")}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button
            disabled={text.trim().length < 3 || tooLong || same}
            loading={applying}
            onClick={() => {
              setTouched(true);
              if (text.trim().length < 3 || tooLong || same) return;
              setApplying(true);
              const fieldKey = field === "problem" ? "problem" : field === "targetUsers" ? "targetUsers" : "rawIdea";
              void applyInsightToIdea(project.id, fieldKey, text.trim())
                .then(() => {
                  toast.success(t("applyDialog.appliedToast", { traceId: insight.traceId, version: (project.ideaVersions.at(-1)?.version ?? 0) + 1 }), {
                    description: t("applyDialog.appliedToastDescription"),
                  });
                  onClose();
                })
                .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
                .finally(() => setApplying(false));
            }}
          >
            {t("applyDialog.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Analysis panel                                                      */
/* ------------------------------------------------------------------ */

function AnalysisPanel({ onApply }: { onApply: (i: IdeaInsight) => void }) {
  const t = useTranslations("App.Idea");
  const tUi = useTranslations("Ui");
  const project = useWorkspaceProject();
  const canEdit = useCan(project.id, "edit-idea");
  const runIdeaAnalysis = useAppStore((s) => s.runIdeaAnalysis);
  const reviewAnalysis = useAppStore((s) => s.reviewAnalysis);
  const details = useAppStore((s) => s.details[project.id]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failMessage, setFailMessage] = useState<string | null>(null);
  const [showDismissed, setShowDismissed] = useState(false);
  const [olderOpen, setOlderOpen] = useState(false);
  const [rationale, setRationale] = useState("");
  const [reviewing, setReviewing] = useState(false);

  const latest = project.analyses[0];
  const latestRun = details?.analysisRuns.find((r) => r.analysisType === "idea_analysis" && r.id === latest?.id) ?? null;
  const currentVersion = project.ideaVersions.at(-1)?.version ?? 0;
  const hasIdea = project.idea.rawIdea.trim().length > 0;

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setFailMessage(null);
    try {
      await runIdeaAnalysis(project.id, "analysis");
      toast.success(t("analysis.readyToast"), { description: t("analysis.readyToastDescription", { count: latest?.insights.length ?? 0 }) });
    } catch (error) {
      setFailMessage(error instanceof Error ? error.message : null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const review = async (decision: "accepted" | "rejected" | "revision_requested") => {
    if (!latestRun || reviewing) return;
    if (rationale.trim().length < 3) {
      toast.error(t("analysis.rationaleRequired"));
      return;
    }
    setReviewing(true);
    try {
      await reviewAnalysis(project.id, latestRun.id, decision, rationale.trim());
      setRationale("");
      toast.success(t("analysis.reviewedToast"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setReviewing(false);
    }
  };

  if (!hasIdea && !latest) {
    return (
      <EmptyState
        icon={Sparkles}
        title={t("analysis.emptyIdeaTitle")}
        description={t("analysis.emptyIdeaDescription")}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h4 text-fg">{t("analysis.heading")}</h3>
          <p className="text-small text-fg-secondary">
            {latest ? (
              <>
                {t("analysis.basedOn", { version: latest.basedOnVersion })} · <RelativeTime date={latest.createdAt} />
                {latestRun ? <> · {latestRun.modelId}</> : null}
              </>
            ) : (
              t("analysis.subtitle")
            )}
          </p>
        </div>
        <Button leadingIcon={Sparkles} loading={busy} loadingLabel={t("analysis.analyzing")} disabled={!hasIdea || !canEdit} onClick={run}>
          {latest ? t("analysis.analyzeAgain") : t("analysis.analyze")}
        </Button>
      </div>
      <DemoAINote />

      {failed ? (
        <Alert tone="danger" title={t("analysis.failedTitle")} action={<Button size="sm" variant="secondary" onClick={run}>{tUi("tryAgain")}</Button>}>
          {failMessage ? t("analysis.failedBody") : t("analysis.failedBody")}
          {failMessage ? <span className="mt-1 block text-caption">{failMessage}</span> : null}
        </Alert>
      ) : null}

      {busy ? (
        <div className="space-y-4" role="status" aria-live="polite">
          <p className="text-small text-fg-secondary">{t("analysis.busy")}</p>
          <Skeleton className="h-28 w-full rounded-md" />
          <div className="space-y-3">
            <Skeleton className="h-20 w-full rounded-md" />
            <Skeleton className="h-20 w-full rounded-md" />
            <Skeleton className="h-20 w-full rounded-md" />
          </div>
        </div>
      ) : null}

      {!busy && !latest ? (
        <EmptyState
          icon={Dna}
          title={t("analysis.emptyTitle")}
          description={t("analysis.emptyDescription")}
        />
      ) : null}

      {!busy && latest ? (
        <>
          {latest.basedOnVersion !== currentVersion ? (
            <Alert tone="info" title={t("analysis.staleTitle")}>
              {t("analysis.staleBody", { latest: latest.basedOnVersion, current: currentVersion })}
            </Alert>
          ) : null}

          {latestRun && canEdit ? (
            <section aria-labelledby="analysis-review-title" className="space-y-2 rounded-md border border-border bg-surface p-3">
              <h4 id="analysis-review-title" className="text-h4 text-fg">{t("analysis.reviewTitle")}</h4>
              <p className="text-caption text-fg-secondary">{t("analysis.reviewNote")}</p>
              {latestRun.reviewStatus !== "unreviewed" ? (
                <p className="text-small font-medium text-fg">{t("analysis.reviewedState", { status: latestRun.reviewStatus })}</p>
              ) : null}
              <Field label={t("analysis.rationaleLabel")} required>
                <Textarea value={rationale} onChange={(e) => setRationale(e.target.value)} autoResize minRows={2} placeholder={t("analysis.rationalePlaceholder")} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="soft" loading={reviewing} onClick={() => void review("accepted")}>{t("analysis.reviewAccept")}</Button>
                <Button size="sm" variant="ghost" loading={reviewing} onClick={() => void review("rejected")}>{t("analysis.reviewReject")}</Button>
                <Button size="sm" variant="ghost" loading={reviewing} onClick={() => void review("revision_requested")}>{t("analysis.reviewRevise")}</Button>
              </div>
            </section>
          ) : null}

          <section aria-labelledby="dna-title" className="space-y-3">
            <div>
              <h4 id="dna-title" className="flex items-center gap-2 text-h4 text-fg">
                <Dna className="size-4 text-brand" aria-hidden />
                {t("analysis.dnaTitle")}
              </h4>
              <p className="text-small text-fg-secondary">{t("analysis.dnaDescription")}</p>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              {latest.dna.map((strand) => {
                const sig = SIGNAL[strand.signal];
                const aiStrand = strand.source === "ai-inference";
                return (
                  <div
                    key={strand.label}
                    className={cn(
                      "rounded-md border p-3",
                      aiStrand ? "border-dashed border-border-ai bg-brand-subtle" : "border-border bg-surface",
                    )}
                  >
                    <dt className="flex flex-wrap items-center gap-2">
                      <span className="text-small font-semibold text-fg">{strand.label}</span>
                      {aiStrand ? (
                        <Badge tone="brand" size="sm" icon={Sparkles} className="border border-dashed border-border-ai">
                          {t("analysis.aiInference")}
                        </Badge>
                      ) : (
                        <Badge tone="neutral" size="sm">
                          {t("analysis.fromInput")}
                        </Badge>
                      )}
                      <span className={cn("ml-auto inline-flex items-center gap-1 text-caption font-medium", sig.className)}>
                        <sig.icon className="size-3.5" aria-hidden />
                        {t(`signals.${strand.signal}`)}
                      </span>
                    </dt>
                    <dd className="mt-1.5 text-small text-fg">{strand.value}</dd>
                  </div>
                );
              })}
            </dl>
          </section>

          <div className="space-y-6">
            {INSIGHT_GROUPS.map((group) => {
              const all = latest.insights.filter((i) => group.kinds.includes(i.kind));
              if (!all.length) return null;
              const visible = all.filter((i) => showDismissed || i.review.status !== "dismissed");
              if (!visible.length) return null;
              const pending = all.filter((i) => i.review.status === "proposed").length;
              const accepted = all.filter((i) => i.review.status === "accepted").length;
              return (
                <section key={group.key} aria-labelledby={`group-${group.key}`} className="space-y-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h4 id={`group-${group.key}`} className="flex items-center gap-2 text-h4 text-fg">
                      <group.icon className="size-4 text-brand" aria-hidden />
                      {t(`insightGroups.${group.key}.title`)}
                    </h4>
                    <span className="text-caption text-fg-secondary tabular">
                      {pending ? t("pendingCount", { count: pending }) : accepted ? t("analysis.acceptedCount", { count: accepted }) : t("analysis.reviewed")}
                    </span>
                  </div>
                  <p className="text-small text-fg-secondary">{t(`insightGroups.${group.key}.description`)}</p>
                  <div className="space-y-3">
                    {visible.map((insight) => (
                      <InsightCard
                        key={insight.id}
                        insight={insight}
                        basedOnVersion={latest.basedOnVersion}
                        stale={latest.basedOnVersion !== currentVersion}
                        onApply={onApply}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
            {latest.insights.some((i) => i.review.status === "dismissed") ? (
              <Button variant="ghost" size="sm" aria-pressed={showDismissed} onClick={() => setShowDismissed((v) => !v)}>
                {showDismissed ? t("analysis.hideDismissed") : t("analysis.showDismissed", { count: latest.insights.filter((i) => i.review.status === "dismissed").length })}
              </Button>
            ) : null}
          </div>

          {project.analyses.length > 1 ? (
            <div className="rounded-lg border border-border">
              <button
                type="button"
                onClick={() => setOlderOpen((v) => !v)}
                aria-expanded={olderOpen}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-small font-semibold text-fg"
              >
                <span className="flex items-center gap-2">
                  <History className="size-4 text-fg-secondary" aria-hidden />
                  {t("analysis.earlierAnalyses", { count: project.analyses.length - 1 })}
                </span>
                <ChevronDown className={cn("size-4 text-fg-secondary transition-transform", olderOpen && "rotate-180")} aria-hidden />
              </button>
              {olderOpen ? (
                <ul className="divide-y divide-border border-t border-border">
                  {project.analyses.slice(1).map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-small">
                      <span className="text-fg">
                        {t("analysis.basedOn", { version: a.basedOnVersion })} · <RelativeTime date={a.createdAt} />
                      </span>
                      <span className="text-caption text-fg-secondary">
                        {t("analysis.insightsLine", { insights: a.insights.length, accepted: a.insights.filter((i) => i.review.status === "accepted").length })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <p className="text-caption text-fg-secondary">{t("provider.note")}</p>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Idea form                                                           */
/* ------------------------------------------------------------------ */

function IdeaEditor({ onApply }: { onApply: (i: IdeaInsight) => void }) {
  const t = useTranslations("App.Idea");
  const project = useWorkspaceProject();
  const router = useRouter();
  const canEdit = useCan(project.id, "edit-idea");
  const saveIdea = useAppStore((s) => s.saveIdea);
  const schema = useMemo(
    () =>
      makeIdeaSchema({
        rawIdea: t("validation.rawIdea"),
        problem: t("validation.problem"),
        targetUsers: t("validation.targetUsers"),
        expectedOutcome: t("validation.expectedOutcome"),
        limitations: t("validation.limitations"),
      }),
    [t],
  );
  const form = useForm<IdeaValues>({ resolver: zodResolver(schema), mode: "onTouched", values: toValues(project.idea) });
  const [saving, setSaving] = useState(false);
  const [restore, setRestore] = useState<{ version: number; fields: IdeaFields } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const dirty = form.formState.isDirty;
  const values = form.watch();

  const versionItems = useMemo(() => {
    const items = project.ideaVersions.map((v) => ({
      id: v.id,
      version: v.version,
      label: v.note ?? (v.version === 1 ? t("editor.initialIdea") : undefined),
      at: v.createdAt,
      byUserId: v.authorId,
      current: v.version === project.ideaVersions.at(-1)?.version,
    }));
    return items.sort((a, b) => b.version - a.version);
  }, [project.ideaVersions, t]);
  const viewed = viewing && viewing !== "current" ? project.ideaVersions.find((v) => v.id === viewing) : null;

  const onSave = form.handleSubmit((data) => {
    if (saving) return;
    const previous = project.ideaVersions.at(-1)?.version ?? 0;
    setSaving(true);
    void saveIdea(project.id, data)
      .then((v) => {
        const changed = v !== previous;
        toast.success(changed ? t("editor.savedAsIdea", { version: v }) : t("editor.noChanges"), {
          description: changed ? t("editor.savedDescription") : t("editor.noChangesDescription"),
        });
        form.reset(data);
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });

  return (
    <div className="space-y-6">
      <form onSubmit={onSave} noValidate className="space-y-5 rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-h4 text-fg">{t("editor.title")}</h3>
            <p className="text-small text-fg-secondary">
              {t("editor.version")} <span className="tabular font-semibold text-fg">v{project.ideaVersions.at(-1)?.version ?? 0}</span> · {t("editor.writtenByYou")}
            </p>
          </div>
          <ProvenanceBadge kind="human" />
        </div>

        {!canEdit ? (
          <Alert tone="info" title={t("editor.readOnlyTitle")}>
            {t("editor.readOnlyBody")}{" "}
            <button type="button" className="font-semibold text-brand underline" onClick={() => router.push(`/projects/${project.id}/team`)}>
              {t("editor.seeRoles")}
            </button>
          </Alert>
        ) : null}

        <fieldset disabled={!canEdit} className="space-y-5 disabled:opacity-80">
          {FIELDS.map((f, i) => (
            <Controller
              key={f.key}
              control={form.control}
              name={f.key}
              render={({ field, fieldState }) => (
                <Field
                  label={t(`fields.${f.key}.label`)}
                  required={f.key === "rawIdea"}
                  optional={f.key !== "rawIdea"}
                  description={t(`fields.${f.key}.description`)}
                  error={fieldState.error?.message}
                  counter={{ value: values[f.key]?.length ?? 0, max: f.max }}
                >
                  <Textarea
                    {...field}
                    autoResize={f.key !== "rawIdea"}
                    minRows={f.rows}
                    maxRows={f.key === "rawIdea" ? 12 : 8}
                    placeholder={t(`fields.${f.key}.placeholder`)}
                    autoFocus={i === 0 && !project.idea.rawIdea}
                  />
                </Field>
              )}
            />
          ))}
        </fieldset>

        {canEdit ? (
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" leadingIcon={Save} disabled={!dirty} loading={saving}>
                {t("editor.saveAsNewVersion")}
              </Button>
              {dirty ? (
                <Button variant="ghost" onClick={() => { form.reset(); }}>
                  {t("editor.discardChanges")}
                </Button>
              ) : (
                <span className="text-caption text-fg-secondary" aria-live="polite">
                  {project.ideaVersions.length ? t("editor.allChangesSaved") : t("editor.nothingSaved")}
                </span>
              )}
            </div>
          </div>
        ) : null}
      </form>

      <section aria-labelledby="idea-history" className="space-y-3">
        <div>
          <h3 id="idea-history" className="flex items-center gap-2 text-h4 text-fg">
            <History className="size-4 text-brand" aria-hidden />
            {t("history.title")}
          </h3>
          <p className="text-small text-fg-secondary">{t("history.description")}</p>
        </div>
        <VersionHistory
          items={versionItems}
          selectedId={viewing ?? "current"}
          onSelect={(item) => setViewing(item.current ? "current" : item.id)}
          onRestore={canEdit ? (item) => {
            const v = project.ideaVersions.find((x) => x.id === item.id);
            if (v) setRestore({ version: v.version, fields: { rawIdea: v.rawIdea, problem: v.problem, targetUsers: v.targetUsers, expectedOutcome: v.expectedOutcome, limitations: v.limitations } });
          } : undefined}
          readOnly={!canEdit}
          emptyTitle={t("history.emptyTitle")}
          emptyDescription={t("history.emptyDescription")}
        />
        {viewed ? (
          <div className="rounded-lg border border-border bg-sunken p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-small font-semibold text-fg">
                {t("history.reading", { version: viewed.version })} · <RelativeTime date={viewed.createdAt} />
              </p>
              <div className="flex items-center gap-2">
                <UserChip userId={viewed.authorId} size="xs" />
                <Button size="sm" variant="ghost" leadingIcon={X} onClick={() => setViewing("current")}>
                  {t("history.backToCurrent")}
                </Button>
              </div>
            </div>
            <dl className="space-y-3">
              {FIELDS.map((f) => (
                <div key={f.key}>
                  <dt className="text-caption font-semibold text-fg-secondary">{t(`fields.${f.key}.label`)}</dt>
                  <dd className="whitespace-pre-line text-small text-fg">{viewed[f.key] || <span className="text-fg-secondary">{t("history.empty")}</span>}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </section>

      <ConfirmDialog
        open={Boolean(restore)}
        onOpenChange={(open) => !open && setRestore(null)}
        title={t("history.restoreTitle", { version: restore?.version ?? "" })}
        description={t("history.restoreDescription")}
        confirmLabel={t("history.restoreConfirm")}
        onConfirm={() => {
          if (!restore) return;
          const target = restore;
          setRestore(null);
          void saveIdea(project.id, target.fields)
            .then((v) => {
              toast.success(t("history.restoredToast", { from: target.version, to: v }));
              setViewing("current");
            })
            .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
        }}
      />

      <div className="lg:hidden">
        <h3 className="mb-3 text-h4 text-fg">{t("tabs.analysis")}</h3>
        <AnalysisPanel onApply={onApply} />
      </div>
      <span className="sr-only" aria-live="polite">
        {dirty ? t("editor.unsaved") : ""}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page view                                                           */
/* ------------------------------------------------------------------ */

export function IdeaView() {
  const t = useTranslations("App.Idea");
  const project = useWorkspaceProject();
  const [applying, setApplying] = useState<IdeaInsight | null>(null);
  const pending = project.analyses[0]?.insights.filter((i) => i.review.status === "proposed").length ?? 0;

  return (
    <PageContainer>
      <PageHeader
        as="h2"
        title={t("page.title")}
        description={t("page.description")}
        meta={
          pending ? (
            <Badge tone="brand" icon={Sparkles} className="border border-dashed border-border-ai">
              {t("pendingCount", { count: pending })}
            </Badge>
          ) : undefined
        }
      />

      {/* Desktop: two columns */}
      <div className="hidden gap-8 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <IdeaEditor onApply={setApplying} />
        <div className="min-w-0">
          <AnalysisPanel onApply={setApplying} />
        </div>
      </div>

      {/* Mobile / tablet: tabs */}
      <div className="lg:hidden">
        <Tabs defaultValue="idea">
          <TabsList>
            <TabsTrigger value="idea" icon={Lightbulb}>
              {t("tabs.idea")}
            </TabsTrigger>
            <TabsTrigger value="analysis" icon={Sparkles} count={pending}>
              {t("tabs.analysis")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="idea" className="pt-5">
            <IdeaEditor onApply={setApplying} />
          </TabsContent>
          <TabsContent value="analysis" className="pt-5">
            <AnalysisPanel onApply={setApplying} />
          </TabsContent>
        </Tabs>
      </div>

      <ApplyDialog insight={applying} onClose={() => setApplying(null)} />
    </PageContainer>
  );
}
