"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type TabsVariant = "underline" | "pill";

/**
 * List styles for Tabs and for route-based link tabs:
 * `<nav className={tabsListVariants({ variant: "pill" })}>` + links using `tabsTriggerVariants`.
 */
export const tabsListVariants = cva("", {
  variants: {
    variant: {
      /** Flat row on a bottom hairline; scrolls horizontally, scrollbar hidden. */
      underline: [
        "flex gap-6 overflow-x-auto border-b border-border",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      ],
      /** Sunken pill track; active trigger lifts out with bg-surface. */
      pill: "inline-flex gap-1 rounded-sm bg-sunken p-1",
    },
  },
  defaultVariants: { variant: "underline" },
});

/**
 * Trigger styles. Supports Radix's `data-state="active"` and a plain
 * `aria-current="page"` (for router <Link> tabs), so the same look works
 * for stateful tabs and URL-driven tabs.
 */
export const tabsTriggerVariants = cva(
  [
    "relative inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap",
    "transition-[color,background-color,box-shadow] duration-150 ease-out",
    "focus-visible:outline-2 focus-visible:outline-ring",
    "disabled:pointer-events-none disabled:text-fg-muted",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        underline: [
          "h-11 text-body font-medium text-fg-secondary hover:text-fg",
          // Inset ring: the list scrolls horizontally, which would clip an outer outline.
          "focus-visible:outline-offset-[-2px]",
          "data-[state=active]:text-fg aria-[current=page]:text-fg",
          // 2px brand indicator sitting on the list's bottom hairline.
          "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-center after:scale-x-0 after:rounded-full after:bg-brand after:transition-transform after:duration-150 after:ease-out",
          "data-[state=active]:after:scale-x-100 aria-[current=page]:after:scale-x-100",
        ],
        pill: [
          "h-8 rounded-xs px-3 text-small font-semibold text-fg-secondary hover:text-fg pointer-coarse:min-h-11",
          "focus-visible:outline-offset-2",
          "data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-xs",
          "aria-[current=page]:bg-surface aria-[current=page]:text-fg aria-[current=page]:shadow-xs",
        ],
      },
    },
    defaultVariants: { variant: "underline" },
  },
);

const TabsVariantContext = React.createContext<TabsVariant>("underline");

export const Tabs = TabsPrimitive.Root;

export interface TabsListProps
  extends React.ComponentProps<typeof TabsPrimitive.List>,
    VariantProps<typeof tabsListVariants> {}

/** Tab list. Sets the variant inherited by every TabsTrigger inside it. */
export function TabsList({ variant, className, ...props }: TabsListProps) {
  const resolved = variant ?? "underline";
  return (
    <TabsVariantContext.Provider value={resolved}>
      <TabsPrimitive.List className={cn(tabsListVariants({ variant: resolved }), className)} {...props} />
    </TabsVariantContext.Provider>
  );
}

export interface TabsTriggerProps
  extends Omit<React.ComponentProps<typeof TabsPrimitive.Trigger>, "className"> {
  /** Optional 16px leading icon. */
  icon?: LucideIcon;
  /** Small tabular count shown after the label (e.g. number of items in the tab). */
  count?: number;
  /** Overrides the variant inherited from TabsList (useful outside a TabsList). */
  variant?: TabsVariant;
  className?: string;
}

/** Tab button with optional icon and count. */
export function TabsTrigger({ icon: Icon, count, variant, className, children, ...props }: TabsTriggerProps) {
  const inherited = React.useContext(TabsVariantContext);
  return (
    <TabsPrimitive.Trigger
      className={cn(tabsTriggerVariants({ variant: variant ?? inherited }), className)}
      {...props}
    >
      {Icon ? <Icon aria-hidden className="size-4" /> : null}
      {children}
      {typeof count === "number" ? (
        <span className="tabular text-caption font-medium text-fg-secondary">{count}</span>
      ) : null}
    </TabsPrimitive.Trigger>
  );
}

export type TabsContentProps = React.ComponentProps<typeof TabsPrimitive.Content>;

/** Panel for the active tab. */
export function TabsContent({ className, ...props }: TabsContentProps) {
  return (
    <TabsPrimitive.Content
      className={cn("mt-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", className)}
      {...props}
    />
  );
}
