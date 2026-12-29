import * as React from "react";
import { cn } from "@/lib/utils";

export interface DescriptionListItem {
  term: React.ReactNode;
  description: React.ReactNode;
}

export interface DescriptionListProps {
  items: DescriptionListItem[];
  /**
   * stacked: term above value (default) ·
   * inline: term in the left 40%, value on the right ·
   * grid: stacked pairs in a responsive 2-column grid (2 columns once the list's container is ≥ 28rem wide).
   */
  layout?: "stacked" | "inline" | "grid";
  className?: string;
}

const termClasses = "text-small font-medium text-fg-secondary";
const descriptionClasses = "text-body text-fg";

/** Semantic <dl> for term/description pairs (metadata, settings summaries, record details). */
export function DescriptionList({ items, layout = "stacked", className }: DescriptionListProps) {
  if (layout === "inline") {
    return (
      <dl className={cn("grid grid-cols-5 gap-x-4 gap-y-3", className)}>
        {items.map((item, index) => (
          <React.Fragment key={index}>
            <dt className={cn(termClasses, "col-span-2")}>{item.term}</dt>
            <dd className={cn(descriptionClasses, "col-span-3 min-w-0 break-words")}>{item.description}</dd>
          </React.Fragment>
        ))}
      </dl>
    );
  }

  const pairs = items.map((item, index) => (
    <div key={index} className="min-w-0">
      <dt className={termClasses}>{item.term}</dt>
      <dd className={cn(descriptionClasses, "mt-1 break-words")}>{item.description}</dd>
    </div>
  ));

  if (layout === "grid") {
    return (
      <div className={cn("@container", className)}>
        <dl className="grid gap-x-8 gap-y-4 @md:grid-cols-2">{pairs}</dl>
      </div>
    );
  }

  return <dl className={cn("flex flex-col gap-4", className)}>{pairs}</dl>;
}
