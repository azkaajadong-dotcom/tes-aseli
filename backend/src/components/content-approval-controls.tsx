"use client";

import { useState } from "react";
import { Alert, Badge, Button, Field, Textarea } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { formatDateTime } from "@/lib/ui/format";

interface ApprovalView {
  id: string;
  reviewerId: string | null;
  decision: string;
  rationale: string;
  createdAt: string;
}

/**
 * Explicit human approval controls for AI-suggested content (concept or
 * extracted element). Shows the current approval state, lets an editor
 * approve/reject with a required rationale, and loads the append-only
 * decision history. Human-created content shows nothing (no approval needed).
 */
export function ContentApprovalControls({
  entityType,
  entityId,
  origin,
  approvedBy,
  approvedAt,
  canEdit,
  onChanged,
}: {
  entityType: "concept" | "extracted_element";
  entityId: string;
  origin: string;
  approvedBy: string | null;
  approvedAt: string | null;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const path = entityType === "concept" ? `/api/concepts/${entityId}/reviews` : `/api/elements/${entityId}/reviews`;
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ApprovalView[] | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  if (origin !== "ai_suggestion") return null;

  const approved = Boolean(approvedBy);

  async function submit(decision: "approved" | "rejected") {
    if (!rationale.trim()) {
      setError("A rationale is required for an approval decision.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(path, { method: "POST", body: { decision, rationale: rationale.trim() } });
      setRationale("");
      onChanged?.();
      if (showHistory) await loadHistory();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function loadHistory() {
    try {
      const result = await apiFetch<ApprovalView[]>(`${path}?pageSize=50&order=desc`);
      setHistory(result.data);
    } catch {
      setHistory([]);
    }
  }

  return (
    <div className="mt-2 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {approved ? (
            <Badge tone="success">Approved by a human</Badge>
          ) : (
            <Badge tone="warning">Pending human approval</Badge>
          )}
          {approvedAt ? (
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {formatDateTime(approvedAt)}
            </span>
          ) : null}
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            const next = !showHistory;
            setShowHistory(next);
            if (next) void loadHistory();
          }}
        >
          {showHistory ? "Hide decision history" : "Decision history"}
        </Button>
      </div>

      {canEdit ? (
        <div className="mt-2 space-y-2">
          <Field label="Approval rationale (required)" htmlFor={`approval-rationale-${entityId}`}>
            <Textarea
              id={`approval-rationale-${entityId}`}
              value={rationale}
              maxLength={5000}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Why do you approve or reject this AI suggestion?"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || rationale.trim().length === 0} onClick={() => void submit("approved")}>
              Approve (human decision)
            </Button>
            <Button size="sm" variant="ghost" disabled={busy || rationale.trim().length === 0} onClick={() => void submit("rejected")}>
              Reject
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Only editors can approve or reject AI-suggested content.
        </p>
      )}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {showHistory ? (
        <div className="mt-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Decision history (append-only)</h4>
          {history === null ? (
            <p className="text-xs text-neutral-500">Loading…</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">No approval decisions yet.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {history.map((h) => (
                <li key={h.id}>
                  <Badge tone={h.decision === "approved" ? "success" : h.decision === "rejected" ? "danger" : "warning"}>
                    {h.decision}
                  </Badge>{" "}
                  {h.rationale}{" "}
                  <span className="text-xs text-neutral-500">{formatDateTime(h.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
