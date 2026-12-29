"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { CircleHelp, GitMerge, Globe, Lock, Plus, Shuffle, Sparkles, X } from "lucide-react";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { TraceId } from "@/components/domain/trace-id";
import { AIMark } from "@/components/domain/user-chip";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/ui/error-state";
import { Field, Fieldset } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { SwitchField } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { ELEMENT_KIND, TRANSFORMATION_TYPE } from "@/lib/meta";
import { useCan, useProjectRole, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Concept, ExtractedElement, ID, TransformationType } from "@/lib/store/types";
import { cn, truncate } from "@/lib/utils";
import {
  attributeArrayError,
  MAX_CONCEPT_ATTRIBUTES,
  makeConceptAttributeSchema,
} from "./concept-form-fields";
import {
  acceptedElements,
  CROSS_INDUSTRY_OPTIONS,
  MANUAL_TRANSFORMATION_TYPES,
  PREVIEW_NOTE,
  REMIX_FOCUS_OPTIONS,
  WHAT_IF_EXAMPLES,
  type CrossIndustryValue,
  type RemixFocusValue,
} from "./studio-helpers";

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export type TransformTab = "remix" | "what-if" | "cross-industry" | "combine";

/** The transformation created by the latest AI run, kept so results survive tab switches and the mobile sheet. */
export interface RunResult {
  transformationId: ID;
  conceptIds: ID[];
}

export interface TransformPanelProps {
  projectId: ID;
  /** The concept the controls act on (the selected concept). */
  concept: Concept;
  tab: TransformTab;
  onTabChange: (tab: TransformTab) => void;
  runResult: RunResult | null;
  onRunResultChange: (result: RunResult | null) => void;
  /** Select a concept in the studio (used for "Open" on proposals and after creating one). */
  onSelectConcept: (id: ID) => void;
  /** Open the edit sheet for a proposed concept ("Edit first"). */
  onEditConcept: (id: ID) => void;
  /** "column" = card for the desktop right column; "sheet" = flush inside the mobile Transform sheet. */
  variant?: "column" | "sheet";
  className?: string;
}

type RunRequest =
  | { kind: "remix"; conceptId: ID; focus: RemixFocusValue; bold: boolean; elementIds: ID[] }
  | { kind: "what-if"; conceptId: ID; question: string }
  | { kind: "cross-industry"; conceptId: ID; industry: CrossIndustryValue };

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

function makeWhatIfSchema(messages: { short: string; long: string }) {
  return z.object({
    question: z.string().trim().min(10, messages.short).max(200, messages.long),
  });
}
type WhatIfValues = z.infer<ReturnType<typeof makeWhatIfSchema>>;

function makeCombineSchema(messages: {
  labelShort: string;
  labelLong: string;
  valueShort: string;
  valueLong: string;
  titleShort: string;
  titleLong: string;
  rationaleShort: string;
  rationaleLong: string;
  conceptTitleShort: string;
  conceptTitleLong: string;
  conceptSummaryShort: string;
  conceptSummaryLong: string;
  attributesMax: string;
}) {
  return z.object({
    type: z.enum(["combine", "adapt", "simplify", "invert", "scale"]),
    title: z.string().trim().min(3, messages.titleShort).max(100, messages.titleLong),
    rationale: z.string().trim().min(10, messages.rationaleShort).max(500, messages.rationaleLong),
    conceptTitle: z.string().trim().min(3, messages.conceptTitleShort).max(100, messages.conceptTitleLong),
    conceptSummary: z.string().trim().min(10, messages.conceptSummaryShort).max(500, messages.conceptSummaryLong),
    attributes: z.array(makeConceptAttributeSchema(messages)).max(4, messages.attributesMax),
  });
}
type CombineValues = z.infer<ReturnType<typeof makeCombineSchema>>;

const COMBINE_ATTRIBUTE_LIMIT = 4;

