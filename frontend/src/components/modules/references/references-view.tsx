"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  FlaskConical,
  LayoutGrid,
  Library,
  List,
  Plus,
  Sparkles,
  Telescope,
  X,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { ReferenceCard } from "@/components/domain/reference-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChip } from "@/components/ui/filter-chip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SimpleSelect } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import type { ReferenceSuggestionDto as ReferenceSuggestion } from "@/lib/api/types";
import { PERMISSION_STATUS, REFERENCE_CATEGORY } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { useIsWide } from "@/lib/hooks/use-client-values";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { earlierRunCount } from "@/lib/references/discovery-state";
import type { Reference, ReferenceCategory, ReferenceLicense, ReferenceSource } from "@/lib/store/types";
import { cn } from "@/lib/utils";

import { ReferenceFormSheet } from "./reference-form-sheet";
import { ReferencePreview } from "./reference-preview";

type ViewMode = "grid" | "list";
type OriginFilter = "all" | "human" | "ai";
type ReuseFilter = "any" | "unknown" | "allowed" | "conditional" | "not-allowed";

const CROSS_INDUSTRY_HINTS: { key: "nature" | "craft" | "industry" | "architecture"; query: string }[] = [
  { key: "nature", query: "nature biomimicry how does nature" },
  { key: "craft", query: "traditional craft local practice" },
  { key: "industry", query: "logistics modular containers delivery" },
  { key: "architecture", query: "passive cooling shade airflow architecture" },
];

const EMPTY_SOURCE: ReferenceSource = {};
const UNKNOWN_LICENSE: ReferenceLicense = { viewing: "unknown", reuse: "unknown" };

