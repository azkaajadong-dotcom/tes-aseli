import type { Edge, Node } from "@xyflow/react";
import { MarkerType } from "@xyflow/react";
import type { LineageEdge, LineageNode, LineageNodeKind } from "@/lib/store/derive";

/**
 * Deterministic layered layout (left → right) for the Creative Lineage graph.
 * Pure function: same input → same positions. No physics, no randomness.
 *
 * Columns: Contributors (row above) · Sources → Elements → Transformations →
 * Concepts → Decisions & Evidence → Outcomes.
 */

export const COLUMN_OF: Record<LineageNodeKind, number> = {
  contributor: 0,
  source: 0,
  analysis: 1,
  element: 1,
  transformation: 2,
  concept: 3,
  decision: 4,
  evidence: 4,
  evaluation: 4,
  outcome: 5,
};

export const COLUMN_LABELS = ["Sources", "Elements", "Transformations", "Concepts", "Decisions & evidence", "Outcomes"];

export const NODE_W = 228;
const NODE_H = 92;
const COL_GAP = 72;
const ROW_GAP = 22;
const CONTRIBUTOR_ROW_H = 110;

export interface LineageNodeData extends Record<string, unknown> {
  node: LineageNode;
}

export type LineageFlowNode = Node<LineageNodeData, "lineage">;
export type LineageFlowEdge = Edge<{ kind: LineageEdge["kind"]; stance?: LineageEdge["stance"] }>;

export interface LayoutResult {
  nodes: LineageFlowNode[];
  edges: LineageFlowEdge[];
  /** Column headers for the canvas background. */
  headers: { x: number; label: string }[];
  width: number;
  height: number;
}

function orderKey(n: LineageNode) {
  return `${n.createdAt ?? ""}|${n.id}`;
}

/** Optional localized strings for the layout output (English defaults live in COLUMN_LABELS and node/edge data). */
export interface LayoutLabels {
  /** Translated column headers, same order as COLUMN_LABELS. */
  columns?: string[];
  /** Visible label shown on a highlighted edge. */
  edgeLabel?: (edge: LineageEdge) => string;
  /** Accessible label for a node. */
  nodeAria?: (node: LineageNode) => string;
  /** Accessible label for an edge. */
  edgeAria?: (edge: LineageEdge) => string;
}

