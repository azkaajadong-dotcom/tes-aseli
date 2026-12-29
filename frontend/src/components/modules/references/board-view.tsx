"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FolderOpen,
  LayoutGrid,
  Maximize,
  Plus,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { ReferenceCard } from "@/components/domain/reference-card";
import { TraceId } from "@/components/domain/trace-id";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { SimpleSelect } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { REFERENCE_CATEGORY } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { useIsDesktop } from "@/lib/hooks/use-client-values";
import { useCan } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { ID, Reference } from "@/lib/store/types";
import { cn } from "@/lib/utils";

const CARD_W = 216;
const CARD_H = 128;
const GAP = 24;
const SNAP = 8;
/** Stored cluster value for a card that has none. Displayed through board.ungrouped. */
const UNGROUPED = "Ungrouped";
/** Group key for references that are not placed on the board. Displayed through board.notOnBoardGroup. */
const NOT_ON_BOARD = "Not on the board";
const CLUSTER_SUGGESTION_KEYS = ["cooling", "airflow", "containers", "surfaces", "materials", "people", "process"] as const;

function snap(n: number) {
  return Math.round(n / SNAP) * SNAP;
}

function autoLayout(refs: Reference[], categoryLabel: (category: Reference["category"]) => string) {
  const byCat = new Map<string, Reference[]>();
  for (const r of refs) byCat.set(r.category, [...(byCat.get(r.category) ?? []), r]);
  const pos = new Map<ID, { x: number; y: number; cluster: string }>();
  let row = 0;
  for (const [category, list] of byCat) {
    list.forEach((r, i) => {
      pos.set(r.id, { x: GAP + i * (CARD_W + GAP), y: GAP + row * (CARD_H + GAP + 28), cluster: categoryLabel(category as Reference["category"]) });
    });
    row += 1;
  }
  return pos;
}

/* ------------------------------------------------------------------ */
/* Board canvas (desktop)                                              */
/* ------------------------------------------------------------------ */

