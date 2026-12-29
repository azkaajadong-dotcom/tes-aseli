import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SectionProps {
  id: string;
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}

/** Top-level style guide section with a text-h2 heading and a 68ch intro. */
export function Section({ id, title, intro, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16 pt-4">
      <div className="mb-6">
        <h2 id={`${id}-title`} className="text-h2 text-fg">
          {title}
        </h2>
        {intro ? <div className="mt-2 max-w-[68ch] text-body text-fg-secondary">{intro}</div> : null}
      </div>
      {children}
    </section>
  );
}

export interface SubSectionProps {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** h3 group inside a section (used by Components for Actions, Forms, Overlays, …). */
export function SubSection({ id, title, description, children, className }: SubSectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-16", className)}>
      <div className="mb-4">
        <h3 id={`${id}-title`} className="text-h3 text-fg">
          {title}
        </h3>
        {description ? <p className="mt-1 max-w-[68ch] text-small text-fg-secondary">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export interface SpecimenProps {
  id: string;
  title: string;
  description?: ReactNode;
  /** Wrap the demo in the standard surface frame. Turn off for Card demos so cards are not nested. */
  frame?: boolean;
  children: ReactNode;
  className?: string;
}

/** One component specimen: h4 name, short usage line, and the live demo. */
export function Specimen({ id, title, description, frame = true, children, className }: SpecimenProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-16", className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 id={`${id}-title`} className="text-h4 text-fg">
          {title}
        </h4>
        {description ? <p className="text-small text-fg-secondary">{description}</p> : null}
      </div>
      {frame ? (
        <div className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">{children}</div>
      ) : (
        children
      )}
    </section>
  );
}

/** Small caption above or below a demo variant. */
export function StateLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("text-caption text-fg-secondary", className)}>{children}</span>;
}

/** Label + control row used to keep demo matrices tidy on wide screens. */
export function DemoRow({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4", className)}>
      <span className="shrink-0 text-caption font-semibold text-fg-secondary sm:w-24">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}
