import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const base =
  "code-id inline-flex h-5 shrink-0 items-center rounded-xs border border-border bg-sunken px-1.5 text-caption font-medium tracking-tight text-fg-secondary";

/**
 * A traceable artifact id (REF-03, DEC-02…). With `projectId` it links to the
 * node in Creative Lineage — the core "follow the trace" interaction.
 */
export function TraceId({ id, projectId, className }: { id: string; projectId?: string; className?: string }) {
  const t = useTranslations("Domain.traceId");
  if (!projectId) return <span className={cn(base, className)}>{id}</span>;
  return (
    <Link
      href={`/projects/${projectId}/lineage?node=${encodeURIComponent(id)}`}
      className={cn(
        base,
        "transition-colors hover:border-border-ai hover:bg-selected hover:text-brand-soft-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      aria-label={t("openInLineage", { id })}
      title={t("openTitle")}
    >
      {id}
    </Link>
  );
}

const TRACE_PATTERN = /\b(?:IS|REF|EL|TR|C|DEC|T|EV|R|O)-\d{2,}\b/g;

/** Renders text, turning every trace id inside it into a <TraceId> link. */
export function TraceText({ text, projectId }: { text: string; projectId?: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TRACE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push(<TraceId key={`${match[0]}-${index}`} id={match[0]} projectId={projectId} className="mx-0.5 align-baseline" />);
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
