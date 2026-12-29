"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { GitBranch, History, Info, List, Network, Sparkles, UsersRound } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChip } from "@/components/ui/filter-chip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { SwitchField } from "@/components/ui/switch";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useMetaText } from "@/i18n/meta";
import { LINEAGE_NODE } from "@/lib/meta";
import { useIsWide, useMounted } from "@/lib/hooks/use-client-values";
import { buildLineage, type LineageNodeKind } from "@/lib/store/derive";
import { useUsers } from "@/lib/store/hooks";
import { cn } from "@/lib/utils";
import { LineageInspector } from "./lineage-inspector";
import { ContributionMap, DecisionReplay, LineageListView } from "./lineage-views";

type ViewMode = "graph" | "list" | "replay" | "contributions";
const FILTER_KINDS: LineageNodeKind[] = ["source", "element", "transformation", "concept", "decision", "evidence", "outcome"];

function LineageGraphLoading() {
  const t = useTranslations("App.Lineage");
  return (
    <div className="grid h-full w-full place-items-center" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-2 text-small text-fg-secondary">
        <Skeleton className="h-40 w-72 rounded-lg" />
        <span>{t("loading.graph")}</span>
      </div>
    </div>
  );
}

const LineageGraph = dynamic(() => import("./lineage-graph").then((m) => m.LineageGraph), {
  ssr: false,
  loading: () => <LineageGraphLoading />,
});

