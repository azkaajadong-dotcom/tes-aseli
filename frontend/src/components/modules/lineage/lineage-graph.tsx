"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize, Minus, Plus } from "lucide-react";
import { LINEAGE_NODE, type Tone } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import type { LineageEdge, LineageEdgeKind, LineageNode } from "@/lib/store/derive";
import { IconButton } from "@/components/ui/icon-button";
import { usePrefersReducedMotion } from "@/lib/hooks/use-client-values";
import { layoutLineage, type LineageFlowNode } from "./layout";
import { LineageNodeView } from "./lineage-node";

const nodeTypes: NodeTypes = { lineage: LineageNodeView };

const EDGE_KEY: Record<LineageEdgeKind, string> = {
  "extracted-from": "extractedFrom",
  "input-to": "inputTo",
  "remixed-from": "remixedFrom",
  produced: "produced",
  "branched-from": "branchedFrom",
  decided: "decided",
  considered: "considered",
  informed: "informed",
  about: "about",
  "resulted-in": "resultedIn",
  contributed: "contributed",
};

const COLUMN_KEYS = ["sources", "elements", "transformations", "concepts", "decisionsEvidence", "outcomes"] as const;

const MINIMAP_TINT: Record<Tone, string> = {
  neutral: "var(--color-border-control)",
  brand: "var(--color-brand)",
  outline: "var(--color-border-strong)",
  success: "var(--color-success)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  info: "var(--color-info)",
  sky: "var(--color-tint-sky)",
  lavender: "var(--color-tint-lavender)",
  mint: "var(--color-tint-mint)",
  peach: "var(--color-tint-peach)",
  pink: "var(--color-tint-pink)",
};

