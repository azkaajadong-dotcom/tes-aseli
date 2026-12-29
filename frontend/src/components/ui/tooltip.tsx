"use client";

import * as React from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/**
 * App-wide tooltip delay provider. Already mounted in <Providers>
 * (delayDuration 250, skipDelayDuration 120) — do not nest another one.
 */
export const TooltipProvider = TooltipPrimitive.Provider;

export interface TooltipProps {
  /** Text or content shown inside the tooltip bubble. Empty content renders no tooltip. */
  content: React.ReactNode;
  /** Trigger element. Rendered with asChild, so it must accept a ref and spread props (Button, IconButton, links…). */
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  /** Delay in ms before the tooltip opens. Defaults to the app-wide provider value (250ms). */
  delayDuration?: number;
  /** Skip the tooltip entirely (e.g. when the trigger already shows the same visible label). */
  disabled?: boolean;
  /** Extra classes for the tooltip bubble. */
  className?: string;
}

/**
 * Hover/focus tooltip. Bubble matches the tooltip built into IconButton:
 * bg-fg, text-fg-inverse, text-caption, rounded-xs, shadow-md.
 */
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  delayDuration,
  disabled = false,
  className,
}: TooltipProps) {
  if (disabled || content == null || content === "") return children;

  return (
    <TooltipPrimitive.Root delayDuration={delayDuration}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            "z-50 max-w-64 rounded-xs bg-fg px-2 py-1 text-caption font-medium text-fg-inverse shadow-md",
            "data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in",
            className,
          )}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