export function LineageView() {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const users = useUsers();
  const mounted = useMounted();
  const isWide = useIsWide();

  const [view, setView] = useState<ViewMode>("graph");
  const [hiddenKinds, setHiddenKinds] = useState<Set<LineageNodeKind>>(new Set());
  const [showAlternatives, setShowAlternatives] = useState(true);
  const [showContributors, setShowContributors] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [jumpError, setJumpError] = useState<string | null>(null);

  const full = useMemo(() => buildLineage(project, users, { includeContributors: true, includeAlternatives: true }), [project, users]);
  const visible = useMemo(
    () => buildLineage(project, users, { includeContributors: showContributors, includeAlternatives: showAlternatives }),
    [project, users, showContributors, showAlternatives],
  );

  // Counts per kind (ignoring alternatives toggle) for the filter chips.
  const counts = useMemo(() => {
    const m = new Map<LineageNodeKind, number>();
    for (const n of full.nodes) if (n.kind !== "contributor") m.set(n.kind, (m.get(n.kind) ?? 0) + 1);
    return m;
  }, [full]);

  const filteredNodes = useMemo(() => visible.nodes.filter((n) => n.kind === "contributor" || !hiddenKinds.has(n.kind)), [visible, hiddenKinds]);
  const keptIds = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);
  const filteredEdges = useMemo(() => visible.edges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target)), [visible, keptIds]);

  const nodeParam = searchParams.get("node");
  const selected = nodeParam ? (filteredNodes.find((n) => n.id === nodeParam || n.entityId === nodeParam) ?? null) : null;

  const select = useCallback(
    (nodeId: string | null) => {
      setJumpError(null);
      const params = new URLSearchParams(searchParams.toString());
      if (nodeId) params.set("node", nodeId);
      else params.delete("node");
      const qs = params.toString();
      router.replace(`/projects/${project.id}/lineage${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [router, searchParams, project.id],
  );

  const jump = (traceId: string) => {
    const hit = filteredNodes.find((n) => n.id === traceId);
    if (hit) {
      select(hit.id);
      setJumpError(null);
    } else {
      setJumpError(t("jumpError.noNode", { traceId }));
    }
  };

  const toggleKind = (kind: LineageNodeKind, pressed: boolean) =>
    setHiddenKinds((prev) => {
      const next = new Set(prev);
      if (pressed) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const onSelectFromList = (nodeId: string) => {
    select(nodeId);
    if (isWide) setView("graph");
    else setMobileInspectorOpen(true);
  };

  const effectiveView: ViewMode = !mounted ? "list" : view === "graph" && !isWide ? "list" : view;
  const fitKey = `${filteredNodes.length}-${filteredEdges.length}-${showContributors}-${showAlternatives}`;
  const noData = full.nodes.filter((n) => n.kind !== "contributor").length === 0;

  const viewOptions = [
    { value: "graph", label: t("views.graph"), icon: Network },
    { value: "list", label: t("views.list"), icon: List },
    { value: "replay", label: t("views.replay"), icon: History },
    { value: "contributions", label: t("views.contributions"), icon: UsersRound },
  ].filter((o) => mounted && isWide ? true : o.value !== "graph");

  const inspector = (
    <LineageInspector
      project={project}
      node={selected}
      edges={filteredEdges}
      nodes={filteredNodes}
      users={users}
      onSelectNode={(id) => {
        select(id);
        if (!isWide) setMobileInspectorOpen(true);
      }}
      onClose={isWide ? undefined : () => setMobileInspectorOpen(false)}
    />
  );

  return (
    <PageContainer width={effectiveView === "graph" ? "full" : "default"} className="space-y-5">
      <PageHeader
        as="h2"
        title={t("header.title")}
        description={t("header.description")}
        actions={
          <SegmentedControl aria-label={t("header.viewAria")} value={effectiveView} onValueChange={(v) => setView(v as ViewMode)} options={viewOptions} />
        }
      />

      {nodeParam && !selected && filteredNodes.length ? (
        <Alert tone="warning" title={t("missingNode.title", { node: nodeParam })}>
          {t("missingNode.body")}
          {hiddenKinds.size || !showAlternatives ? t("missingNode.showAllPrefix") : ""}
          <button type="button" className="font-semibold text-brand underline" onClick={() => select(null)}>{t("missingNode.clearSelection")}</button>.
        </Alert>
      ) : null}

      {noData ? (
        <EmptyState
          size="lg"
          icon={Network}
          title={t("empty.title")}
          description={t("empty.description")}
          action={
            <Button asChild>
              <Link href={`/projects/${project.id}/references`}>{t("empty.goToReferences")}</Link>
            </Button>
          }
          secondaryAction={
            <Button asChild variant="secondary">
              <Link href={`/projects/${project.id}/studio`}>{t("empty.openStudio")}</Link>
            </Button>
          }
        />
      ) : effectiveView === "graph" ? (
        <div className="space-y-3">
          {/* Filters + legend */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filters.kindsAria")}>
              {FILTER_KINDS.map((kind) => {
                const meta = LINEAGE_NODE[kind];
                const count = counts.get(kind) ?? 0;
                if (!count && !hiddenKinds.has(kind)) return null;
                return (
                  <FilterChip key={kind} icon={meta.icon} count={count} pressed={!hiddenKinds.has(kind)} onPressedChange={(p) => toggleKind(kind, p)}>
                    {mt.label("lineageNode", kind, meta.label)}
                  </FilterChip>
                );
              })}
              <div className="ml-auto flex flex-wrap items-center gap-4">
                <SwitchField label={t("filters.alternativePaths")} checked={showAlternatives} onCheckedChange={setShowAlternatives} className="text-small" />
                <SwitchField label={t("filters.contributors")} checked={showContributors} onCheckedChange={setShowContributors} className="text-small" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2 text-caption text-fg-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-5 rounded-xs border border-border bg-surface" aria-hidden /> {t("legend.humanMade")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-5 rounded-xs border border-dashed border-border-ai bg-brand-subtle" aria-hidden /> <Sparkles className="size-3 text-brand" aria-hidden /> {t("legend.aiProposal")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-5 rounded-xs border border-dashed border-border-control bg-surface opacity-60" aria-hidden /> {t("legend.alternativePath")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg width="28" height="8" aria-hidden><line x1="0" y1="4" x2="28" y2="4" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" /></svg>
                {t("legend.challenges")}
              </span>
              <button
                type="button"
                className="ml-auto inline-flex items-center gap-1 rounded-xs font-semibold text-brand hover:underline"
                aria-expanded={legendOpen}
                onClick={() => setLegendOpen((v) => !v)}
              >
                <Info className="size-3.5" aria-hidden />
                {legendOpen ? t("legend.hide") : t("legend.show")}
              </button>
            </div>
            {legendOpen ? (
              <div className="space-y-2 rounded-md bg-sunken p-3 text-small text-fg-secondary">
                <p>
                  {t("legend.flowBefore")}<strong className="text-fg">{t("legend.flowSources")}</strong> → <strong className="text-fg">{t("legend.flowElements")}</strong> →{" "}
                  <strong className="text-fg">{t("legend.flowTransformations")}</strong> → <strong className="text-fg">{t("legend.flowConcepts")}</strong> →{" "}
                  <strong className="text-fg">{t("legend.flowDecisions")}</strong> → <strong className="text-fg">{t("legend.flowOutcomes")}</strong>.
                </p>
                <p>
                  <strong className="text-fg">{t("legend.conceptsStrong")}</strong>{t("legend.conceptsRest")}
                </p>
                <p>
                  {t("legend.shapeBefore")}<strong className="text-fg">{t("legend.shapeDashed")}</strong>{t("legend.shapeMid")}<strong className="text-fg">{t("legend.shapeDimmed")}</strong>{t("legend.shapeAfter")}
                </p>
                <p>{t("legend.keyboard")}</p>
              </div>
            ) : null}
          </div>

          {jumpError ? <Alert tone="warning" title={t("jumpError.title")} onDismiss={() => setJumpError(null)}>{jumpError}</Alert> : null}

          {/* Graph + inspector */}
          <div className="flex overflow-hidden rounded-lg border border-border bg-canvas shadow-xs">
            <div className="min-w-0 flex-1" style={{ height: "min(72vh, 720px)" }}>
              {filteredNodes.length ? (
                <LineageGraph
                  nodes={filteredNodes}
                  edges={filteredEdges}
                  selectedId={selected?.id ?? null}
                  onSelect={select}
                  fitKey={fitKey}
                  onJump={jump}
                />
              ) : (
                <div className="grid h-full place-items-center p-6">
                  <EmptyState icon={Network} title={t("hiddenAll.title")} description={t("hiddenAll.description")} action={<Button variant="secondary" onClick={() => setHiddenKinds(new Set())}>{t("hiddenAll.action")}</Button>} />
                </div>
              )}
            </div>
            <aside className="hidden w-[340px] shrink-0 border-l border-border bg-raised xl:block" aria-label={t("inspector.detailsAria")}>
              {inspector}
            </aside>
          </div>
        </div>
      ) : effectiveView === "list" ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0">
            <LineageListView nodes={filteredNodes} edges={filteredEdges} selectedId={selected?.id ?? null} onSelect={onSelectFromList} projectId={project.id} />
          </div>
          {isWide ? (
            <aside className="sticky top-[84px] h-fit max-h-[calc(100dvh-104px)] overflow-hidden rounded-lg border border-border bg-raised" aria-label={t("inspector.detailsAria")}>
              {inspector}
            </aside>
          ) : null}
        </div>
      ) : effectiveView === "replay" ? (
        <DecisionReplay project={project} onSelectNode={(id) => { select(id); setView("graph"); }} />
      ) : (
        <ContributionMap project={project} />
      )}

      {/* Below xl: inspector in a sheet */}
      <Sheet open={mobileInspectorOpen && Boolean(selected)} onOpenChange={setMobileInspectorOpen}>
        <SheetContent side="right" size="lg" hideClose aria-describedby={undefined} className="p-0 xl:hidden">
          <VisuallyHidden>
            <SheetTitle>{t("inspector.detailsAria")}</SheetTitle>
          </VisuallyHidden>
          {inspector}
        </SheetContent>
      </Sheet>

      {effectiveView !== "graph" && full.nodes.length ? (
        <p className={cn("flex items-center gap-1.5 text-caption text-fg-secondary")}>
          <GitBranch className="size-3.5" aria-hidden />
          {t("traceHint")}
        </p>
      ) : null}
    </PageContainer>
  );
}