function BoardCanvas({
  projectId,
  refs,
  onOpen,
  canEdit,
}: {
  projectId: string;
  refs: Reference[];
  onOpen: (id: ID) => void;
  canEdit: boolean;
}) {
  const t = useTranslations("App.References.board");
  const mt = useMetaText();
  const setBoardPosition = useAppStore((s) => s.setBoardPosition);
  const [selectedId, setSelectedId] = useState<ID | null>(null);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState<{ id: ID; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const [clusterEdit, setClusterEdit] = useState<ID | null>(null);
  const clusterSuggestions = CLUSTER_SUGGESTION_KEYS.map((k) => t(`clusterSuggestions.${k}`));
  const categoryLabel = (category: Reference["category"]) => mt.label("referenceCategory", category, REFERENCE_CATEGORY[category].label);

  const placed = refs.filter((r) => r.board);
  const tray = refs.filter((r) => !r.board);

  const bounds = useMemo(() => {
    let w = 800;
    let h = 420;
    for (const r of placed) {
      w = Math.max(w, (r.board?.x ?? 0) + CARD_W + GAP);
      h = Math.max(h, (r.board?.y ?? 0) + CARD_H + GAP + 28);
    }
    return { w, h };
  }, [placed]);

  const clusters = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    for (const r of placed) {
      const c = r.board?.cluster || UNGROUPED;
      const cur = m.get(c);
      if (!cur || (r.board!.y < cur.y) || (r.board!.y === cur.y && r.board!.x < cur.x)) m.set(c, { x: r.board!.x, y: r.board!.y });
    }
    return [...m.entries()].map(([name, p]) => ({ name, x: p.x, y: Math.max(0, p.y - 26) }));
  }, [placed]);

  // Pointer drag
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - dragging.startX) / zoom;
      const dy = (e.clientY - dragging.startY) / zoom;
      if (!dragging.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      const next = { ...dragging, moved: true, originX: dragging.originX, originY: dragging.originY };
      setDragging(next);
      const r = refs.find((x) => x.id === dragging.id);
      if (!r) return;
      setBoardPosition(projectId, dragging.id, { x: Math.max(0, snap(dragging.originX + dx)), y: Math.max(0, snap(dragging.originY + dy)), cluster: r.board?.cluster });
    };
    const onUp = () => setDragging(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, zoom, refs, projectId, setBoardPosition]);

  const nudge = (r: Reference, dx: number, dy: number) => {
    if (!canEdit || !r.board) return;
    setBoardPosition(projectId, r.id, { x: Math.max(0, r.board.x + dx), y: Math.max(0, r.board.y + dy), cluster: r.board.cluster });
  };

  const addToBoard = (r: Reference) => {
    // Find a free spot near the bottom of the board.
    setBoardPosition(projectId, r.id, { x: GAP + (placed.length % 4) * (CARD_W + GAP), y: bounds.h - 40, cluster: UNGROUPED });
    setSelectedId(r.id);
    toast.success(t("addedToast", { traceId: r.traceId }), { description: t("addedDesc") });
  };

  const arrange = () => {
    const prev = placed.map((r) => ({ id: r.id, board: r.board! }));
    const layout = autoLayout(placed, categoryLabel);
    for (const r of placed) {
      const p = layout.get(r.id);
      if (p) setBoardPosition(projectId, r.id, p);
    }
    toast.success(t("arrangedToast"), {
      action: { label: t("undo"), onClick: () => prev.forEach((p) => setBoardPosition(projectId, p.id, p.board)) },
    });
  };

  const selected = placed.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2 shadow-xs">
        <span className="px-1 text-small font-semibold text-fg tabular">{t("onBoard", { count: placed.length })}</span>
        {selected ? (
          <>
            <span className="text-small text-fg-secondary">
              <TraceId id={selected.traceId} /> {t("selectedHint")}
            </span>
            <div className="flex gap-0.5" role="group" aria-label={t("moveAria", { traceId: selected.traceId })}>
              <IconButton label={t("moveLeft")} icon={ArrowLeft} size="sm" variant="secondary" onClick={() => nudge(selected, -SNAP, 0)} />
              <IconButton label={t("moveUp")} icon={ArrowUp} size="sm" variant="secondary" onClick={() => nudge(selected, 0, -SNAP)} />
              <IconButton label={t("moveDown")} icon={ArrowDown} size="sm" variant="secondary" onClick={() => nudge(selected, 0, SNAP)} />
              <IconButton label={t("moveRight")} icon={ArrowRight} size="sm" variant="secondary" onClick={() => nudge(selected, SNAP, 0)} />
            </div>
            <Button size="sm" variant="ghost" leadingIcon={FolderOpen} onClick={() => setClusterEdit(clusterEdit === selected.id ? null : selected.id)} aria-expanded={clusterEdit === selected.id}>
              {t("groupButton")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onOpen(selected.id)}>
              {t("openDetails")}
            </Button>
            {clusterEdit === selected.id ? (
              <div className="flex items-center gap-2 rounded-md border border-border bg-sunken px-2 py-1.5">
                <label htmlFor="cluster-edit" className="text-caption font-semibold text-fg-secondary">{t("groupLabel")}</label>
                <input
                  id="cluster-edit"
                  list="cluster-suggestions"
                  defaultValue={selected.board?.cluster ?? ""}
                  onBlur={(e) => {
                    setBoardPosition(projectId, selected.id, { ...selected.board!, cluster: e.target.value.trim() || undefined });
                    setClusterEdit(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") setClusterEdit(null);
                  }}
                  autoFocus
                  className="h-8 w-40 rounded-sm border border-border-control bg-surface px-2 text-small text-fg focus-visible:outline-2 focus-visible:outline-ring"
                  placeholder={t("clusterPlaceholder")}
                />
                <datalist id="cluster-suggestions">
                  {clusterSuggestions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            ) : null}
          </>
        ) : (
          <span className="text-small text-fg-secondary">{t("selectHint")}</span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <IconButton label={t("zoomOut")} icon={ZoomOut} size="sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))} tooltip={false} />
          <span className="w-10 text-center text-caption text-fg-secondary tabular">{Math.round(zoom * 100)}%</span>
          <IconButton label={t("zoomIn")} icon={ZoomIn} size="sm" variant="ghost" onClick={() => setZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 10) / 10))} tooltip={false} />
          <IconButton label={t("resetZoom")} icon={Maximize} size="sm" variant="ghost" onClick={() => setZoom(1)} tooltip={false} />
          <Button size="sm" variant="secondary" leadingIcon={LayoutGrid} onClick={arrange} disabled={!canEdit || placed.length < 2}>
            {t("autoArrange")}
          </Button>
        </div>
      </div>

      {/* Canvas */}
      <div
        className="overflow-auto rounded-lg border border-border bg-canvas"
        style={{ maxHeight: "70vh" }}
        aria-label={t("canvasAria")}
        role="region"
      >
        <p id="board-card-hint" className="sr-only">{t("cardHintSr")}</p>
        <div
          className="relative"
          style={{ width: bounds.w * zoom, height: Math.max(bounds.h, 420) * zoom }}
        >
          <div className="absolute top-0 left-0 origin-top-left" style={{ width: bounds.w, height: Math.max(bounds.h, 420), transform: `scale(${zoom})` }}>
            {placed.length === 0 ? (
              <p className="p-8 text-center text-small text-fg-secondary">{t("emptyCanvas")}</p>
            ) : null}
            {clusters.map((c) => (
              <div key={c.name} className="absolute text-caption font-semibold tracking-wide text-fg-secondary uppercase" style={{ left: c.x, top: c.y }}>
                {c.name === UNGROUPED ? t("ungrouped") : c.name}
              </div>
            ))}
            {placed.map((r) => {
              const b = r.board!;
              const isSel = r.id === selectedId;
              return (
                <div
                  key={r.id}
                  tabIndex={0}
                  role="button"
                  aria-pressed={isSel}
                  aria-describedby="board-card-hint"
                  onFocus={() => setSelectedId(r.id)}
                  onClick={() => setSelectedId(r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onOpen(r.id);
                    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      const step = e.shiftKey ? 32 : SNAP;
                      nudge(r, e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
                    } else if (e.key === "Delete" || e.key === "Backspace") {
                      e.preventDefault();
                      setBoardPosition(projectId, r.id, undefined);
                      toast.success(t("movedToTrayToast", { traceId: r.traceId }));
                    }
                  }}
                  onPointerDown={(e) => {
                    if (!canEdit || (e.target as HTMLElement).closest("button")) return;
                    setSelectedId(r.id);
                    setDragging({ id: r.id, startX: e.clientX, startY: e.clientY, originX: b.x, originY: b.y, moved: false });
                  }}
                  style={{ left: b.x, top: b.y, width: CARD_W, height: CARD_H }}
                  className={cn(
                    "absolute cursor-grab touch-none rounded-md outline-none select-none active:cursor-grabbing",
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
                    isSel && "ring-2 ring-brand ring-offset-2 ring-offset-canvas",
                  )}
                >
                  <ReferenceCard reference={r} projectId={projectId} variant="board" selected={isSel} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tray */}
      <div className="rounded-lg border border-dashed border-border-strong bg-sunken p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-small font-semibold text-fg">{t("notOnBoardHeading", { count: tray.length })}</h3>
          <p className="text-caption text-fg-secondary">{t("trayHint")}</p>
        </div>
        {tray.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {tray.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-small">
                <TraceId id={r.traceId} />
                <span className="max-w-44 truncate font-medium text-fg">{r.title}</span>
                <Button size="sm" variant="ghost" leadingIcon={Plus} disabled={!canEdit} onClick={() => addToBoard(r)}>
                  {t("add")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-small text-fg-secondary">{t("allOnBoard")}</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile / tablet list view                                           */
/* ------------------------------------------------------------------ */

function BoardList({ projectId, refs, onOpen, canEdit }: { projectId: string; refs: Reference[]; onOpen: (id: ID) => void; canEdit: boolean }) {
  const t = useTranslations("App.References.board");
  const setBoardPosition = useAppStore((s) => s.setBoardPosition);
  const clusterSuggestions = CLUSTER_SUGGESTION_KEYS.map((k) => t(`clusterSuggestions.${k}`));
  const groups = new Map<string, Reference[]>();
  for (const r of refs) {
    const key = r.board ? r.board.cluster || UNGROUPED : NOT_ON_BOARD;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const allGroups = [...new Set([...groups.keys(), ...clusterSuggestions])];
  const groupLabel = (group: string) => (group === UNGROUPED ? t("ungrouped") : group === NOT_ON_BOARD ? t("notOnBoardGroup") : group);
  return (
    <div className="space-y-4">
      <Alert tone="info" icon={LayoutGrid} title={t("mobileAlertTitle")}>
        {t("mobileAlertBody")}
      </Alert>
      {[...groups.entries()].map(([group, list]) => (
        <section key={group} aria-label={groupLabel(group)} className="rounded-lg border border-border bg-surface p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-h4 text-fg">{groupLabel(group)}</h3>
            <span className="text-caption text-fg-secondary tabular">{list.length}</span>
          </div>
          <ul className="space-y-2">
            {list.map((r) => (
              <li key={r.id} className="rounded-md border border-border bg-canvas p-2.5">
                <ReferenceCard reference={r} projectId={projectId} variant="compact" onOpen={() => onOpen(r.id)} />
                {canEdit ? (
                  <div className="mt-2 flex items-center gap-2">
                    <label htmlFor={`grp-${r.id}`} className="text-caption text-fg-secondary">{t("groupLabel")}</label>
                    <SimpleSelect
                      aria-label={t("groupForAria", { traceId: r.traceId })}
                      value={r.board?.cluster || UNGROUPED}
                      onValueChange={(v) => {
                        if (v === "__off") setBoardPosition(projectId, r.id, undefined);
                        else setBoardPosition(projectId, r.id, { x: r.board?.x ?? GAP, y: r.board?.y ?? GAP, cluster: v === UNGROUPED ? undefined : v });
                      }}
                      options={[
                        ...allGroups.map((g) => ({ value: g, label: groupLabel(g) })),
                        ...(r.board ? [{ value: "__off", label: t("removeFromBoard") }] : []),
                      ]}
                      className="w-48"
                      size="sm"
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function BoardView() {
  const t = useTranslations("App.References.board");
  const project = useWorkspaceProject();
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const canEdit = useCan(project.id, "manage-references");
  const refs = useMemo(() => project.references.filter((r) => r.review.status === "accepted"), [project.references]);

  const open = (id: ID) => {
    router.push(`/projects/${project.id}/references?ref=${id}`);
  };

  return (
    <PageContainer width="full" className="space-y-5">
      <PageHeader
        as="h2"
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={`/projects/${project.id}/references`}>
              <ArrowLeft aria-hidden />
              {t("back")}
            </Link>
          </Button>
        }
      />
      {!refs.length ? (
        <EmptyState
          size="lg"
          icon={LayoutGrid}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={
            <Button asChild>
              <Link href={`/projects/${project.id}/references`}>{t("emptyAction")}</Link>
            </Button>
          }
        />
      ) : isDesktop ? (
        <BoardCanvas projectId={project.id} refs={refs} onOpen={open} canEdit={canEdit} />
      ) : (
        <BoardList projectId={project.id} refs={refs} onOpen={open} canEdit={canEdit} />
      )}
      <p className="text-caption text-fg-secondary">
        <Sparkles className="mr-1 inline size-3.5 text-brand" aria-hidden />
        {t("footerNote")}
      </p>
    </PageContainer>
  );
}
