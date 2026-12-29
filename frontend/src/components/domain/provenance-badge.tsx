import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { useMetaText } from "@/i18n/meta";
import { PROVENANCE, type ProvenanceKind } from "@/lib/meta";
import type { EvidenceBasis, Origin, Review } from "@/lib/store/types";
import { cn } from "@/lib/utils";

/** Maps stored origin + review state to the provenance vocabulary. */
export function provenanceOf(origin: Origin, review?: Pick<Review, "status">): ProvenanceKind {
  if (origin === "human") return "human";
  if (!review || review.status === "proposed") return "ai-proposal";
  return review.status === "accepted" ? "ai-accepted" : "ai-dismissed";
}

export function provenanceOfBasis(basis: EvidenceBasis): ProvenanceKind {
  return basis;
}

/**
 * The provenance mark. Dashed outline = not confirmed by a person.
 * Always icon + text, never color alone.
 */
export function ProvenanceBadge({
  kind,
  by,
  size = "sm",
  className,
}: {
  kind: ProvenanceKind;
  /** Name shown for accepted AI content: "Accepted by Nadia". */
  by?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const meta = PROVENANCE[kind];
  const t = useTranslations("Domain.provenance");
  const metaText = useMetaText();
  const label =
    kind === "ai-proposal"
      ? t("aiProposal")
      : kind === "ai-assumption"
        ? t("aiAssumption")
        : kind === "ai-accepted" && by
          ? t("acceptedBy", { name: by })
          : kind === "human" && by
            ? by
            : metaText.label("provenance", kind, meta.label);
  return (
    <Badge
      tone={meta.tone}
      size={size}
      icon={meta.icon}
      title={metaText.description("provenance", kind, meta.description)}
      className={cn(meta.dashed && "border border-dashed border-border-ai", className)}
    >
      {label}
    </Badge>
  );
}