function emptyCombineValues(): CombineValues {
  return {
    type: "combine",
    title: "",
    rationale: "",
    conceptTitle: "",
    conceptSummary: "",
    attributes: [],
  };
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

/**
 * Transformation controls for the selected concept: Remix, What if, Cross-industry
 * (AI suggestions through the offline demo provider) and Combine (a manual, human
 * transformation). Every AI run is stored as ONE transformation whose proposals are
 * saved as concepts awaiting review — nothing is applied without a click.
 */
export function TransformPanel({
  projectId,
  concept,
  tab,
  onTabChange,
  runResult,
  onRunResultChange,
  onSelectConcept,
  onEditConcept,
  variant = "column",
  className,
}: TransformPanelProps) {
  const t = useTranslations("App.Studio.transform");
  const tRoot = useTranslations("App.Studio");
  const tRole = useTranslations("MetaLabels.role");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const users = useUsers();
  const session = useSession();
  const canCreate = useCan(projectId, "create-concepts");
  const { role } = useProjectRole(projectId);
  const roleLabel = role ? tRole(`${role}.label`) : tRole("viewer.label");

  const generateConcepts = useAppStore((s) => s.generateConcepts);
  const reviewConcept = useAppStore((s) => s.reviewConcept);

  const headingId = `${useId()}-transform-heading`;
  const [runningKind, setRunningKind] = useState<RunRequest["kind"] | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [lastRequest, setLastRequest] = useState<RunRequest | null>(null);

  const busy = runningKind !== null;
  const elements = acceptedElements(project);
  const resultConcepts = runResult
    ? runResult.conceptIds
        .map((id) => project.concepts.find((c) => c.id === id))
        .filter((c): c is Concept => Boolean(c))
    : [];
  const resultTransformation = runResult
    ? project.transformations.find((t) => t.id === runResult.transformationId)
    : undefined;
  const resultBase = resultTransformation?.inputConceptId
    ? project.concepts.find((c) => c.id === resultTransformation.inputConceptId)
    : undefined;

  const execute = async (request: RunRequest) => {
    if (busy) return;
    setRunningKind(request.kind);
    setRunError(null);
    setLastRequest(request);
    try {
      const current =
        useAppStore.getState().projects.find((p) => p.id === projectId) ?? getProjectSnapshot(projectId);
      const base = current?.concepts.find((c) => c.id === request.conceptId);
      if (!current || !base) throw new Error(t("errors.conceptMissing"));

      // The backend generates alternative concepts from the idea version with optional
      // user instructions and human-approved extracted elements. The instruction below
      // keeps the base concept and the chosen direction in the prompt context.
      let instructions: string;
      let elementIds: string[] = [];
      if (request.kind === "remix") {
        const selectedIds = request.elementIds.slice(0, request.bold ? 2 : 1);
        const used = selectedIds
          .map((id) => current.elements.find((e) => e.id === id))
          .filter((e): e is ExtractedElement => Boolean(e));
        elementIds = used.map((e) => e.id);
        const focus = tRoot(`remixFocus.${request.focus}.label`);
        instructions = `Remix the existing concept "${base.title}" (${base.summary}) with a focus on: ${focus}.${request.bold ? " Make bold changes." : ""}${used.length ? ` Use the extracted element(s): ${used.map((e) => `${e.name} — ${e.description}`).join("; ")}.` : ""} Propose distinct alternative concepts for human review.`;
      } else if (request.kind === "what-if") {
        instructions = `Explore this "what if" question about the existing concept "${base.title}" (${base.summary}): ${request.question.trim()} Propose alternative concepts that follow from it, for human review.`;
      } else {
        const industryLabel = CROSS_INDUSTRY_OPTIONS.some((o) => o.value === request.industry)
          ? t(`crossIndustry.${request.industry}.label`)
          : request.industry;
        instructions = `Use cross-industry inspiration from ${industryLabel} to rethink the existing concept "${base.title}" (${base.summary}). Propose alternative concepts for human review.`;
      }
      instructions = instructions.slice(0, 2000);

      const { runId, conceptIds } = await generateConcepts(projectId, {
        instructions,
        count: 3,
        ...(elementIds.length ? { elementIds } : {}),
      });

      onRunResultChange({ transformationId: runId, conceptIds });
      toast.success(
        conceptIds.length === 1
          ? t("toast.proposedOne", { traceId: base.traceId })
          : t("toast.proposedOther", { count: conceptIds.length, traceId: base.traceId }),
        {
          description: t("toast.proposedDesc", { traceId: runId }),
        },
      );
      // The base concept stays selected so the review list (with Accept / Edit / Dismiss) stays on
      // screen; the person opens a proposal when they want to work on it.
    } catch (error) {
      setRunError(error instanceof Error ? error.message : t("errors.unknown"));
    } finally {
      setRunningKind(null);
    }
  };

  const reviewerDisplay = (userId: ID | undefined) => {
    if (!userId) return undefined;
    if (userId === session?.userId) return tPeople("youLower");
    return users[userId]?.name ?? tRoot("common.aTeammate");
  };

  const retry = () => {
    if (lastRequest) void execute(lastRequest);
  };

  const acceptProposal = (target: Concept) => {
    void reviewConcept(projectId, target.id, "approved", "Accepted after review in the Studio.")
      .then(() => toast.success(t("toast.accepted", { traceId: target.traceId }), { description: t("toast.acceptedDesc", { title: target.title }) }))
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  };

  const dismissProposal = (target: Concept) => {
    void reviewConcept(projectId, target.id, "rejected", "Rejected after review in the Studio.")
      .then(() => toast.success(t("toast.dismissed", { traceId: target.traceId }), { description: t("toast.dismissedDesc") }))
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  };

  return (
    <section
      id={variant === "column" ? "studio-transform-panel" : undefined}
      aria-labelledby={headingId}
      className={cn(
        "scroll-mt-[84px]",
        variant === "column" && "rounded-lg border border-border bg-surface p-4 shadow-xs",
        className,
      )}
    >
      <div className="space-y-1">
        <h3 id={headingId} className="flex items-center gap-2 text-h4 text-fg">
          <Sparkles className="size-4 shrink-0 text-brand" aria-hidden />
          {t("heading")}
        </h3>
        <p className="text-small text-fg-secondary">
          {t("introBefore")} <span className="font-semibold text-fg">{concept.traceId}</span> {t("introAfter")}
        </p>
      </div>

      {!canCreate ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-md border border-border bg-sunken p-3 text-caption text-fg-secondary">
          <Lock className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{t("roleCannot", { role: roleLabel })}</span>
        </p>
      ) : null}

      <Tabs value={tab} onValueChange={(value) => onTabChange(value as TransformTab)} className="mt-4">
        <TabsList variant="pill" className="grid w-full grid-cols-2 gap-1 rounded-md p-1">
          <TabsTrigger value="remix" className="w-full">
            {t("tabs.remix")}
          </TabsTrigger>
          <TabsTrigger value="what-if" className="w-full">
            {t("tabs.whatIf")}
          </TabsTrigger>
          <TabsTrigger value="cross-industry" className="w-full">
            {t("tabs.crossIndustry")}
          </TabsTrigger>
          <TabsTrigger value="combine" className="w-full">
            {t("tabs.combine")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="remix" forceMount className="mt-4 data-[state=inactive]:hidden">
          <RemixTab
            projectId={projectId}
            concept={concept}
            elements={elements}
            canCreate={canCreate}
            busy={busy}
            loading={runningKind === "remix"}
            onRun={execute}
          />
        </TabsContent>

        <TabsContent value="what-if" forceMount className="mt-4 data-[state=inactive]:hidden">
          <WhatIfTab
            concept={concept}
            canCreate={canCreate}
            busy={busy}
            loading={runningKind === "what-if"}
            onRun={execute}
          />
        </TabsContent>

        <TabsContent value="cross-industry" forceMount className="mt-4 data-[state=inactive]:hidden">
          <CrossIndustryTab
            concept={concept}
            canCreate={canCreate}
            busy={busy}
            loading={runningKind === "cross-industry"}
            onRun={execute}
          />
        </TabsContent>

        <TabsContent value="combine" forceMount className="mt-4 data-[state=inactive]:hidden">
          <CombineTab
            projectId={projectId}
            concept={concept}
            elements={elements}
            canCreate={canCreate}
            onSelectConcept={onSelectConcept}
            onRunResultChange={onRunResultChange}
          />
        </TabsContent>
      </Tabs>

      <div aria-live="polite" aria-busy={busy} className="mt-5">
        {busy ? (
          <div className="space-y-3 border-t border-border pt-4">
            <p role="status" className="flex items-center gap-2 text-small font-medium text-fg">
              <AIMark size="sm" />
              <span>{t("drafting", { traceId: concept.traceId })}</span>
            </p>
            <ProposalSkeleton />
            <ProposalSkeleton />
            <p className="text-caption text-fg-secondary">
              {t("busyNote")}
            </p>
          </div>
        ) : runError ? (
          <div className="border-t border-border pt-2">
            <ErrorState
              title={t("errorTitle")}
              description={t("errorDesc")}
              details={runError}
              onRetry={lastRequest ? retry : undefined}
            />
          </div>
        ) : runResult && resultConcepts.length ? (
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <h4 className="text-h4 text-fg">
                  {resultConcepts.length === 1 ? t("reviewOne") : t("reviewOther", { count: resultConcepts.length })}
                </h4>
                {resultTransformation ? (
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-fg-secondary">
                    <span>{t("from")}</span>
                    <TraceId id={resultTransformation.traceId} projectId={projectId} />
                    <Badge
                      tone={TRANSFORMATION_TYPE[resultTransformation.type].tone}
                      size="sm"
                      icon={TRANSFORMATION_TYPE[resultTransformation.type].icon}
                    >
                      {mt.label("transformationType", resultTransformation.type, TRANSFORMATION_TYPE[resultTransformation.type].label)}
                    </Badge>
                    {resultBase ? (
                      <>
                        <span>{t("of")}</span>
                        <TraceId id={resultBase.traceId} projectId={projectId} />
                      </>
                    ) : null}
                  </p>
                ) : null}
                <p className="text-caption text-fg-secondary">
                  {t("reviewNote")}
                </p>
              </div>
              <IconButton
                label={t("clearResults")}
                icon={X}
                size="sm"
                tooltip={false}
                onClick={() => onRunResultChange(null)}
              />
            </div>

            {resultConcepts.map((target) => (
              <AIProposal
                key={target.id}
                status={target.review.status}
                reviewedBy={reviewerDisplay(target.review.reviewedBy)}
                basis={
                  resultTransformation
                    ? t("basisFrom", {
                        traceId: resultTransformation.traceId,
                        label: mt.label("transformationType", resultTransformation.type, TRANSFORMATION_TYPE[resultTransformation.type].label),
                      })
                    : undefined
                }
                headerExtra={
                  <>
                    <TraceId id={target.traceId} projectId={projectId} />
                    <Button size="sm" variant="ghost" onClick={() => onSelectConcept(target.id)}>
                      {tRoot("actions.open")}
                    </Button>
                  </>
                }
                onAccept={() => acceptProposal(target)}
                onDismiss={() => dismissProposal(target)}
                onEdit={() => onEditConcept(target.id)}
                readOnly={!canCreate}
                acceptLabel={tRoot("actions.accept")}
                dismissLabel={tRoot("actions.dismiss")}
                editLabel={tRoot("actions.editFirst")}
              >
                <p className="text-body font-semibold text-fg">{target.title}</p>
                <p className="mt-1 text-small text-fg-secondary">{target.summary}</p>
                {target.attributes.length ? (
                  <dl className="mt-3 space-y-1">
                    {target.attributes.slice(0, 3).map((attr, i) => (
                      <div key={`${attr.label}-${i}`} className="text-caption">
                        <dt className="inline font-semibold text-fg-secondary">{attr.label}: </dt>
                        <dd className="inline text-fg">{truncate(attr.value, 110)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </AIProposal>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function getProjectSnapshot(projectId: ID) {
  return useAppStore.getState().projects.find((p) => p.id === projectId);
}

function ProposalSkeleton() {
  return (
    <div aria-hidden="true" className="rounded-md border border-dashed border-border-ai bg-brand-subtle p-4">
      <div className="flex items-center gap-2">
        <Skeleton className="h-5 w-36 rounded-full" />
        <Skeleton className="ml-auto h-5 w-12" />
      </div>
      <Skeleton className="mt-3 h-4 w-3/4" />
      <SkeletonText lines={2} className="mt-2" />
      <div className="mt-3 flex gap-2">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-20" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Remix                                                               */
/* ------------------------------------------------------------------ */

function RemixTab({
  projectId,
  concept,
  elements,
  canCreate,
  busy,
  loading,
  onRun,
}: {
  projectId: ID;
  concept: Concept;
  elements: ExtractedElement[];
  canCreate: boolean;
  busy: boolean;
  loading: boolean;
  onRun: (request: RunRequest) => void;
}) {
  const t = useTranslations("App.Studio.transform.remix");
  const tRoot = useTranslations("App.Studio");
  const mt = useMetaText();
  const [focus, setFocus] = useState<RemixFocusValue>("cost");
  const [bold, setBold] = useState(false);
  const [elementIds, setElementIds] = useState<ID[]>(() => (elements[0] ? [elements[0].id] : []));

  const maxElements = bold ? 2 : 1;
  const usedIds = elementIds.filter((id) => elements.some((e) => e.id === id)).slice(0, maxElements);

  const run = () =>
    onRun({ kind: "remix", conceptId: concept.id, focus, bold, elementIds: usedIds });

  return (
    <div className="space-y-4">
      <p className="text-small text-fg-secondary">
        {t("intro", { traceId: concept.traceId })}
      </p>

      <Field label={t("focusLabel")} description={t("focusDesc")}>
        <SimpleSelect
          value={focus}
          onValueChange={(value) => setFocus(value as RemixFocusValue)}
          options={REMIX_FOCUS_OPTIONS.map((o) => ({
            value: o.value,
            label: tRoot(`remixFocus.${o.value}.label`),
            description: tRoot(`remixFocus.${o.value}.description`),
          }))}
          disabled={!canCreate || busy}
        />
      </Field>

      <SwitchField
        label={t("boldLabel")}
        description={t("boldDesc")}
        checked={bold}
        onCheckedChange={(checked) => {
          setBold(checked);
          if (!checked) setElementIds((prev) => prev.slice(0, 1));
        }}
        disabled={!canCreate || busy}
      />

      {elements.length ? (
        <Fieldset
          legend={t("elementsLegend")}
          optional
          description={bold ? t("elementsBoldDesc") : t("elementsDesc")}
        >
          <div className="mt-1 space-y-0.5">
            {elements.map((element) => {
              const checked = usedIds.includes(element.id);
              const atLimit = !checked && elementIds.length >= maxElements;
              return (
                <CheckboxField
                  key={element.id}
                  checked={checked}
                  disabled={!canCreate || busy || atLimit}
                  onCheckedChange={(next) => {
                    setElementIds((prev) => {
                      if (next) return prev.length >= maxElements ? prev : [...prev, element.id];
                      return prev.filter((id) => id !== element.id);
                    });
                  }}
                  label={
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <TraceId id={element.traceId} />
                      <span className="min-w-0 text-small font-medium text-fg">{element.name}</span>
                    </span>
                  }
                  description={`${mt.label("elementKind", element.kind, ELEMENT_KIND[element.kind].label)} — ${truncate(element.description, 72)}`}
                />
              );
            })}
          </div>
        </Fieldset>
      ) : (
        <p className="rounded-md border border-border bg-sunken p-3 text-small text-fg-secondary">
          {t("noElementsBefore")}{" "}
          <Link
            href={`/projects/${projectId}/references`}
            className="font-semibold text-brand underline-offset-4 hover:underline"
          >
            {t("noElementsLink")}
          </Link>{" "}
          {t("noElementsAfter")}
        </p>
      )}

      <div className="space-y-2">
        <Button
          variant="soft"
          leadingIcon={Sparkles}
          fullWidth
          loading={loading}
          disabled={!canCreate || busy}
          onClick={run}
        >
          {t("generate")}
        </Button>
        <DemoAINote />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* What if                                                             */
/* ------------------------------------------------------------------ */

function WhatIfTab({
  concept,
  canCreate,
  busy,
  loading,
  onRun,
}: {
  concept: Concept;
  canCreate: boolean;
  busy: boolean;
  loading: boolean;
  onRun: (request: RunRequest) => void;
}) {
  const t = useTranslations("App.Studio.transform.whatIf");
  const schema = useMemo(
    () => makeWhatIfSchema({ short: t("errors.short"), long: t("errors.long") }),
    [t],
  );
  const examples = WHAT_IF_EXAMPLES.map((_, i) => t(`examples.example${i + 1}`));
  const form = useForm<WhatIfValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { question: "" },
  });
  const question = form.watch("question") ?? "";

  const onSubmit = form.handleSubmit((values) => {
    onRun({ kind: "what-if", conceptId: concept.id, question: values.question.trim() });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <p className="text-small text-fg-secondary">
        {t("intro", { traceId: concept.traceId })}
      </p>

      <Field
        label={t("label")}
        required
        error={form.formState.errors.question?.message}
        counter={{ value: question.length, max: 200 }}
        description={t("description")}
      >
        <Textarea
          {...form.register("question")}
          autoResize
          minRows={3}
          placeholder={t("placeholder")}
          disabled={!canCreate || busy}
        />
      </Field>

      <div className="space-y-1.5">
        <p className="text-caption font-medium text-fg-secondary">{t("examplesHeading")}</p>
        <div className="flex flex-col items-start gap-1.5">
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              disabled={!canCreate || busy}
              onClick={() => {
                form.setValue("question", example, { shouldValidate: true, shouldDirty: true, shouldTouch: true });
                form.setFocus("question");
              }}
              className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-left text-small text-fg transition-colors duration-150 ease-out hover:border-border-control hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:border-border disabled:bg-sunken disabled:text-fg-muted pointer-coarse:min-h-11"
            >
              {example}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Button
          type="submit"
          variant="soft"
          leadingIcon={Sparkles}
          fullWidth
          loading={loading}
          disabled={!canCreate || busy}
        >
          {t("submit")}
        </Button>
        <DemoAINote />
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Cross-industry                                                      */
/* ------------------------------------------------------------------ */

function CrossIndustryTab({
  concept,
  canCreate,
  busy,
  loading,
  onRun,
}: {
  concept: Concept;
  canCreate: boolean;
  busy: boolean;
  loading: boolean;
  onRun: (request: RunRequest) => void;
}) {
  const t = useTranslations("App.Studio.transform.crossIndustry");
  const tRoot = useTranslations("App.Studio");
  const [industry, setIndustry] = useState<CrossIndustryValue>("healthcare");
  const label = CROSS_INDUSTRY_OPTIONS.some((o) => o.value === industry)
    ? tRoot(`crossIndustry.${industry}.label`)
    : industry;

  return (
    <div className="space-y-4">
      <p className="text-small text-fg-secondary">
        {t("intro", { traceId: concept.traceId })}
      </p>

      <Field label={t("label")} description={t("description")}>
        <SimpleSelect
          value={industry}
          onValueChange={(value) => setIndustry(value as CrossIndustryValue)}
          options={CROSS_INDUSTRY_OPTIONS.map((o) => ({ value: o.value, label: tRoot(`crossIndustry.${o.value}.label`) }))}
          disabled={!canCreate || busy}
        />
      </Field>

      <div className="space-y-2">
        <Button
          variant="soft"
          leadingIcon={Globe}
          fullWidth
          loading={loading}
          disabled={!canCreate || busy}
          onClick={() => onRun({ kind: "cross-industry", conceptId: concept.id, industry })}
        >
          {t("submit", { label })}
        </Button>
        <DemoAINote />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Combine (manual, human)                                             */
/* ------------------------------------------------------------------ */

function CombineTab({
  projectId,
  concept,
  elements,
  canCreate,
  onSelectConcept,
  onRunResultChange,
}: {
  projectId: ID;
  concept: Concept;
  elements: ExtractedElement[];
  canCreate: boolean;
  onSelectConcept: (id: ID) => void;
  onRunResultChange: (result: RunResult | null) => void;
}) {
  const t = useTranslations("App.Studio.transform.combine");
  const tForm = useTranslations("App.Studio.form");
  const mt = useMetaText();
  const addConcept = useAppStore((s) => s.addConcept);
  const [elementIds, setElementIds] = useState<ID[]>([]);
  const schema = useMemo(
    () =>
      makeCombineSchema({
        labelShort: tForm("errors.labelShort"),
        labelLong: tForm("errors.labelLong"),
        valueShort: tForm("errors.valueShort"),
        valueLong: tForm("errors.valueLong"),
        titleShort: t("errors.titleShort"),
        titleLong: t("errors.titleLong"),
        rationaleShort: t("errors.rationaleShort"),
        rationaleLong: t("errors.rationaleLong"),
        conceptTitleShort: t("errors.conceptTitleShort"),
        conceptTitleLong: t("errors.conceptTitleLong"),
        conceptSummaryShort: t("errors.conceptSummaryShort"),
        conceptSummaryLong: t("errors.conceptSummaryLong"),
        attributesMax: t("errors.attributesMax"),
      }),
    [t, tForm],
  );
  const form = useForm<CombineValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: emptyCombineValues(),
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "attributes" });
  const arrayError = attributeArrayError(form.formState.errors.attributes);

  const onSubmit = form.handleSubmit((values) => {
    const attributes = values.attributes
      .map((a) => ({ label: a.label.trim(), value: a.value.trim() }))
      .filter((a) => a.label && a.value);
    const used = elements.filter((e) => elementIds.includes(e.id));
    // The backend concept record has differences / benefits / limitations / nextSteps columns.
    // Human-created concept attributes plus the transformation note are recorded in those fields.
    const noteParts = [
      `Transformation: ${values.type}`,
      `Rationale: ${values.rationale.trim()}`,
      ...(used.length ? [`Input elements: ${used.map((e) => e.name).join(", ")}`] : []),
      ...(attributes.length ? [attributes.map((a) => `${a.label}: ${a.value}`).join("; ")] : []),
    ];
    void addConcept(projectId, {
      title: values.conceptTitle.trim(),
      summary: values.conceptSummary.trim(),
      differences: noteParts.join("\n"),
      parentConceptId: concept.id,
    })
      .then((newId) => {
        const traceId = useAppStore
          .getState()
          .projects.find((p) => p.id === projectId)
          ?.concepts.find((c) => c.id === newId)?.traceId;
        const typeLabel = mt.label("transformationType", values.type, TRANSFORMATION_TYPE[values.type].label);
        toast.success(t("toastCreated", { traceId: traceId ?? t("conceptFallback") }), {
          description: t("toastCreatedDesc", { type: typeLabel, traceId: concept.traceId }),
        });
        onRunResultChange(null);
        onSelectConcept(newId);
        form.reset(emptyCombineValues());
        setElementIds([]);
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <p className="text-small text-fg-secondary">
        {t("intro", { traceId: concept.traceId })}
      </p>

      <Field label={t("typeLabel")} required description={t("typeDesc")}>
        <SimpleSelect
          value={form.watch("type")}
          onValueChange={(value) =>
            form.setValue("type", value as TransformationType as CombineValues["type"], {
              shouldValidate: form.formState.isSubmitted,
            })
          }
          options={MANUAL_TRANSFORMATION_TYPES.map((type) => ({
            value: type,
            label: mt.label("transformationType", type, TRANSFORMATION_TYPE[type].label),
            description: mt.description("transformationType", type, TRANSFORMATION_TYPE[type].description),
            icon: TRANSFORMATION_TYPE[type].icon,
          }))}
          disabled={!canCreate}
        />
      </Field>

      <Field
        label={t("titleLabel")}
        required
        error={form.formState.errors.title?.message}
        counter={{ value: form.watch("title")?.length ?? 0, max: 100 }}
      >
        <Input
          {...form.register("title")}
          autoComplete="off"
          placeholder={t("titlePlaceholder")}
          disabled={!canCreate}
        />
      </Field>

      <Field
        label={t("rationaleLabel")}
        required
        description={t("rationaleDesc")}
        error={form.formState.errors.rationale?.message}
        counter={{ value: form.watch("rationale")?.length ?? 0, max: 500 }}
      >
        <Textarea {...form.register("rationale")} autoResize minRows={3} disabled={!canCreate} />
      </Field>

      {elements.length ? (
        <Fieldset legend={t("elementsLegend")} optional description={t("elementsDesc")}>
          <div className="mt-1 space-y-0.5">
            {elements.map((element) => (
              <CheckboxField
                key={element.id}
                checked={elementIds.includes(element.id)}
                disabled={!canCreate}
                onCheckedChange={(next) =>
                  setElementIds((prev) => (next ? [...prev, element.id] : prev.filter((id) => id !== element.id)))
                }
                label={
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <TraceId id={element.traceId} />
                    <span className="min-w-0 text-small font-medium text-fg">{element.name}</span>
                  </span>
                }
              />
            ))}
          </div>
        </Fieldset>
      ) : (
        <p className="rounded-md border border-border bg-sunken p-3 text-small text-fg-secondary">
          {t("noElementsBefore")}{" "}
          <Link
            href={`/projects/${projectId}/references`}
            className="font-semibold text-brand underline-offset-4 hover:underline"
          >
            {t("noElementsLink")}
          </Link>
          .
        </p>
      )}

      <div className="space-y-4 rounded-md border border-border bg-sunken p-3">
        <p className="text-small font-semibold text-fg">{t("newConcept")}</p>
        <Field label={t("conceptTitleLabel")} required error={form.formState.errors.conceptTitle?.message}>
          <Input
            {...form.register("conceptTitle")}
            autoComplete="off"
            placeholder={t("conceptTitlePlaceholder")}
            disabled={!canCreate}
          />
        </Field>
        <Field
          label={t("conceptSummaryLabel")}
          required
          error={form.formState.errors.conceptSummary?.message}
          counter={{ value: form.watch("conceptSummary")?.length ?? 0, max: 500 }}
        >
          <Textarea {...form.register("conceptSummary")} autoResize minRows={3} disabled={!canCreate} />
        </Field>

        <Fieldset legend={tForm("attributesLegend")} optional error={arrayError}>
          <div className="mt-1 space-y-3">
            {fields.map((field, index) => (
              <div key={field.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <div className="grid min-w-0 gap-2">
                  <Field
                    label={tForm("labelLabel")}
                    labelHidden={index > 0}
                    error={form.formState.errors.attributes?.[index]?.label?.message}
                  >
                    <Input
                      {...form.register(`attributes.${index}.label`)}
                      autoComplete="off"
                      placeholder={tForm("labelPlaceholder")}
                      disabled={!canCreate}
                    />
                  </Field>
                  <Field
                    label={tForm("valueLabel")}
                    labelHidden={index > 0}
                    error={form.formState.errors.attributes?.[index]?.value?.message}
                  >
                    <Input
                      {...form.register(`attributes.${index}.value`)}
                      autoComplete="off"
                      placeholder={tForm("valuePlaceholder")}
                      disabled={!canCreate}
                    />
                  </Field>
                </div>
                <IconButton
                  label={tForm("removeAttribute", { n: index + 1 })}
                  icon={X}
                  variant="ghost"
                  size="md"
                  tooltip={false}
                  disabled={!canCreate}
                  onClick={() => remove(index)}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leadingIcon={Plus}
              disabled={!canCreate || fields.length >= COMBINE_ATTRIBUTE_LIMIT}
              onClick={() => append({ label: "", value: "" })}
            >
              {tForm("addAttribute")}
            </Button>
            <span className="tabular text-caption text-fg-secondary">
              {fields.length} / {Math.min(COMBINE_ATTRIBUTE_LIMIT, MAX_CONCEPT_ATTRIBUTES)}
            </span>
          </div>
        </Fieldset>
      </div>

      <div className="space-y-2">
        <Button type="submit" leadingIcon={GitMerge} fullWidth loading={form.formState.isSubmitting} disabled={!canCreate}>
          {t("submit")}
        </Button>
        <p className="text-caption text-fg-secondary">
          {t("note", { traceId: concept.traceId })}
        </p>
      </div>
    </form>
  );
}

/** Tab metadata for callers that want to label the active tab. */
export const TRANSFORM_TABS: { value: TransformTab; label: string; icon: typeof Shuffle }[] = [
  { value: "remix", label: "Remix", icon: Shuffle },
  { value: "what-if", label: "What if", icon: CircleHelp },
  { value: "cross-industry", label: "Cross-industry", icon: Globe },
  { value: "combine", label: "Combine", icon: GitMerge },
];
