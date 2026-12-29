"use client";

import { useCallback, useMemo, useState } from "react";
import { Alert, ApprovalBadge, Badge, Button, Card, Empty, Loading, OriginBadge, Select } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { LineageEdgeView, LineageNodeView } from "@/lib/ui/types";

const NODE_TYPES = [
  "RAW_IDEA",
  "ANALYSIS",
  "REFERENCE",
  "EXTRACTED_ELEMENT",
  "TRANSFORMATION",
  "CONCEPT",
  "DECISION",
  "EVALUATION",
  "EVIDENCE",
  "OUTCOME",
];

const NODE_COLORS: Record<string, string> = {
  RAW_IDEA: "#0ea5e9",
  ANALYSIS: "#8b5cf6",
  REFERENCE: "#14b8a6",
  EXTRACTED_ELEMENT: "#10b981",
  TRANSFORMATION: "#f59e0b",
  CONCEPT: "#3b82f6",
  DECISION: "#6366f1",
  EVALUATION: "#ec4899",
  EVIDENCE: "#22c55e",
  OUTCOME: "#64748b",
};

interface GraphState {
  nodes: LineageNodeView[];
  edges: LineageEdgeView[];
  truncated: boolean;
}

interface PathResult {
  nodes: LineageNodeView[];
  edges: LineageEdgeView[];
  found: boolean;
  truncated: boolean;
}

/**
 * Interactive creative lineage graph: nodes are positioned by node type
 * (columns) and ordered by creation time, so the flow from the original idea
 * to concepts, analyses, evaluations, evidence and blueprints is readable.
 * Selecting a node traces its direct edges and lets the user ask for the
 * shortest directed path to the original idea.
 */
