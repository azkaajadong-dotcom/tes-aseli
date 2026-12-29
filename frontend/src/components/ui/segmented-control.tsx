"use client";

import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { cva } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip } from "./tooltip";

/** Item look shared by every segmented option; matches the Tabs pill style. */
const segmentedItemVariants = cva(
  [
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap",
    "rounded-full font-semibold text-fg-secondary transition-[color,background-color,box-shadow] duration-150 ease-out",
    "hover:text-fg",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "data-[state=on]:bg-surface data-[state=on]:text-fg data-[state=on]:shadow-xs",
    "group-data-[tone=glass]/seg:data-[state=on]:bg-brand-soft group-data-[tone=glass]/seg:data-[state=on]:text-brand-soft-fg group-data-[tone=glass]/seg:data-[state=on]:shadow-none group-data-[tone=glass]/seg:data-[state=on]:ring-1 group-data-[tone=glass]/seg:data-[state=on]:ring-brand/25",
    "pointer-coarse:min-h-11",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      size: {
        sm: "h-8 gap-1.5 px-3 text-small [&_svg]:size-4",
        md: "h-10 gap-2 px-4 text-body [&_svg]:size-4",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export interface SegmentedControlOption {
  value: string;
  label: string;
  icon?: LucideIcon;
  /** Render the icon only; the label stays as the option's aria-label and tooltip. */
  hideLabel?: boolean;
}

export interface SegmentedControlProps {
  /** Currently selected option value. */
  value: string;
  /** Called with the selected value. Clearing the selection (empty string) is ignored, so the control is never empty. */
  onValueChange: (value: string) => void;
  options: SegmentedControlOption[];
  /** Accessible name for the group (required). */
  "aria-label": string;
  /** sm: 32px tall, matches the Tabs pill list · md (default): 40px tall. */
  size?: "sm" | "md";
  /** "glass" puts the control on a Liquid Glass chip (floating bars, toolbars). */
  tone?: "default" | "glass";
  className?: string;
}

/**
 * Single-choice pill switcher built on Radix ToggleGroup (role="radiogroup").
 * Arrow keys move focus and select the focused option, as a radio group should;
 * clicking the active option never clears the selection. Looks like the Tabs pill list.
 */
export function SegmentedControl({
  value,
  onValueChange,
  options,
  "aria-label": ariaLabel,
  size = "md",
  tone = "default",
  className,
}: SegmentedControlProps) {
  return (
    // max-w-full + overflow-x-auto: on narrow screens the control scrolls inside itself instead of widening the page.
    <div data-tone={tone} className={cn("group/seg max-w-full overflow-x-auto rounded-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", tone === "glass" ? "glass-chip p-1" : "", className)}>
      <ToggleGroupPrimitive.Root
        type="single"
        value={value}
        onValueChange={(next) => {
          // Radix emits "" when the active option is clicked again — keep the current selection.
          if (next) onValueChange(next);
        }}
        onFocus={(event) => {
          // Radix's roving focus only moves focus on arrow keys; select on focus like a native radio group.
          const next = (event.target as HTMLElement).dataset.value;
          if (next && next !== value) onValueChange(next);
        }}
        aria-label={ariaLabel}
        className={cn("inline-flex w-max gap-1 rounded-full p-1", tone === "glass" ? "bg-transparent" : "bg-sunken")}
      >
        {options.map((option) => {
          const Icon = option.icon;
          const iconOnly = Boolean(option.hideLabel && Icon);
          const item = (
            <ToggleGroupPrimitive.Item
              value={option.value}
              data-value={option.value}
              aria-label={iconOnly ? option.label : undefined}
              className={segmentedItemVariants({ size })}
            >
              {Icon ? <Icon aria-hidden /> : null}
              {iconOnly ? null : <span>{option.label}</span>}
            </ToggleGroupPrimitive.Item>
          );

          return iconOnly ? (
            <Tooltip key={option.value} content={option.label}>
              {item}
            </Tooltip>
          ) : (
            <React.Fragment key={option.value}>{item}</React.Fragment>
          );
        })}
      </ToggleGroupPrimitive.Root>
    </div>
  );
}