/** Display a backend research lead (never a real reference — no invented source identities). */
function DiscoverPanel({ projectId, onKept }: { projectId: string; onKept: (id: string) => void }) {
  const t = useTranslations("App.References.discover");
  const tKeep = useTranslations("App.References");
  const tUi = useTranslations("Ui");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const canManage = useCan(projectId, "manage-references");
  const discoverReferences = useAppStore((s) => s.discoverReferences);
  const details = useAppStore((s) => s.details[projectId]);
  const loadProject = useAppStore((s) => s.loadProject);
  const discoveryRuns = details?.discoveryRuns ?? [];
  // Only the leads of ONE discovery run are rendered (the latest run, or the
  // run just requested). Historical suggestions stay stored on the server but
  // are never mixed into this list.
  const view = useAppStore((s) => s.discoveryViews[projectId] ?? null);
  const [queryDraft, setQueryDraft] = useState<{
    projectId: string;
    runId: string | null;
    value: string;
  } | null>(null);

  const currentRunId = view?.runId ?? null;
  const query =
    queryDraft?.projectId === projectId && queryDraft.runId === currentRunId
      ? queryDraft.value
      : view?.query ?? "";
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  const leads = view?.suggestions ?? [];
  const headingQuery = view?.query || t("fallbackQuery");
  const olderRuns = earlierRunCount(discoveryRuns, view?.runId ?? null);

  const run = async (q: string) => {
    if (busy || !canManage) return;
    setBusy(true);
    setFailed(false);
    setFailedMessage(null);
    try {
      const keywords = q.trim().split(/[,]+/).map((k) => k.trim()).filter(Boolean).slice(0, 10);
      await discoverReferences(projectId, {
        ...(keywords.length ? { searchKeywords: keywords.map((k) => k.slice(0, 100)) } : {}),
        instructions: q.trim() ? `Search direction: ${q.trim()}`.slice(0, 2000) : undefined,
        count: 5,
      });
    } catch (error) {
      setFailedMessage(error instanceof Error ? error.message : null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const addAsReference = (s: ReferenceSuggestion) => {
    // A lead is not a reference: open the reference form so the person records the real source.
    onKept(s.id);
  };

  return (
    <section aria-labelledby="discover-title" className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="discover-title" className="flex items-center gap-2 text-h4 text-fg">
            <Telescope className="size-4 text-brand" aria-hidden />
            {t("title")}
          </h3>
          <p className="mt-0.5 max-w-[68ch] text-small text-fg-secondary">
            {t("description")}
          </p>
        </div>
      </div>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(query.trim());
        }}
      >
        <label htmlFor="discover-query" className="sr-only">
          {t("label")}
        </label>
        <input
          id="discover-query"
          value={query}
          onChange={(e) => setQueryDraft({ projectId, runId: currentRunId, value: e.target.value })}
          placeholder={t("placeholder")}
          className="h-10 min-w-0 flex-1 rounded-sm border border-border-control bg-surface px-3 text-base text-fg placeholder:text-fg-secondary focus-visible:outline-2 focus-visible:outline-ring md:text-body"
        />
        <Button type="submit" leadingIcon={Sparkles} loading={busy} loadingLabel={t("finding")} disabled={!canManage}>
          {t("find")}
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-caption text-fg-secondary">{t("crossIndustry")}</span>
        {CROSS_INDUSTRY_HINTS.map((h) => (
          <button
            key={h.key}
            type="button"
            disabled={!canManage || busy}
            onClick={() => {
              setQueryDraft({ projectId, runId: currentRunId, value: h.query });
              void run(h.query);
            }}
            className="rounded-full border border-border-strong bg-surface px-2.5 py-1 text-caption font-medium text-fg-secondary hover:border-border-control hover:text-fg disabled:opacity-50 pointer-coarse:min-h-11 pointer-coarse:px-3"
          >
            {t(`hints.${h.key}`)}
          </button>
        ))}
      </div>
      <DemoAINote className="mt-2" />

      {failed ? (
        <Alert className="mt-3" tone="danger" title={t("failedTitle")} action={<Button size="sm" variant="secondary" onClick={() => run(query.trim())}>{tUi("tryAgain")}</Button>}>
          {t("failedBody")}
          {failedMessage ? <span className="mt-1 block text-caption">{failedMessage}</span> : null}
        </Alert>
      ) : null}

      {busy ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2" role="status" aria-live="polite">
          <p className="sr-only">{t("findingSr")}</p>
          <Skeleton className="h-28 rounded-md" />
          <Skeleton className="h-28 rounded-md" />
        </div>
      ) : null}

      {!busy && leads.length ? (
        <div className="mt-4 space-y-3">
          <p className="text-small font-semibold text-fg">
            {t("resultsHeading", { count: leads.length, query: headingQuery })}
          </p>
          {olderRuns > 0 ? (
            <p className="text-caption text-fg-secondary">{t("historyNote", { count: olderRuns })}</p>
          ) : null}
          <ul className="grid gap-3 md:grid-cols-2">
            {leads.map((s) => (
              <li key={s.id}>
                <AIProposal
                  status="proposed"
                  basis={s.relevanceExplanation}
                  readOnly={!canManage}
                  acceptLabel={tKeep("keep")}
                  onAccept={() => addAsReference(s)}
                >
                  <p className="text-small font-semibold text-fg">{s.title}</p>
                  <p className="mt-1 text-small text-fg-secondary">{s.whatToLookFor}</p>
                  {s.searchKeywords.length ? (
                    <p className="mt-2 flex flex-wrap items-center gap-1.5">
                      {s.searchKeywords.slice(0, 6).map((k) => (
                        <Badge key={k} tone="outline" size="sm">{k}</Badge>
                      ))}
                    </p>
                  ) : null}
                  <p className="mt-2 text-caption text-fg-secondary">{t("noSourceNote")}</p>
                </AIProposal>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" onClick={() => void loadProject(projectId)}>
            {tUi("refresh") ?? "Refresh"}
          </Button>
        </div>
      ) : null}
      {!busy && !failed && view && !leads.length ? (
        <p className="mt-3 text-small text-fg-secondary" role="status">{t("emptyRun")}</p>
      ) : null}
      {!busy && !failed && !view ? (
        <p className="mt-3 text-small text-fg-secondary">{t("description")}</p>
      ) : null}
    </section>
  );
}

function WaitingForReview({ projectId, onOpen }: { projectId: string; onOpen: (id: string) => void }) {
  const t = useTranslations("App.References.waiting");
  const tRoot = useTranslations("App.References");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const users = useUsers();
  const session = useSession();
  const canManage = useCan(projectId, "manage-references");
  const decideReference = useAppStore((s) => s.decideReference);
  const [editId, setEditId] = useState<string | null>(null);
  const pending = project.references.filter((r) => r.review.status === "proposed");
  if (!pending.length) return null;
  return (
    <section aria-labelledby="waiting-title" className="space-y-3">
      <div>
        <h3 id="waiting-title" className="flex items-center gap-2 text-h4 text-fg">
          <Sparkles className="size-4 text-brand" aria-hidden />
          {t("title", { count: pending.length })}
        </h3>
        <p className="text-small text-fg-secondary">{t("description")}</p>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {pending.map((r) => {
          const cat = REFERENCE_CATEGORY[r.category];
          return (
            <li key={r.id}>
              <AIProposal
                readOnly={!canManage}
                basis={t("basis")}
                acceptLabel={tRoot("keep")}
                editLabel={t("addSourceFirst")}
                onAccept={() => { void decideReference(projectId, r.id, "approve").then(() => toast.success(tRoot("toasts.kept", { traceId: r.traceId }), { description: tRoot("toasts.keptDesc") })).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}
                onEdit={() => setEditId(r.id)}
                onDismiss={() => { void decideReference(projectId, r.id, "reject").then(() => toast.success(tRoot("toasts.dismissed", { traceId: r.traceId }))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}
              >
                <p className="flex flex-wrap items-center gap-1.5 text-small">
                  <span className="font-mono text-caption text-fg-secondary">{r.traceId}</span>
                  <Badge tone={cat.tone} size="sm" icon={cat.icon}>{mt.label("referenceCategory", r.category, cat.label)}</Badge>
                  <span className="font-semibold text-fg">{r.title}</span>
                </p>
                <p className="mt-1 text-small text-fg-secondary">{r.description}</p>
              </AIProposal>
            </li>
          );
        })}
      </ul>
      <ReferenceFormSheet
        projectId={projectId}
        open={Boolean(editId)}
        onOpenChange={(open) => !open && setEditId(null)}
        reference={project.references.find((r) => r.id === editId) ?? null}
        onSaved={(id) => {
          void decideReference(projectId, id, "approve").then(() => onOpen(id)).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
        }}
      />
      <span className="sr-only">{users[session?.userId ?? ""]?.name}</span>
    </section>
  );
}

export function ReferencesView() {
  const t = useTranslations("App.References.view");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const users = useUsers();
  const session = useSession();
  const canManage = useCan(project.id, "manage-references");
  const projectDetails = useAppStore((s) => s.details[project.id]);
  const isXl = useIsWide();

  const [search, setSearch] = useState("");
  const [categories, setCategories] = useState<ReferenceCategory[]>([]);
  const [origin, setOrigin] = useState<OriginFilter>("all");
  const [reuse, setReuse] = useState<ReuseFilter>("any");
  const [view, setView] = useState<ViewMode>("grid");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preset, setPreset] = useState<React.ComponentProps<typeof ReferenceFormSheet>["preset"]>(undefined);

  const refParam = searchParams.get("ref");
  const openId = refParam && project.references.some((r) => r.id === refParam) ? refParam : null;
  const openRef = openId ? project.references.find((r) => r.id === openId) ?? null : null;

  const setOpen = (id: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("ref", id);
    else params.delete("ref");
    const qs = params.toString();
    router.replace(`/projects/${project.id}/references${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  const kept = useMemo(() => project.references.filter((r) => r.review.status === "accepted"), [project.references]);

  const counts = useMemo(() => {
    const m = new Map<ReferenceCategory, number>();
    for (const r of kept) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return m;
  }, [kept]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kept.filter((r) => {
      if (categories.length && !categories.includes(r.category)) return false;
      if (origin !== "all" && r.origin !== origin) return false;
      if (reuse !== "any" && r.license.reuse !== reuse) return false;
      if (q) {
        const hay = `${r.title} ${r.description} ${r.domain} ${r.tags.join(" ")} ${r.traceId} ${r.source.name ?? ""} ${r.source.author ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [kept, search, categories, origin, reuse]);

  const hasFilters = Boolean(search.trim() || categories.length || origin !== "all" || reuse !== "any");
  const clearFilters = () => { setSearch(""); setCategories([]); setOrigin("all"); setReuse("any"); };
  const elementCount = (id: string) => project.elements.filter((e) => e.referenceId === id && e.review.status !== "dismissed").length;
  const reviewerName = (r: Reference) => {
    const u = r.review.reviewedBy ? users[r.review.reviewedBy] : undefined;
    return u ? (u.id === session?.userId ? tPeople("youLower") : u.name) : undefined;
  };

  const openAdd = () => { setEditingId(null); setPreset(undefined); setFormOpen(true); };
  const openEdit = (r: Reference) => { setEditingId(r.id); setPreset(undefined); setFormOpen(true); };

  return (
    <div className="flex">
      <div className="min-w-0 flex-1">
        <PageContainer className={cn(openRef && "xl:pr-6")}>
          <PageHeader
            as="h2"
            title={t("title")}
            description={t("description")}
            actions={
              <>
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/projects/${project.id}/references/board`}>
                    <LayoutGrid aria-hidden />
                    {t("openBoard")}
                  </Link>
                </Button>
                <Button size="sm" leadingIcon={Plus} onClick={openAdd} disabled={!canManage}>
                  {t("addReference")}
                </Button>
              </>
            }
          />

          {!canManage ? (
            <Alert className="mb-6" tone="info" title={t("readOnlyTitle")}>
              {t("readOnlyBody")}
            </Alert>
          ) : null}

          <div className="space-y-8">
            {canManage ? (
              <DiscoverPanel
                projectId={project.id}
                onKept={(leadId) => {
                  const lead = projectDetails?.referenceSuggestions.find((x) => x.id === leadId);
                  if (lead) {
                    setEditingId(null);
                    setPreset({ title: lead.title, description: lead.whatToLookFor, origin: "ai", sourceSuggestionId: lead.id });
                    setFormOpen(true);
                  }
                }}
              />
            ) : null}
            <WaitingForReview projectId={project.id} onOpen={(id) => setOpen(id)} />

            <section aria-labelledby="library-title" className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 id="library-title" className="text-h3 text-fg">{t("libraryTitle")}</h3>
                  <p className="text-small text-fg-secondary tabular">
                    {t("keptCount", { count: kept.length })}{project.references.length > kept.length ? t("awaitingSuffix", { count: project.references.length - kept.length }) : ""}
                  </p>
                </div>
                <SegmentedControl
                  aria-label={t("layoutAria")}
                  value={view}
                  onValueChange={(v) => setView(v as ViewMode)}
                  options={[
                    { value: "grid", label: t("grid"), icon: LayoutGrid, hideLabel: true },
                    { value: "list", label: t("list"), icon: List, hideLabel: true },
                  ]}
                />
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="ref-search" className="sr-only">{t("searchLabel")}</label>
                <div className="relative flex-1">
                  <input
                    id="ref-search"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t("searchPlaceholder")}
                    className="h-10 w-full rounded-sm border border-border-control bg-surface px-3 text-base text-fg placeholder:text-fg-secondary focus-visible:outline-2 focus-visible:outline-ring md:text-body"
                  />
                </div>
                <SimpleSelect
                  aria-label={t("originAria")}
                  value={origin}
                  onValueChange={(v) => setOrigin(v as OriginFilter)}
                  options={[
                    { value: "all", label: t("originAny") },
                    { value: "human", label: t("originHuman") },
                    { value: "ai", label: t("originAi") },
                  ]}
                  className="w-44"
                />
                <SimpleSelect
                  aria-label={t("reuseAria")}
                  value={reuse}
                  onValueChange={(v) => setReuse(v as ReuseFilter)}
                  options={[
                    { value: "any", label: t("reuseAny") },
                    { value: "unknown", label: t("reuseOption", { value: mt.label("permissionStatus", "unknown", PERMISSION_STATUS.unknown.label) }) },
                    { value: "allowed", label: t("reuseOption", { value: mt.label("permissionStatus", "allowed", PERMISSION_STATUS.allowed.label) }) },
                    { value: "conditional", label: t("reuseOption", { value: mt.label("permissionStatus", "conditional", PERMISSION_STATUS.conditional.label) }) },
                    { value: "not-allowed", label: t("reuseOption", { value: mt.label("permissionStatus", "not-allowed", PERMISSION_STATUS["not-allowed"].label) }) },
                  ]}
                  className="hidden w-48 sm:flex"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filterCategoryAria")}>
                {(Object.keys(REFERENCE_CATEGORY) as ReferenceCategory[])
                  .filter((c) => (counts.get(c) ?? 0) > 0 || categories.includes(c))
                  .map((c) => (
                    <FilterChip
                      key={c}
                      icon={REFERENCE_CATEGORY[c].icon}
                      count={counts.get(c) ?? 0}
                      pressed={categories.includes(c)}
                      onPressedChange={(p) => setCategories((list) => (p ? [...list, c] : list.filter((x) => x !== c)))}
                    >
                      {mt.label("referenceCategory", c, REFERENCE_CATEGORY[c].label)}
                    </FilterChip>
                  ))}
                {hasFilters ? (
                  <Button size="sm" variant="ghost" leadingIcon={X} onClick={clearFilters}>
                    {t("clearFilters")}
                  </Button>
                ) : null}
              </div>

              {!kept.length ? (
                <EmptyState
                  size="lg"
                  icon={Library}
                  title={t("emptyTitle")}
                  description={t("emptyDescription")}
                  action={canManage ? <Button leadingIcon={Plus} onClick={openAdd}>{t("emptyAction")}</Button> : undefined}
                />
              ) : !filtered.length ? (
                <EmptyState
                  icon={Library}
                  title={t("noMatchTitle")}
                  description={t("noMatchDescription")}
                  action={<Button variant="secondary" onClick={clearFilters}>{t("clearFilters")}</Button>}
                />
              ) : view === "grid" ? (
                <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                  {filtered.map((r) => (
                    <li key={r.id}>
                      <ReferenceCard
                        reference={r}
                        projectId={project.id}
                        elementCount={elementCount(r.id)}
                        reviewedBy={reviewerName(r)}
                        onOpen={() => setOpen(r.id)}
                        selected={r.id === openId}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="space-y-2">
                  {filtered.map((r) => (
                    <li key={r.id}>
                      <ReferenceCard reference={r} projectId={project.id} elementCount={elementCount(r.id)} reviewedBy={reviewerName(r)} variant="compact" onOpen={() => setOpen(r.id)} selected={r.id === openId} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-caption text-fg-secondary">
                <FlaskConical className="mr-1 inline size-3.5" aria-hidden />
                {t("permissionNote")}
              </p>
            </section>
          </div>
        </PageContainer>
      </div>

      {/* Desktop preview panel */}
      {openRef ? (
        <aside className="sticky top-[68px] hidden h-[calc(100dvh-68px)] w-[420px] shrink-0 border-l border-border xl:block" aria-label={t("detailsAria")}>
          <ReferencePreview
            projectId={project.id}
            reference={openRef}
            onClose={() => setOpen(null)}
            onEdit={() => openEdit(openRef)}
          />
        </aside>
      ) : null}

      {/* Below xl: preview in a sheet (only mounted below xl — the aside above handles desktop) */}
      {!isXl && <Sheet open={Boolean(openRef)} onOpenChange={(open) => !open && setOpen(null)}>
        <SheetContent side="right" size="lg" hideClose aria-describedby={undefined} className="p-0">
          <VisuallyHidden>
            <SheetTitle>{openRef?.title ?? t("detailsAria")}</SheetTitle>
          </VisuallyHidden>
          {openRef ? (
            <ReferencePreview
              projectId={project.id}
              reference={openRef}
              onClose={() => setOpen(null)}
              onEdit={() => openEdit(openRef)}
            />
          ) : null}
        </SheetContent>
      </Sheet>}

      <ReferenceFormSheet
        projectId={project.id}
        open={formOpen}
        onOpenChange={(open) => { setFormOpen(open); if (!open) { setEditingId(null); setPreset(undefined); } }}
        reference={editingId ? project.references.find((r) => r.id === editingId) ?? null : null}
        preset={preset}
        onSaved={(id) => setOpen(id)}
      />
    </div>
  );
}