export function LineageTab({ projectId }: { projectId: string }) {
  const [filter, setFilter] = useState("");
  const loader = useCallback(
    () =>
      apiFetch<GraphState>(
        filter ? `/api/projects/${projectId}/lineage?nodeType=${filter}` : `/api/projects/${projectId}/lineage`,
      ).then((r) => r.data),
    [projectId, filter],
  );
  const { data: graph, loading, error: loadError, reload } = useApiQuery(loader);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pathFrom, setPathFrom] = useState<string>("");
  const [pathTo, setPathTo] = useState<string>("");
  const [pathResult, setPathResult] = useState<PathResult | null>(null);
  const [pathBusy, setPathBusy] = useState(false);

  const layout = useMemo(() => {
    if (!graph) return new Map<string, { x: number; y: number; column: number }>();
    const columns = new Map<string, LineageNodeView[]>();
    for (const node of graph.nodes) {
      const list = columns.get(node.nodeType) ?? [];
      list.push(node);
      columns.set(node.nodeType, list);
    }
    const sortedTypes = [...columns.keys()].sort(
      (a, b) => NODE_TYPES.indexOf(a) - NODE_TYPES.indexOf(b),
    );
    const positions = new Map<string, { x: number; y: number; column: number }>();
    const colWidth = 190;
    const rowHeight = 62;
    sortedTypes.forEach((type, colIndex) => {
      const list = columns.get(type) ?? [];
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      list.forEach((node, rowIndex) => {
        positions.set(node.id, { x: 20 + colIndex * colWidth, y: 30 + rowIndex * rowHeight, column: colIndex });
      });
    });
    return positions;
  }, [graph]);

  const width = useMemo(() => {
    if (!layout.size) return 320;
    return Math.max(...[...layout.values()].map((p) => p.x)) + 190;
  }, [layout]);
  const height = useMemo(() => {
    if (!layout.size) return 160;
    return Math.max(...[...layout.values()].map((p) => p.y)) + 70;
  }, [layout]);

  const selectedNode = graph?.nodes.find((n) => n.id === selectedId) ?? null;
  const connectedEdges = useMemo(() => {
    if (!graph || !selectedId) return [];
    return graph.edges.filter((e) => e.sourceNodeId === selectedId || e.targetNodeId === selectedId);
  }, [graph, selectedId]);

  const pathNodeIds = useMemo(() => {
    if (!pathResult) return new Set<string>();
    return new Set(pathResult.nodes.map((n) => n.id));
  }, [pathResult]);

  async function findPath(from: string, to: string) {
    if (!from || !to) return;
    setPathBusy(true);
    setError(null);
    try {
      const result = await apiFetch<PathResult>(
        `/api/projects/${projectId}/lineage/path?from=${from}&to=${to}`,
      );
      setPathResult(result.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPathBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        title="Creative lineage graph"
        subtitle="How the innovation evolved from the original idea. Written by domain events — histories are never rewritten."
        actions={
          <div className="flex items-center gap-2">
            <Select aria-label="Filter node type" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-48">
              <option value="">All node types</option>
              {NODE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {titleCase(t)}
                </option>
              ))}
            </Select>
            <Button size="sm" variant="secondary" onClick={() => reload()}>
              Refresh
            </Button>
          </div>
        }
      >
        {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
        {loading ? <Loading label="Loading lineage graph…" /> : null}
        {graph && graph.nodes.length === 0 && !loading ? (
          <Empty>No lineage nodes yet. Create ideas, analyses, references, concepts or blueprints to record the lineage.</Empty>
        ) : null}
        {graph && graph.nodes.length > 0 ? (
          <div className="space-y-3">
            {graph.truncated ? (
              <Alert tone="warning">The graph hit the configured node ceiling; some nodes are not displayed.</Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {Object.entries(NODE_COLORS).map(([type, color]) => (
                <span key={type} className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-300">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                  {titleCase(type)}
                </span>
              ))}
            </div>
            <div className="overflow-auto rounded-md border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
              <svg
                width={width}
                height={height}
                role="img"
                aria-label={`Creative lineage graph with ${graph.nodes.length} nodes and ${graph.edges.length} edges`}
              >
                <defs>
                  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
                  </marker>
                  <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7" />
                  </marker>
                </defs>
                {graph.edges.map((edge) => {
                  const from = layout.get(edge.sourceNodeId);
                  const to = layout.get(edge.targetNodeId);
                  if (!from || !to) return null;
                  const active =
                    edge.sourceNodeId === selectedId ||
                    edge.targetNodeId === selectedId ||
                    (pathResult?.found &&
                      pathNodeIds.has(edge.sourceNodeId) &&
                      pathNodeIds.has(edge.targetNodeId));
                  const x1 = from.x + 150;
                  const y1 = from.y + 18;
                  const x2 = to.x;
                  const y2 = to.y + 18;
                  const midX = (x1 + x2) / 2;
                  return (
                    <path
                      key={edge.id}
                      d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={active ? "#0284c7" : "#cbd5e1"}
                      strokeWidth={active ? 2 : 1}
                      strokeDasharray={edge.origin === "ai_suggestion" ? "5 3" : undefined}
                      markerEnd={active ? "url(#arrow-active)" : "url(#arrow)"}
                    />
                  );
                })}
                {graph.nodes.map((node) => {
                  const pos = layout.get(node.id);
                  if (!pos) return null;
                  const color = NODE_COLORS[node.nodeType] ?? "#64748b";
                  const isSelected = node.id === selectedId;
                  const inPath = pathNodeIds.has(node.id);
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={() => setSelectedId(node.id)}
                      style={{ cursor: "pointer" }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${titleCase(node.nodeType)} node: ${node.label}`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") setSelectedId(node.id);
                      }}
                    >
                      <rect
                        width={150}
                        height={36}
                        rx={7}
                        fill="#ffffff"
                        stroke={isSelected ? "#0284c7" : inPath ? "#0284c7" : color}
                        strokeWidth={isSelected || inPath ? 2.5 : 1.5}
                      />
                      <rect width={6} height={36} rx={3} fill={color} />
                      <text x={13} y={14} fontSize={8} fill="#64748b" fontWeight={600}>
                        {titleCase(node.nodeType)}
                        {node.origin === "ai_suggestion" ? " · AI" : ""}
                      </text>
                      <text x={13} y={26} fontSize={9.5} fill="#0f172a">
                        {node.label.length > 24 ? `${node.label.slice(0, 23)}…` : node.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Dashed edges are AI-suggested relationships (pending human review). Solid edges are human records.
            </p>
          </div>
        ) : null}
      </Card>

      {selectedNode ? (
        <Card
          title={`Selected node: ${selectedNode.label}`}
          actions={
            <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
              Clear selection
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{titleCase(selectedNode.nodeType)}</Badge>
            <OriginBadge origin={selectedNode.origin} />
            <ApprovalBadge origin={selectedNode.origin} approvalStatus={selectedNode.approvalStatus} />
            {selectedNode.refTable ? (
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                Source record: {selectedNode.refTable} {selectedNode.refId ? `(${selectedNode.refId.slice(0, 8)}…)` : ""}
              </span>
            ) : null}
          </div>
          {selectedNode.description ? (
            <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">{selectedNode.description}</p>
          ) : null}
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Created {formatDateTime(selectedNode.createdAt)}
            {selectedNode.approvedAt ? ` · approved ${formatDateTime(selectedNode.approvedAt)}` : ""}
          </p>
          <h3 className="mt-3 text-sm font-semibold">Connected relationships</h3>
          {connectedEdges.length === 0 ? (
            <Empty>No edges connect to this node yet.</Empty>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {connectedEdges.map((edge) => {
                const otherId = edge.sourceNodeId === selectedNode.id ? edge.targetNodeId : edge.sourceNodeId;
                const other = graph?.nodes.find((n) => n.id === otherId);
                return (
                  <li key={edge.id}>
                    <Badge tone={edge.origin === "ai_suggestion" ? "ai" : "neutral"}>{titleCase(edge.edgeType)}</Badge>{" "}
                    {edge.sourceNodeId === selectedNode.id ? "→ " : "← "}
                    <button
                      type="button"
                      className="text-sky-700 underline dark:text-sky-300"
                      onClick={() => setSelectedId(otherId)}
                    >
                      {other?.label ?? otherId.slice(0, 8)}
                    </button>{" "}
                    <span className="text-xs text-neutral-500">({titleCase(other?.nodeType ?? "")})</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      {graph && graph.nodes.length > 1 ? (
        <Card
          title="Trace a path"
          subtitle="Shortest directed path between two nodes (for example from a final concept back to the original idea version)."
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Select aria-label="Path from node" value={pathFrom} onChange={(e) => setPathFrom(e.target.value)}>
              <option value="">From node…</option>
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  [{titleCase(n.nodeType)}] {n.label.slice(0, 40)}
                </option>
              ))}
            </Select>
            <Select aria-label="Path to node" value={pathTo} onChange={(e) => setPathTo(e.target.value)}>
              <option value="">To node…</option>
              {graph.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  [{titleCase(n.nodeType)}] {n.label.slice(0, 40)}
                </option>
              ))}
            </Select>
            <Button size="sm" disabled={pathBusy || !pathFrom || !pathTo} onClick={() => void findPath(pathFrom, pathTo)}>
              {pathBusy ? "Tracing…" : "Find path"}
            </Button>
          </div>
          {pathResult ? (
            pathResult.found ? (
              <div className="mt-3 text-sm">
                <p className="font-medium">Path found:</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5">
                  {pathResult.nodes.map((n, i) => (
                    <li key={n.id}>
                      <span className="font-medium">{n.label}</span>{" "}
                      <span className="text-xs text-neutral-500">({titleCase(n.nodeType)})</span>
                      {i < pathResult.edges.length ? (
                        <div className="text-xs text-neutral-500">↓ {titleCase(pathResult.edges[i]!.edgeType)}</div>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <Alert tone="warning">
                {pathResult.truncated
                  ? "No path was found in the returned graph, but the project graph exceeded the node/edge ceiling — the result is not conclusive."
                  : "No directed path exists from the first node to the second."}
              </Alert>
            )
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

