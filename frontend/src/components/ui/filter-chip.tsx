"use client";

import * as React from "react";
import { Check } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FilterChipProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "onClick" | "children" | "aria-pressed"> {
  /** Whether the filter is active. Exposed as aria-pressed. */
  pressed: boolean;
  /** Called with the next pressed state when the chip is clicked. */
  onPressedChange: (pressed: boolean) => void;
  /** Leading 14px icon shown while unpressed. Replaced by a Check icon when pressed. */
  icon?: LucideIcon;
  /** Optional result count shown after the label. */
  count?: number;
  /** Chip label. */
  children: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Toggleable filter pill. Pressed state is never color-only: aria-pressed flips
 * and a Check icon replaces the optional leading icon.
 */
export function FilterChip({
  pressed,
  onPressedChange,
  icon: Icon,
  count,
  children,
  disabled = false,
  className,
  ...props
}: FilterChipProps) {
  const LeadingIcon = pressed ? Check : Icon;

  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "inline-flex h-8 shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-small font-medium",
        "transition-[background-color,border-color,color] duration-150 ease-out",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "pointer-coarse:min-h-11",
        "disabled:pointer-events-none disabled:border-border disabled:bg-sunken disabled:text-fg-muted",
        pressed
          ? "border-transparent bg-brand-soft text-brand-soft-fg hover:bg-brand-soft-hover"
          : "border-border-strong bg-surface text-fg-secondary hover:bg-hover hover:text-fg",
        className,
      )}
      {...props}
    >
      {LeadingIcon ? <LeadingIcon aria-hidden className="size-3.5 shrink-0" /> : null}
      <span>{children}</span>
      {typeof count === "number" ? <span className="tabular text-caption">{count}</span> : null}
    </button>
  );
}