export function layoutLineage(
  nodes: LineageNode[],
  edges: LineageEdge[],
  selectedId: string | null,
  labels?: LayoutLabels,
): LayoutResult {
  const contributors = nodes.filter((n) => n.kind === "contributor");
  const main = nodes.filter((n) => n.kind !== "contributor");

  // Group main nodes by column and sort deterministically.
  const columns: LineageNode[][] = COLUMN_LABELS.map(() => []);
  for (const n of main) columns[COLUMN_OF[n.kind]].push(n);
  for (const col of columns) col.sort((a, b) => orderKey(a).localeCompare(orderKey(b)));

  // Pull connected nodes toward their neighbours' vertical centre (two sweeps) for fewer crossings.
  const neighbours = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!neighbours.has(e.source)) neighbours.set(e.source, new Set());
    if (!neighbours.has(e.target)) neighbours.set(e.target, new Set());
    neighbours.get(e.source)!.add(e.target);
    neighbours.get(e.target)!.add(e.source);
  }
  const pos = new Map<string, { x: number; y: number }>();
  const yOf = new Map<string, number>();
  const place = (colIndex: number, offsetY: number) => {
    let y = offsetY;
    for (const n of columns[colIndex]) {
      yOf.set(n.id, y);
      pos.set(n.id, { x: colIndex * (NODE_W + COL_GAP), y });
      y += NODE_H + ROW_GAP;
    }
  };
  // Initial placement.
  let maxRows = 0;
  columns.forEach((col, i) => {
    maxRows = Math.max(maxRows, col.length);
    place(i, i === 0 ? CONTRIBUTOR_ROW_H : CONTRIBUTOR_ROW_H);
  });
  // Barycenter refinement: reorder each column by the mean y of already-placed neighbours.
  const refine = (order: number[]) => {
    for (const ci of order) {
      const col = columns[ci];
      const target = new Map<string, number>();
      for (const n of col) {
        const ys = [...(neighbours.get(n.id) ?? [])]
          .filter((id) => yOf.has(id) && id !== n.id)
          .map((id) => yOf.get(id)!);
        target.set(n.id, ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : (yOf.get(n.id) ?? 0));
      }
      const sorted = [...col].sort((a, b) => (target.get(a.id)! - target.get(b.id)!) || orderKey(a).localeCompare(orderKey(b)));
      columns[ci] = sorted;
      // Re-stack, pulling toward the target while keeping a minimum gap.
      let prev = CONTRIBUTOR_ROW_H - ROW_GAP;
      sorted.forEach((n, idx) => {
        const want = Math.max(target.get(n.id)!, prev + ROW_GAP + NODE_H);
        yOf.set(n.id, want);
        pos.set(n.id, { x: ci * (NODE_W + COL_GAP), y: want });
        prev = want;
        void idx;
      });
    }
  };
  refine([1, 2, 3, 4, 5]);
  refine([4, 3, 2, 1]);

  // Centre each column vertically against the tallest.
  const colBounds = columns.map((col) => {
    const ys = col.map((n) => pos.get(n.id)!.y);
    return ys.length ? { min: Math.min(...ys), max: Math.max(...ys) + NODE_H } : { min: 0, max: 0 };
  });
  const tallest = Math.max(...colBounds.map((b) => b.max - b.min), NODE_H);
  columns.forEach((col, i) => {
    const b = colBounds[i];
    if (!col.length) return;
    const shift = CONTRIBUTOR_ROW_H + (tallest - (b.max - b.min)) / 2 - b.min;
    for (const n of col) {
      const p = pos.get(n.id)!;
      p.y += shift;
      yOf.set(n.id, p.y);
    }
  });

  // Contributors in a row above the graph.
  const contributorGap = 36;
  contributors.forEach((n, i) => {
    pos.set(n.id, { x: i * (NODE_W * 0.62 + contributorGap), y: 0 });
  });

  // Build React Flow nodes.
  const selectedNeighbours = new Set<string>();
  if (selectedId) {
    selectedNeighbours.add(selectedId);
    for (const e of edges) {
      if (e.source === selectedId) selectedNeighbours.add(e.target);
      if (e.target === selectedId) selectedNeighbours.add(e.source);
    }
  }

  const flowNodes: LineageFlowNode[] = nodes.map((n) => {
    const p = pos.get(n.id) ?? { x: 0, y: 0 };
    const dimmed = Boolean(selectedId) && !selectedNeighbours.has(n.id);
    return {
      id: n.id,
      type: "lineage",
      position: p,
      data: { node: n },
      selected: n.id === selectedId,
      draggable: false,
      connectable: false,
      selectable: true,
      focusable: true,
      width: n.kind === "contributor" ? NODE_W * 0.62 : NODE_W,
      height: n.kind === "contributor" ? 64 : NODE_H,
      className: dimmed ? "opacity-40 transition-opacity duration-200" : "transition-opacity duration-200",
      ariaLabel: labels?.nodeAria ? labels.nodeAria(n) : `${n.kind} ${n.traceId ?? ""} ${n.label}`,
    };
  });

  const flowEdges: LineageFlowEdge[] = edges.map((e) => {
    const highlighted = Boolean(selectedId) && (e.source === selectedId || e.target === selectedId);
    const stanceStyle = e.stance === "challenges" ? "dashed" : e.stance === "supports" ? "solid" : undefined;
    const isContribution = e.kind === "contributed";
    const edge: LineageFlowEdge = {
      id: e.id,
      source: e.source,
      target: e.target,
      type: "smoothstep",
      data: { kind: e.kind, stance: e.stance },
      label: highlighted ? (labels?.edgeLabel ? labels.edgeLabel(e) : e.label + (e.stance ? ` · ${e.stance}` : "")) : undefined,
      labelStyle: { fill: "var(--color-fg)", fontSize: 11, fontWeight: 600 },
      labelBgStyle: { fill: "var(--color-raised)", stroke: "var(--color-border)", strokeWidth: 1 },
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 4,
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "var(--color-border-control)" },
      style: {
        stroke: highlighted ? "var(--color-ring)" : "var(--color-border-control)",
        strokeWidth: highlighted ? 2 : 1.25,
        strokeDasharray: stanceStyle === "dashed" || isContribution ? "5 4" : undefined,
        opacity: selectedId && !highlighted ? 0.28 : 0.85,
      },
      animated: false,
      selectable: false,
      focusable: false,
      zIndex: highlighted ? 10 : 0,
      ariaLabel: labels?.edgeAria ? labels.edgeAria(e) : `${e.label}${e.stance ? ` (${e.stance})` : ""}`,
    };
    return edge;
  });

  const width = Math.max(COLUMN_LABELS.length * (NODE_W + COL_GAP) - COL_GAP, 1100);
  const height = Math.max(CONTRIBUTOR_ROW_H + tallest, 420) + 40;
  const columnLabels = labels?.columns ?? COLUMN_LABELS;
  const headers = columnLabels.map((label, i) => ({ x: i * (NODE_W + COL_GAP), label }));

  return { nodes: flowNodes, edges: flowEdges, headers, width, height };
}
