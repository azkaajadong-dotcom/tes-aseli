"use client";

import * as React from "react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Radix Accordion root — pass `type="single"` (+ `collapsible`) or `type="multiple"`. */
export const Accordion = AccordionPrimitive.Root;

export type AccordionItemProps = React.ComponentProps<typeof AccordionPrimitive.Item>;

/** One accordion section, separated by a bottom hairline. */
export function AccordionItem({ className, ...props }: AccordionItemProps) {
  return <AccordionPrimitive.Item className={cn("border-b border-border", className)} {...props} />;
}

export type AccordionTriggerProps = React.ComponentProps<typeof AccordionPrimitive.Trigger>;

/**
 * Section heading button rendered inside a heading element (Radix Header → h3).
 * The chevron rotates 180° while the section is open.
 */
export function AccordionTrigger({ className, children, ...props }: AccordionTriggerProps) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        className={cn(
          "group flex w-full items-center justify-between gap-4 rounded-xs py-4 text-left text-body font-semibold text-fg",
          "transition-[color] duration-150 ease-out hover:text-brand",
          // Inset ring so the full-width row never shifts its neighbours' hairlines.
          "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
          "disabled:pointer-events-none disabled:text-fg-muted",
          className,
        )}
        {...props}
      >
        <span className="min-w-0">{children}</span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-fg-secondary transition-transform duration-200 ease-out group-data-[state=open]:rotate-180"
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

export type AccordionContentProps = React.ComponentProps<typeof AccordionPrimitive.Content>;

/** Collapsible panel body; inner text keeps a readable 68ch measure. */
export function AccordionContent({ className, children, ...props }: AccordionContentProps) {
  return (
    <AccordionPrimitive.Content
      className={cn(
        "overflow-hidden data-[state=open]:animate-accordion-down data-[state=closed]:animate-accordion-up",
        className,
      )}
      {...props}
    >
      <div className="max-w-[68ch] pb-4 text-body text-fg-secondary">{children}</div>
    </AccordionPrimitive.Content>
  );
}
