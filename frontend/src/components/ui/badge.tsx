import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xs text-caption font-semibold [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        neutral: "border border-border bg-sunken text-fg-secondary",
        brand: "bg-brand-soft text-brand-soft-fg",
        outline: "border border-border-strong text-fg-secondary",
        success: "border border-success-border bg-success-soft text-success",
        warning: "border border-warning-border bg-warning-soft text-warning",
        danger: "border border-danger-border bg-danger-soft text-danger",
        info: "border border-info-border bg-info-soft text-info",
        sky: "bg-tint-sky text-tint-sky-fg",
        lavender: "bg-tint-lavender text-tint-lavender-fg",
        mint: "bg-tint-mint text-tint-mint-fg",
        peach: "bg-tint-peach text-tint-peach-fg",
        pink: "bg-tint-pink text-tint-pink-fg",
      },
      size: {
        sm: "h-5 px-1.5",
        md: "h-6 px-2",
      },
    },
    defaultVariants: { tone: "neutral", size: "md" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;
export type BadgeSize = NonNullable<VariantProps<typeof badgeVariants>["size"]>;

export interface BadgeProps extends React.ComponentProps<"span">, VariantProps<typeof badgeVariants> {
  /** Optional leading Lucide icon (12px, decorative). */
  icon?: LucideIcon;
}

/** Compact status or category label. Status tones always pair an icon with text. */
export function Badge({ icon: Icon, tone, size, className, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone, size }), className)} {...props}>
      {Icon ? <Icon aria-hidden className="size-3" /> : null}
      {children}
    </span>
  );
}
