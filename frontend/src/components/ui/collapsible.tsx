"use client";

import * as React from "react";
import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/** Radix Collapsible root. Controlled with `open` / `onOpenChange` or uncontrolled with `defaultOpen`. */
export const Collapsible = CollapsiblePrimitive.Root;

/** Toggle element for a collapsible region (renders a button, or wraps a child with asChild). */
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;

export type CollapsibleContentProps = React.ComponentProps<typeof CollapsiblePrimitive.Content>;

/** Region that animates its height open and closed. */
export function CollapsibleContent({ className, ...props }: CollapsibleContentProps) {
  return (
    <CollapsiblePrimitive.Content
      className={cn(
        "overflow-hidden data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up",
        className,
      )}
      {...props}
    />
  );
}
