import * as React from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const cardVariants = cva(["relative rounded-lg"], {
  variants: {
    tone: {
      /** Standard surface card with a hairline outline and shadow-xs. */
      default: "border border-border bg-surface shadow-xs",
      /** Recessed card on a sunken well (no shadow). */
      subtle: "border border-border bg-sunken",
      /** AI-proposal provenance: dashed border-border-ai on bg-brand-subtle. */
      ai: "border border-dashed border-border-ai bg-brand-subtle",
    },
    padding: {
      none: "",
      sm: "p-4",
      md: "p-5",
      lg: "p-6",
    },
    interactive: {
      true: [
        "transition-[border-color,box-shadow] duration-150 ease-out",
        "hover:border-border-strong hover:shadow-sm",
        // Ring the whole card when a stretched CardLink (or any control) inside it has focus.
        "focus-within:ring-2 focus-within:ring-ring",
      ],
    },
  },
  defaultVariants: { tone: "default", padding: "md" },
});

export type CardElement = "div" | "article" | "section" | "li";

export interface CardProps extends React.HTMLAttributes<HTMLElement>, VariantProps<typeof cardVariants> {
  /** Element to render. Default "div". Use "article" for standalone content, "li" inside a list. */
  as?: CardElement;
  /**
   * Adds hover border/shadow and a focus-within ring. Pair with CardLink for
   * fully clickable cards, or with a click handler on the card itself.
   */
  interactive?: boolean;
  /** Inner padding: none · sm 16px · md 20px (default) · lg 24px. */
  padding?: VariantProps<typeof cardVariants>["padding"];
  /** default · subtle (sunken) · ai (dashed AI-proposal provenance look). */
  tone?: VariantProps<typeof cardVariants>["tone"];
  className?: string;
}

/**
 * Rounded content card (16px radius). Stays position:relative so a stretched
 * CardLink can cover it.
 */
export function Card({ as = "div", interactive, padding, tone, className, ...props }: CardProps) {
  const Comp: React.ElementType = as;
  return <Comp className={cn(cardVariants({ tone, padding, interactive: interactive || undefined }), className)} {...props} />;
}

export type CardHeaderProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Top row of a card: title block on the left, an optional action on the right.
 * Wrap CardTitle + CardDescription in one element so they stack instead of
 * sitting side by side in the flex row. Has a 16px bottom margin.
 */
export function CardHeader({ className, ...props }: CardHeaderProps) {
  return <div className={cn("mb-4 flex items-start justify-between gap-3", className)} {...props} />;
}

export interface CardTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {
  /** Heading level. Default "h3". */
  as?: "h2" | "h3" | "h4";
}

/** Card heading, text-h4. Pick the level that keeps the page's heading order intact. */
export function CardTitle({ as = "h3", className, ...props }: CardTitleProps) {
  const Comp: React.ElementType = as;
  return <Comp className={cn("text-h4 text-fg", className)} {...props} />;
}

export type CardDescriptionProps = React.HTMLAttributes<HTMLParagraphElement>;

/** Supporting line under a card title, text-small text-fg-secondary. */
export function CardDescription({ className, ...props }: CardDescriptionProps) {
  return <p className={cn("mt-1 text-small text-fg-secondary", className)} {...props} />;
}

export type CardContentProps = React.HTMLAttributes<HTMLDivElement>;

/** Main body of a card. */
export function CardContent({ className, ...props }: CardContentProps) {
  return <div className={className} {...props} />;
}

export type CardFooterProps = React.HTMLAttributes<HTMLDivElement>;

/** Footer action row separated from the body by a top border. */
export function CardFooter({ className, ...props }: CardFooterProps) {
  return <div className={cn("mt-4 flex items-center gap-2 border-t border-border pt-4", className)} {...props} />;
}

export type CardLinkProps = React.ComponentProps<typeof Link>;

/**
 * Next <Link> whose ::after stretches over the nearest positioned ancestor
 * (the Card) so the whole card is clickable without nesting interactive
 * elements. Place it on the title text; give any other control in the card
 * `relative z-10` so it stays clickable above the overlay.
 */
export function CardLink({ className, ...props }: CardLinkProps) {
  return <Link className={cn("after:absolute after:inset-0 after:content-['']", className)} {...props} />;
}