export interface LineageGraphProps {
  nodes: LineageNode[];
  edges: LineageEdge[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Bump to re-fit the view (e.g. after filters change). */
  fitKey: string;
  /** Called when the user types a trace ID to jump to; parent resolves it. */
  onJump: (traceId: string) => void;
  showMiniMap?: boolean;
}

function GraphInner({ nodes, edges, selectedId, onSelect, fitKey, onJump, showMiniMap = true }: LineageGraphProps) {
  const t = useTranslations("App.Lineage");
  const mt = useMetaText();
  const rf = useReactFlow<LineageFlowNode>();
  const reduced = usePrefersReducedMotion();
  const layout = useMemo(
    () =>
      layoutLineage(nodes, edges, selectedId, {
        columns: COLUMN_KEYS.map((key) => t(`columns.${key}`)),
        nodeAria: (n) => t("graph.nodeAria", { kind: mt.label("lineageNode", n.kind, LINEAGE_NODE[n.kind].label), traceId: n.traceId ?? "", label: n.label }),
        edgeLabel: (e) => {
          const label = t(`edgeLabels.${EDGE_KEY[e.kind]}`);
          return e.stance ? `${label} · ${t(`stances.${e.stance}`)}` : label;
        },
        edgeAria: (e) => {
          const label = t(`edgeLabels.${EDGE_KEY[e.kind]}`);
          return t("graph.edgeAria", { label, stance: e.stance ? ` (${t(`stances.${e.stance}`)})` : "" });
        },
      }),
    // mt comes from the locale-scoped MetaLabels — t changes identity when the locale changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodes, edges, selectedId, t],
  );
  const jumpRef = useRef<HTMLInputElement>(null);
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const centerOn = (nodeId: string) => {
    const target = layout.nodes.find((n) => n.id === nodeId);
    if (!target) return;
    const w = target.width ?? 228;
    const h = target.height ?? 92;
    const zoom = Math.max(rf.getZoom(), 0.9);
    void rf.setCenter(target.position.x + w / 2, target.position.y + h / 2, { zoom, duration: reduced ? 0 : 420 });
  };
  const fitAll = () => {
    void rf.fitView({ padding: 0.12, maxZoom: 1, duration: reduced ? 0 : 300 });
  };
  const selectedRef = useRef(selectedId);
  useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  // Center the selected node whenever the selection changes (including the initial ?node= deep link).
  // Delayed slightly so the initial fitView (when present) has already run.
  useEffect(() => {
    if (!selectedId) return;
    const t = setTimeout(() => centerOn(selectedId), 140);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Re-fit when the visible set changes — unless a node is selected, in which case keep it centered.
  useEffect(() => {
    const t = setTimeout(() => {
      const current = selectedRef.current;
      if (current) centerOn(current);
      else fitAll();
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  const onNodeClick: NodeMouseHandler<LineageFlowNode> = (_e, node) => onSelect(node.id);
  const onPaneClick = () => onSelect(null);
  // Keyboard selection (Tab to a node, Enter/Space) updates the selection through React Flow's own selection state.
  const onSelectionChange = ({ nodes: selected }: { nodes: LineageFlowNode[] }) => {
    const first = selected[0];
    if (first && first.id !== selectedId) onSelect(first.id);
    if (!first && selectedId) onSelect(null);
  };

  const minimapColor = (n: LineageFlowNode) => {
    const kind = n.data.node.kind;
    return MINIMAP_TINT[LINEAGE_NODE[kind].tone];
  };

  return (
    <div className="relative h-full w-full" data-testid="lineage-graph">
      <ReactFlow<LineageFlowNode>
        nodes={layout.nodes}
        edges={layout.edges}
        nodeTypes={nodeTypes}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        onSelectionChange={onSelectionChange}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        nodesFocusable
        panOnScroll
        zoomOnScroll={false}
        zoomOnPinch
        zoomOnDoubleClick={false}
        minZoom={0.25}
        maxZoom={1.75}
        fitView={!selectedId}
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        aria-label={t("graph.aria")}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--color-border-strong)" />
        {showMiniMap ? (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeColor={minimapColor}
            nodeStrokeWidth={0}
            nodeBorderRadius={4}
            maskColor="var(--color-scrim)"
            ariaLabel={t("graph.minimapAria")}
            className="!rounded-md !border !border-border !shadow-md"
            style={{ width: 168, height: 104 }}
          />
        ) : null}
        <Panel position="top-left" className="!m-3 hidden sm:block">
          <form
            className="flex items-center gap-1 rounded-md border border-border bg-raised p-1 shadow-md"
            onSubmit={(e) => {
              e.preventDefault();
              const v = jumpRef.current?.value.trim().toUpperCase() ?? "";
              if (v) onJump(v);
            }}
          >
            <label htmlFor="lineage-jump" className="sr-only">
              {t("graph.jumpLabel")}
            </label>
            <input
              id="lineage-jump"
              ref={jumpRef}
              placeholder={t("graph.jumpPlaceholder")}
              className="h-8 w-44 rounded-xs bg-transparent px-2 font-mono text-caption text-fg placeholder:font-sans placeholder:text-fg-secondary focus-visible:outline-2 focus-visible:outline-ring"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="submit" className="h-8 rounded-xs bg-brand-soft px-2.5 text-caption font-semibold text-brand-soft-fg hover:bg-brand-soft-hover">
              {t("graph.go")}
            </button>
          </form>
        </Panel>
        <Panel position="top-right" className="!m-3 flex flex-col gap-1 rounded-md border border-border bg-raised p-1 shadow-md">
          <IconButton label={t("graph.zoomIn")} icon={Plus} size="sm" tooltip={false} onClick={() => void rf.zoomIn({ duration: 180 })} />
          <IconButton label={t("graph.zoomOut")} icon={Minus} size="sm" tooltip={false} onClick={() => void rf.zoomOut({ duration: 180 })} />
          <IconButton label={t("graph.fitAll")} icon={Maximize} size="sm" tooltip={false} onClick={() => void rf.fitView({ padding: 0.12, maxZoom: 1, duration: 300 })} />
        </Panel>
      </ReactFlow>
      <span className="sr-only" aria-live="polite">
        {selectedId && nodeById.get(selectedId)
          ? t("graph.selectedAria", {
              kind: mt.label("lineageNode", nodeById.get(selectedId)!.kind, LINEAGE_NODE[nodeById.get(selectedId)!.kind].label),
              traceId: nodeById.get(selectedId)!.traceId ?? "",
              label: nodeById.get(selectedId)!.label,
            })
          : ""}
      </span>
    </div>
  );
}

/** React Flow wrapper — must be loaded client-side only (next/dynamic, ssr: false). */
export function LineageGraph(props: LineageGraphProps) {
  return (
    <ReactFlowProvider>
      <GraphInner {...props} />
    </ReactFlowProvider>
  );
}

export default LineageGraph;
