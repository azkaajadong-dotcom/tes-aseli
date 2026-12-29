import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  /** Lucide icon shown in the brand tile. */
  icon: LucideIcon;
  /** Short heading naming what is empty. */
  title: string;
  /** One or two sentences that teach the next step. */
  description?: React.ReactNode;
  /** Primary action, e.g. a Button. */
  action?: React.ReactNode;
  /** Secondary action, e.g. a ghost Button or link. */
  secondaryAction?: React.ReactNode;
  size?: "sm" | "md" | "lg";
  align?: "center" | "start";
  className?: string;
}

const sizes = {
  sm: {
    root: "gap-3 p-4",
    tile: "size-8 rounded-md",
    icon: "size-4",
    title: "text-body font-semibold",
    description: "text-small",
    actions: "mt-1",
    text: "gap-1",
  },
  md: {
    root: "gap-3 p-6",
    tile: "size-10 rounded-md",
    icon: "size-5",
    title: "text-h4",
    description: "text-body",
    actions: "mt-1",
    text: "gap-1.5",
  },
  lg: {
    root: "gap-4 p-8",
    tile: "size-12 rounded-lg",
    icon: "size-6",
    title: "text-h3",
    description: "text-body",
    actions: "mt-2",
    text: "gap-1.5",
  },
} as const;

/** Empty placeholder that explains the situation and points to the next step. No clip-art. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  size = "md",
  align = "center",
  className,
}: EmptyStateProps) {
  const styles = sizes[size];
  const centered = align === "center";

  return (
    <div
      className={cn(
        "flex w-full flex-col",
        styles.root,
        centered ? "items-center text-center" : "items-start text-left",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn("flex shrink-0 items-center justify-center border border-border bg-brand-subtle text-brand", styles.tile)}
      >
        <Icon className={styles.icon} />
      </span>
      <div className={cn("flex flex-col", styles.text, centered && "items-center")}>
        <p className={cn(styles.title, "text-fg")}>{title}</p>
        {description ? (
          <div className={cn("max-w-[46ch] text-fg-secondary", styles.description, centered && "mx-auto")}>
            {description}
          </div>
        ) : null}
      </div>
      {action || secondaryAction ? (
        <div className={cn("flex flex-wrap items-center gap-2", centered ? "justify-center" : "justify-start", styles.actions)}>
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
