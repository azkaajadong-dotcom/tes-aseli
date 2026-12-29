"use client";

import { useTranslations } from "next-intl";
import { Check, Pencil, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReviewStatus } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { ProvenanceBadge } from "./provenance-badge";

export interface AIProposalProps {
  status?: ReviewStatus;
  /** Short line explaining what triggered the suggestion ("Your target users field is empty"). */
  basis?: React.ReactNode;
  /** Who reviewed it, for accepted/dismissed states. */
  reviewedBy?: string;
  onAccept?: () => void;
  onDismiss?: () => void;
  onEdit?: () => void;
  acceptLabel?: string;
  dismissLabel?: string;
  editLabel?: string;
  /** Disable review actions (e.g. the viewer role). */
  readOnly?: boolean;
  /** Extra actions rendered before Accept. */
  actions?: React.ReactNode;
  /** Right side of the header (trace id, etc.). */
  headerExtra?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * Container for anything the AI produced. Dashed while it is only a proposal;
 * solid once a person accepted it. Nothing here changes project content until
 * a person clicks Accept.
 */
export function AIProposal({
  status = "proposed",
  basis,
  reviewedBy,
  onAccept,
  onDismiss,
  onEdit,
  acceptLabel,
  dismissLabel,
  editLabel,
  readOnly,
  actions,
  headerExtra,
  className,
  children,
}: AIProposalProps) {
  const t = useTranslations("App.Domain.aiProposal");
  const proposed = status === "proposed";
  const resolvedAccept = acceptLabel ?? t("accept");
  const resolvedDismiss = dismissLabel ?? t("dismiss");
  const resolvedEdit = editLabel ?? t("editFirst");
  return (
    <div
      role="group"
      aria-label={proposed ? t("ariaAwaitingReview") : status === "accepted" ? t("ariaAccepted") : t("ariaDismissed")}
      className={cn(
        "rounded-md border p-4 transition-colors",
        proposed && "border-dashed border-border-ai bg-brand-subtle",
        status === "accepted" && "border-border bg-surface",
        status === "dismissed" && "border-border bg-sunken text-fg-secondary",
        className,
      )}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ProvenanceBadge kind={proposed ? "ai-proposal" : status === "accepted" ? "ai-accepted" : "ai-dismissed"} by={reviewedBy} />
        {basis ? <span className="text-caption text-fg-secondary">{basis}</span> : null}
        {headerExtra ? <span className="ml-auto flex items-center gap-2">{headerExtra}</span> : null}
      </div>
      <div className={cn("text-body", status === "dismissed" && "line-through decoration-fg-muted/60")}>{children}</div>
      {proposed && !readOnly && (onAccept || onDismiss || onEdit || actions) ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {actions}
          {onAccept ? (
            <Button size="sm" variant="soft" leadingIcon={Check} onClick={onAccept}>
              {resolvedAccept}
            </Button>
          ) : null}
          {onEdit ? (
            <Button size="sm" variant="ghost" leadingIcon={Pencil} onClick={onEdit}>
              {resolvedEdit}
            </Button>
          ) : null}
          {onDismiss ? (
            <Button size="sm" variant="ghost" leadingIcon={X} onClick={onDismiss}>
              {resolvedDismiss}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** One-line disclosure placed near AI controls. */
export function DemoAINote({ className }: { className?: string }) {
  const t = useTranslations("App.Domain.aiProposal");
  return (
    <p className={cn("flex items-start gap-1.5 text-caption text-fg-secondary", className)}>
      <Sparkles className="mt-px size-3.5 shrink-0 text-brand" aria-hidden />
      <span>{t("demoNote")}</span>
    </p>
  );
}
