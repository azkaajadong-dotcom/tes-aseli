"use client";

import { Slot, Tooltip as TooltipPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

export const iconButtonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center rounded-sm transition-[background-color,border-color,color] duration-150 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "disabled:pointer-events-none disabled:text-fg-muted [&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        ghost: "text-fg-secondary hover:bg-hover hover:text-fg data-[state=open]:bg-hover data-[state=open]:text-fg",
        secondary: "border border-border-strong bg-surface text-fg shadow-xs hover:border-border-control hover:bg-hover",
        soft: "bg-brand-soft text-brand-soft-fg hover:bg-brand-soft-hover",
        primary: "bg-brand-solid text-on-brand shadow-xs hover:bg-brand-solid-hover",
        chrome: "text-fg-secondary hover:bg-hover-chrome hover:text-fg",
      },
      size: {
        sm: "size-8 [&_svg]:size-4 pointer-coarse:size-11",
        md: "size-10 [&_svg]:size-5 pointer-coarse:size-11",
        lg: "size-11 [&_svg]:size-5",
      },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">,
    VariantProps<typeof iconButtonVariants> {
  /** Required accessible name. Also shown as the tooltip. */
  label: string;
  icon: LucideIcon;
  /** Show the label as a tooltip on hover/focus (default true). */
  tooltip?: boolean;
  tooltipSide?: "top" | "right" | "bottom" | "left";
  loading?: boolean;
  /** Small count/state dot rendered top-right (e.g. unread notifications). */
  indicator?: React.ReactNode;
  asChild?: boolean;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  icon: Icon,
  tooltip = true,
  tooltipSide = "bottom",
  loading = false,
  indicator,
  variant,
  size,
  className,
  disabled,
  asChild,
  children,
  type,
  ...props
}: IconButtonProps) {
  const classes = cn(iconButtonVariants({ variant, size }), className);
  const content = (
    <>
      {loading ? <Spinner size="sm" /> : <Icon aria-hidden />}
      {indicator}
    </>
  );

  const button = asChild ? (
    <Slot.Root aria-label={label} className={classes} {...props}>
      {children}
    </Slot.Root>
  ) : (
    <button
      type={type ?? "button"}
      aria-label={label}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {content}
    </button>
  );

  if (!tooltip) return button;

  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{button}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={tooltipSide}
          sideOffset={6}
          className="z-50 max-w-64 rounded-xs bg-fg px-2 py-1 text-caption font-medium text-fg-inverse shadow-md data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in"
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
