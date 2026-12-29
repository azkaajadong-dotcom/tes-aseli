"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  GitBranch,
  GitCompareArrows,
  History,
  ListTree,
  Pencil,
  Plus,
  Scale,
  Shuffle,
  Sparkles,
} from "lucide-react";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { ConceptCard } from "@/components/domain/concept-card";
import { ProvenanceBadge, provenanceOf } from "@/components/domain/provenance-badge";
import { RecordDecisionDialog } from "@/components/domain/record-decision-dialog";
import { TraceId } from "@/components/domain/trace-id";
import { RelativeTime } from "@/components/domain/relative-time";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { CONCEPT_STATUS, TRANSFORMATION_TYPE } from "@/lib/meta";
import { useCan, useProjectRole, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Concept, ID, UserProfile } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { BranchDialog } from "./branch-dialog";
import { ConceptComments } from "./concept-comments";
import { ConceptEditSheet } from "./concept-edit-sheet";
import { ConceptNavigator } from "./concept-navigator";
import { ConceptPreviewSection } from "./concept-preview";
import { FirstConceptDialog } from "./first-concept-dialog";
import {
  acceptedElements,
  branchNames,
  conceptLineage,
  conceptVersionItems,
  defaultConceptId,
  evidenceCountsByBasis,
  relatedConcepts,
  sortConceptsForPicker,
  studioRestrictions,
} from "./studio-helpers";
import { TransformPanel, type RunResult, type TransformTab } from "./transform-panel";

/* ------------------------------------------------------------------ */
/* Main concept panel                                                  */
/* ------------------------------------------------------------------ */

