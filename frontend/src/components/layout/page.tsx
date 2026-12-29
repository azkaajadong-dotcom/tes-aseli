import { cn } from "@/lib/utils";

/** Standard page width + responsive padding (16 / 24 / 32). */
export function PageContainer({
  children,
  className,
  width = "default",
}: {
  children: React.ReactNode;
  className?: string;
  /** "default" 1400px, "narrow" 960px for forms/documents, "full" for canvases. */
  width?: "default" | "narrow" | "full";
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 py-6 md:px-6 md:py-8 lg:px-8",
        width === "default" && "max-w-[1400px]",
        width === "narrow" && "max-w-[960px]",
        width === "full" && "max-w-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons on the right (wrap below the title on mobile). */
  actions?: React.ReactNode;
  /** Small row above the title, e.g. <Breadcrumbs>. Never an uppercase eyebrow label. */
  above?: React.ReactNode;
  /** Badges / meta shown next to the title. */
  meta?: React.ReactNode;
  className?: string;
  /** Use "h2" when the page already has an h1 (e.g. inside a project workspace). */
  as?: "h1" | "h2";
}

export function PageHeader({ title, description, actions, above, meta, className, as = "h1" }: PageHeaderProps) {
  const Heading = as;
  return (
    <header className={cn("mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between", className)}>
      <div className="min-w-0 space-y-2">
        {above}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Heading className={cn(as === "h1" ? "text-h2 md:text-h1" : "text-h3 md:text-h2", "text-fg")}>{title}</Heading>
          {meta}
        </div>
        {description ? <p className="max-w-[68ch] text-body text-fg-secondary">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A titled region inside a page. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  id,
  headingLevel = "h2",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <section aria-labelledby={id ? `${id}-title` : undefined} className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Heading id={id ? `${id}-title` : undefined} className={headingLevel === "h2" ? "text-h3 text-fg" : "text-h4 text-fg"}>
            {title}
          </Heading>
          {description ? <p className="text-small text-fg-secondary">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
