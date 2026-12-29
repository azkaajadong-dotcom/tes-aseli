"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/** Root, trigger, anchor and close aliases over Radix Popover. */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export interface PopoverContentProps
  extends Omit<React.ComponentProps<typeof PopoverPrimitive.Content>, "className"> {
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  /** Gap between the trigger and the popover in px. Default 8. */
  sideOffset?: number;
  /** Minimum distance kept from the viewport edges in px. Default 8. */
  collisionPadding?: number;
  className?: string;
}

/**
 * Portalled popover panel. Pass `aria-label` (or include a heading) to name the
 * dialog for assistive tech — Radix moves focus into the panel when it opens.
 */
export function PopoverContent({
  align = "center",
  side = "bottom",
  sideOffset = 8,
  collisionPadding = 8,
  className,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          "z-50 w-80 max-w-[calc(100vw-2rem)] origin-[var(--radix-popover-content-transform-origin)] glass-strong rounded-md p-4 text-fg",
          "data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