function LineageStrip({ project, concept }: { project: ReturnType<typeof useWorkspaceProject>; concept: Concept }) {
  const t = useTranslations("App.Studio.lineage");
  const mt = useMetaText();
  const { transformation, parent, elements } = conceptLineage(project, concept);
  if (!transformation && !parent) {
    return (
      <p className="text-small text-fg-secondary">
        {concept.origin === "ai" ? t("byAssistant") : t("byHand")}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-small text-fg-secondary">
      {transformation ? (
        <>
          <Shuffle className="size-3.5 shrink-0 text-fg-secondary" aria-hidden />
          <span>{t("from")}</span>
          <TraceId id={transformation.traceId} projectId={project.id} />
          <span>({mt.label("transformationType", transformation.type, TRANSFORMATION_TYPE[transformation.type].label)})</span>
        </>
      ) : null}
      {parent ? (
        <>
          <span aria-hidden>·</span>
          <span>{transformation ? t("of") : t("branchedFrom")}</span>
          <TraceId id={parent.traceId} projectId={project.id} />
          <span className="min-w-0 truncate">{parent.title}</span>
        </>
      ) : null}
      {elements.length ? (
        <>
          <span aria-hidden>·</span>
          <span>{t("inputs")}</span>
          {elements.map((e) => (
            <TraceId key={e.id} id={e.traceId} projectId={project.id} />
          ))}
        </>
      ) : null}
    </p>
  );
}

function VersionPanel({ concept }: { concept: Concept }) {
  const t = useTranslations("App.Studio.versions");
  return (
    <div className="space-y-2">
      <p className="text-small text-fg-secondary">{t("notStored")}</p>
      <ul className="divide-y divide-border rounded-md border border-border bg-surface text-small">
        <li className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="font-semibold text-fg">{t("currentVersion")}</span>
          <span className="text-caption text-fg-secondary">v{concept.version}</span>
          <RelativeTime date={concept.updatedAt} className="ml-auto text-caption text-fg-secondary" />
        </li>
      </ul>
    </div>
  );
}

function MainConceptPanel({
  projectId,
  concept,
  onEdit,
  onBranch,
  onDecide,
}: {
  projectId: ID;
  concept: Concept;
  onEdit: () => void;
  onBranch: () => void;
  onDecide: () => void;
}) {
  const t = useTranslations("App.Studio");
  const tRole = useTranslations("MetaLabels.role");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const session = useSession();
  const users = useUsers();
  const { role, previewing } = useProjectRole(projectId);
  const canCreate = useCan(projectId, "create-concepts");
  const canDecide = useCan(projectId, "record-decisions");
  const me = session?.userId ?? "";
  const status = CONCEPT_STATUS[concept.status];
  const reviewer = concept.review.reviewedBy ? users[concept.review.reviewedBy] : undefined;
  const comments = project.comments.filter((c) => c.entity.type === "concept" && c.entity.id === concept.id);
  const [historyOpen, setHistoryOpen] = useState(false);
  const restrictions = studioRestrictions({ canCreate, canVote: true, canDecide });
  const restrictionLabel = (r: string) =>
    r === "record decisions" ? t("view.restrictionDecide") : t("view.restrictionEdit");
  const previewingNotice =
    previewing && role
      ? t("view.previewingAs", {
          role: tRole(`${role}.label`),
          restrictions: restrictions.length ? ` — ${restrictions.map(restrictionLabel).join(", ")}` : "",
        })
      : null;

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <TraceId id={concept.traceId} projectId={projectId} />
          <Badge tone={status.tone} icon={status.icon}>
            {mt.label("conceptStatus", concept.status, status.label)}
          </Badge>
          <ProvenanceBadge kind={provenanceOf(concept.origin, concept.review)} by={reviewer?.id === me ? tPeople("youLower") : reviewer?.name} />
          <span className="inline-flex items-center gap-1 text-caption text-fg-secondary">
            <GitBranch className="size-3.5" aria-hidden />
            {concept.branch} · <span className="tabular">v{concept.version}</span>
          </span>
        </div>

        <div>
          <h3 className="text-h3 text-fg md:text-h2">{concept.title}</h3>
          <p className="mt-2 max-w-[68ch] text-body text-fg">{concept.summary}</p>
        </div>

        <LineageStrip project={project} concept={concept} />

        {concept.attributes.length ? (
          <DescriptionList layout="grid" items={concept.attributes.map((a) => ({ term: a.label, description: a.value }))} />
        ) : null}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Button variant="secondary" size="sm" leadingIcon={Pencil} disabled={!canCreate} onClick={onEdit}>
            {t("actions.edit")}
          </Button>
          <Button variant="secondary" size="sm" leadingIcon={GitBranch} disabled={!canCreate} onClick={onBranch}>
            {t("actions.branch")}
          </Button>
          <Button variant="primary" size="sm" leadingIcon={Scale} disabled={!canDecide} onClick={onDecide}>
            {t("actions.recordDecision")}
          </Button>
          <Button asChild variant="ghost" size="sm" className="ml-auto">
            <Link href={`/projects/${projectId}/studio/compare?ids=${concept.id}`}>
              <GitCompareArrows aria-hidden />
              {t("actions.compare")}
            </Link>
          </Button>
        </div>
        {previewingNotice ? <p className="text-caption text-fg-secondary">{previewingNotice}</p> : null}
      </div>

      <ConceptPreviewSection concept={concept} id={`preview-${concept.id}`} />

      <div className="border-t border-border p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setHistoryOpen((o) => !o)}
          aria-expanded={historyOpen}
          aria-controls={`versions-${concept.id}`}
          className="flex w-full items-center justify-between gap-2 rounded-sm text-left text-h4 text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span className="flex items-center gap-2">
            <History className="size-4 text-brand" aria-hidden />
            {t("versions.historyHeading")}
            <span className="text-caption font-normal text-fg-secondary tabular">
              {concept.history.length
                ? t("versions.countOther", { count: concept.history.length + 1 })
                : t("versions.countOne", { count: 1 })}
            </span>
          </span>
          <ChevronDown className={cn("size-4 text-fg-secondary transition-transform", historyOpen && "rotate-180")} aria-hidden />
        </button>
        {historyOpen ? (
          <div id={`versions-${concept.id}`} className="mt-3">
            <VersionPanel concept={concept} />
          </div>
        ) : null}
      </div>

      <div className="border-t border-border p-4 sm:p-5">
        <ConceptComments projectId={projectId} concept={concept} comments={comments} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Alternatives                                                        */
/* ------------------------------------------------------------------ */

function AlternativesSection({
  projectId,
  concept,
  onSelect,
}: {
  projectId: ID;
  concept: Concept;
  onSelect: (id: ID) => void;
}) {
  const t = useTranslations("App.Studio.related");
  const tPeople = useTranslations("App.Domain.people");
  const project = useWorkspaceProject();
  const session = useSession();
  const users = useUsers();
  const [showAlt, setShowAlt] = useState(true);
  const related = useMemo(() => relatedConcepts(project, concept.id), [project, concept.id]);
  const live = related.filter((c) => c.status !== "rejected" && c.review.status !== "dismissed" && c.status !== "parked");
  const alternatives = related.filter((c) => !live.includes(c));
  const reviewedBy = (c: Concept) => {
    const u = c.review.reviewedBy ? users[c.review.reviewedBy] : undefined;
    return u ? (u.id === session?.userId ? tPeople("youLower") : u.name) : undefined;
  };
  if (!related.length) return null;
  return (
    <div className="space-y-4">
      <Section
        title={t("title")}
        description={t("description")}
      >
        {live.length ? (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
            {live.map((c) => (
              <ConceptCard
                key={c.id}
                as="li"
                concept={c}
                projectId={projectId}
                titleAs="h4"
                href={`/projects/${projectId}/studio?concept=${c.id}`}
                evidence={evidenceCountsByBasis(project, c.id)}
                reviewedBy={reviewedBy(c)}
                footer={
                  <Button size="sm" variant="ghost" onClick={() => onSelect(c.id)}>
                    {t("openInStudio")}
                  </Button>
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-small text-fg-secondary">{t("empty")}</p>
        )}
      </Section>
      {alternatives.length ? (
        <div className="rounded-lg border border-border bg-sunken">
          <button
            type="button"
            onClick={() => setShowAlt((v) => !v)}
            aria-expanded={showAlt}
            className="flex w-full items-center justify-between gap-3 rounded-lg px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex items-center gap-2 text-h4 text-fg">
              <ListTree className="size-4 text-fg-secondary" aria-hidden />
              {t("altTitle")}
              <span className="text-caption font-normal text-fg-secondary tabular">({alternatives.length})</span>
            </span>
            <span className="text-caption text-fg-secondary">{t("altHint")}</span>
            <ChevronDown className={cn("size-4 shrink-0 text-fg-secondary transition-transform", showAlt && "rotate-180")} aria-hidden />
          </button>
          {showAlt ? (
            <ul className="grid gap-4 border-t border-border p-4 md:grid-cols-2 xl:grid-cols-1">
              {alternatives.map((c) => (
                <ConceptCard
                  key={c.id}
                  as="li"
                  concept={c}
                  projectId={projectId}
                  titleAs="h4"
                  href={`/projects/${projectId}/studio?concept=${c.id}`}
                  evidence={evidenceCountsByBasis(project, c.id)}
                  reviewedBy={reviewedBy(c)}
                />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Studio view                                                         */
/* ------------------------------------------------------------------ */

export function StudioView() {
  const t = useTranslations("App.Studio");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const users = useUsers();
  const canCreate = useCan(project.id, "create-concepts");
  const canDecide = useCan(project.id, "record-decisions");

  const requested = searchParams.get("concept");
  const conceptId = useMemo(() => {
    if (requested && project.concepts.some((c) => c.id === requested)) return requested;
    return defaultConceptId(project);
  }, [requested, project]);
  const concept = project.concepts.find((c) => c.id === conceptId) ?? null;

  const [tab, setTab] = useState<TransformTab>("remix");
  // The latest AI review run lives in the URL (?run=TR-05) so it survives navigation and can be shared.
  const runParam = searchParams.get("run");
  const runResult: RunResult | null = useMemo(() => {
    const t = runParam ? project.transformations.find((x) => x.id === runParam) : undefined;
    return t ? { transformationId: t.id, conceptIds: t.outputConceptIds } : null;
  }, [runParam, project.transformations]);
  // Synchronous mirror: an AI run updates run and selects a concept in the same tick, and both
  // router.replace calls must agree on the final URL.
  const runRef = useRef<string | null>(runParam);
  const setRunResult = (result: RunResult | null) => {
    // Read the live store: this runs right after generateConcepts, before React re-renders.
    const live = useAppStore.getState().projects.find((p) => p.id === project.id);
    const t = result ? live?.transformations.find((x) => x.id === result.transformationId) : undefined;
    runRef.current = t?.id ?? null;
    const params = new URLSearchParams(searchParams.toString());
    if (t) params.set("run", t.id);
    else params.delete("run");
    router.replace(`/projects/${project.id}/studio?${params.toString()}`, { scroll: false });
  };
  const [editId, setEditId] = useState<ID | null>(null);
  const [branchOpen, setBranchOpen] = useState(false);
  const [decisionOpen, setDecisionOpen] = useState(false);
  const [firstOpen, setFirstOpen] = useState(false);
  const [transformSheetOpen, setTransformSheetOpen] = useState(false);

  const select = (id: ID) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("concept", id);
    // Keep the review list while the person is still working through the AI run's proposals:
    // selecting one of the run's own concepts leaves ?run= in place; anything else closes it.
    const runTrace = runRef.current;
    const live = useAppStore.getState().projects.find((p) => p.id === project.id);
    const run = runTrace ? live?.transformations.find((t) => t.id === runTrace) : undefined;
    if (run && run.outputConceptIds.includes(id)) params.set("run", runTrace!);
    else {
      params.delete("run");
      runRef.current = null;
    }
    router.replace(`/projects/${project.id}/studio?${params.toString()}`, { scroll: false });
  };

  const editConcept = editId ? (project.concepts.find((c) => c.id === editId) ?? null) : null;
  const accepted = acceptedElements(project);
  const branches = branchNames(project.concepts);
  const liveCount = project.concepts.filter((c) => c.status !== "rejected" && c.review.status !== "dismissed").length;

  if (!concept) {
    return (
      <PageContainer>
        <PageHeader
          as="h2"
          title={t("view.title")}
          description={t("view.descriptionEmpty")}
        />
        <EmptyState
          size="lg"
          icon={Shuffle}
          title={t("view.emptyTitle")}
          description={accepted.length ? t("view.emptyDescriptionWithElements") : t("view.emptyDescription")}
          action={
            <Button leadingIcon={Plus} onClick={() => setFirstOpen(true)} disabled={!canCreate}>
              {t("view.createFirst")}
            </Button>
          }
          secondaryAction={
            accepted.length ? null : (
              <Button asChild variant="secondary">
                <Link href={`/projects/${project.id}/references`}>{t("view.extractElements")}</Link>
              </Button>
            )
          }
        />
        <FirstConceptDialog
          projectId={project.id}
          open={firstOpen}
          onOpenChange={setFirstOpen}
          onCreated={(id) => {
            select(id);
            toast.success(t("view.toastFirstCreated"), { description: t("view.toastFirstCreatedDesc") });
          }}
        />
      </PageContainer>
    );
  }

  const relatedForCompare = [concept.id, ...relatedConcepts(project, concept.id).map((c) => c.id)].slice(0, 4);

  return (
    <PageContainer width="full" className="space-y-6">
      <PageHeader
        as="h2"
        title={t("view.title")}
        description={t("view.description")}
        actions={
          <>
            <Button
              variant="soft"
              size="sm"
              leadingIcon={Sparkles}
              className="lg:hidden"
              onClick={() => setTransformSheetOpen(true)}
              disabled={!canCreate}
            >
              {t("view.transform")}
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href={`/projects/${project.id}/studio/compare?ids=${relatedForCompare.join(",")}`}>
                <GitCompareArrows aria-hidden />
                {t("actions.compareConcepts")}
              </Link>
            </Button>
            <Button variant="secondary" size="sm" leadingIcon={Plus} onClick={() => setFirstOpen(true)} disabled={!canCreate}>
              {t("view.newConcept")}
            </Button>
          </>
        }
      />

      {!canCreate ? (
        <Alert tone="info" title={t("view.readOnlyTitle")}>
          {t("view.readOnlyBody")}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[272px_minmax(0,1fr)] 2xl:grid-cols-[288px_minmax(0,1fr)_360px]">
        <aside className="hidden min-w-0 lg:block">
          <div className="sticky top-[84px]">
            <ConceptNavigator
              concepts={project.concepts}
              selectedId={concept.id}
              onSelect={select}
              variant="aside"
              compareHref={`/projects/${project.id}/studio/compare?ids=${relatedForCompare.join(",")}`}
            />
          </div>
        </aside>

        <div className="min-w-0 space-y-8">
          <div className="lg:hidden">
            <label htmlFor="studio-concept-picker" className="mb-1.5 block text-small font-semibold text-fg">
              {t("view.conceptLabel")}
            </label>
            <div className="flex items-center gap-2">
              <select
                id="studio-concept-picker"
                value={concept.id}
                onChange={(e) => select(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-sm border border-border-control bg-surface px-3 text-base text-fg focus-visible:outline-2 focus-visible:outline-fg md:text-body"
              >
                {sortConceptsForPicker(project.concepts).map((c) => (
                  <option key={c.id} value={c.id}>
                    {t("view.pickerOption", {
                      traceId: c.traceId,
                      title: c.title,
                      status: mt.label("conceptStatus", c.status, CONCEPT_STATUS[c.status].label),
                    })}
                  </option>
                ))}
              </select>
              <Button variant="secondary" size="md" onClick={() => setTransformSheetOpen(true)} disabled={!canCreate} leadingIcon={Shuffle}>
                {t("view.transform")}
              </Button>
            </div>
            <p className="mt-1.5 text-caption text-fg-secondary">
              {t(branches.length === 1 ? "view.mobileStatsOne" : "view.mobileStatsOther", {
                concepts: project.concepts.length,
                live: liveCount,
                branches: branches.length,
              })}
            </p>
          </div>

          <MainConceptPanel
            projectId={project.id}
            concept={concept}
            onEdit={() => setEditId(concept.id)}
            onBranch={() => setBranchOpen(true)}
            onDecide={() => setDecisionOpen(true)}
          />

          {canCreate ? (
            <div className="2xl:hidden">
              <Section title={t("view.sectionTransformTitle")} description={t("view.sectionTransformDesc")}>
                <TransformPanel
                  projectId={project.id}
                  concept={concept}
                  tab={tab}
                  onTabChange={setTab}
                  runResult={runResult}
                  onRunResultChange={setRunResult}
                  onSelectConcept={select}
                  onEditConcept={(id) => setEditId(id)}
                  variant="column"
                />
              </Section>
            </div>
          ) : null}

          <AlternativesSection projectId={project.id} concept={concept} onSelect={select} />
        </div>

        {canCreate ? (
          <aside className="hidden min-w-0 2xl:block" aria-label={t("view.sectionTransformTitle")}>
            <div className="sticky top-[84px] max-h-[calc(100dvh-104px)] overflow-y-auto rounded-lg">
              <h3 className="mb-2 flex items-center gap-2 text-h4 text-fg">
                <Shuffle className="size-4 text-brand" aria-hidden />
                {t("view.transformConcept", { traceId: concept.traceId })}
              </h3>
              <TransformPanel
                projectId={project.id}
                concept={concept}
                tab={tab}
                onTabChange={setTab}
                runResult={runResult}
                onRunResultChange={setRunResult}
                onSelectConcept={select}
                onEditConcept={(id) => setEditId(id)}
                variant="column"
              />
            </div>
          </aside>
        ) : null}
      </div>

      {/* Mobile: transformation controls in a sheet */}
      <Sheet open={transformSheetOpen} onOpenChange={setTransformSheetOpen}>
        <SheetContent side="right" size="lg" className="p-0">
          <SheetHeader>
            <SheetTitle>{t("view.transformConcept", { traceId: concept.traceId })}</SheetTitle>
            <SheetDescription>{t("view.sheetDesc")}</SheetDescription>
          </SheetHeader>
          <SheetBody className="p-0">
            <TransformPanel
              projectId={project.id}
              concept={concept}
              tab={tab}
              onTabChange={setTab}
              runResult={runResult}
              onRunResultChange={setRunResult}
              onSelectConcept={(id) => {
                select(id);
                setTransformSheetOpen(false);
              }}
              onEditConcept={(id) => {
                setTransformSheetOpen(false);
                setEditId(id);
              }}
              variant="sheet"
            />
          </SheetBody>
        </SheetContent>
      </Sheet>

      <ConceptEditSheet
        projectId={project.id}
        concept={editConcept}
        open={Boolean(editId)}
        onOpenChange={(open) => !open && setEditId(null)}
      />
      <BranchDialog
        projectId={project.id}
        concept={concept}
        open={branchOpen}
        onOpenChange={setBranchOpen}
        onCreated={(id) => select(id)}
      />
      <RecordDecisionDialog
        projectId={project.id}
        subject={{ type: "concept", id: concept.id, label: concept.title, traceId: concept.traceId }}
        open={decisionOpen}
        onOpenChange={setDecisionOpen}
        defaultOutcome={concept.status === "selected" ? "selected" : "approved"}
      />
      <FirstConceptDialog
        projectId={project.id}
        open={firstOpen}
        onOpenChange={setFirstOpen}
        onCreated={(id) => select(id)}
      />
      <span className="sr-only" aria-live="polite">
        {runResult ? t("view.srTransformation", { count: runResult.conceptIds.length }) : ""}
      </span>
    </PageContainer>
  );
}
