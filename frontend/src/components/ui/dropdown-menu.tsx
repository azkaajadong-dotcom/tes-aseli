"use client";

import * as React from "react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { Check, ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Root, trigger, portal, group, sub and radio-group aliases over Radix DropdownMenu. */
export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownMenuPortal = DropdownMenuPrimitive.Portal;
export const DropdownMenuGroup = DropdownMenuPrimitive.Group;
export const DropdownMenuSub = DropdownMenuPrimitive.Sub;
export const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

/** Shared row look: 36px tall (44px on touch), highlight on hover/keyboard focus, muted when disabled. */
const menuItemClasses = [
  "group relative flex h-9 cursor-pointer select-none items-center gap-2 rounded-sm px-2 text-body text-fg outline-none",
  "transition-colors duration-100 ease-out pointer-coarse:min-h-11",
  "data-[highlighted]:bg-hover-raised",
  "data-[disabled]:pointer-events-none data-[disabled]:text-fg-muted",
].join(" ");

const menuPanelClasses = [
  "z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain",
  "origin-[var(--radix-dropdown-menu-content-transform-origin)] glass-strong rounded-md p-1 text-fg",
  "data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
].join(" ");

const indicatorSlotClasses = "pointer-events-none absolute left-2 flex size-4 items-center justify-center";

export interface DropdownMenuContentProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.Content>, "className"> {
  className?: string;
}

/** Portalled menu panel. Defaults: align start, sideOffset 6, collisionPadding 8. */
export function DropdownMenuContent({
  className,
  align = "start",
  sideOffset = 6,
  collisionPadding = 8,
  ...props
}: DropdownMenuContentProps) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(menuPanelClasses, className)}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

export interface DropdownMenuItemProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.Item>, "className" | "children"> {
  /** Leading 16px icon. */
  icon?: LucideIcon;
  /** Keyboard shortcut hint aligned to the right, e.g. "Ctrl K". Purely visual. */
  shortcut?: string;
  /** "danger" tints the item with the danger color (for destructive actions). */
  tone?: "default" | "danger";
  /** Indent the label to line up with items that have an icon. */
  inset?: boolean;
  className?: string;
  children?: React.ReactNode;
}

/** Single menu action row. */
export function DropdownMenuItem({
  icon: Icon,
  shortcut,
  tone = "default",
  inset = false,
  className,
  children,
  ...props
}: DropdownMenuItemProps) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(menuItemClasses, tone === "danger" && "text-danger", inset && "pl-8", className)}
      {...props}
    >
      {Icon ? (
        <Icon
          aria-hidden
          className={cn(
            "size-4 shrink-0 group-data-[disabled]:text-fg-muted",
            tone === "danger" ? "text-danger" : "text-fg-secondary",
          )}
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? (
        <span className="tabular ml-auto shrink-0 pl-3 text-caption text-fg-secondary group-data-[disabled]:text-fg-muted">
          {shortcut}
        </span>
      ) : null}
    </DropdownMenuPrimitive.Item>
  );
}

export interface DropdownMenuCheckboxItemProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>, "className" | "children"> {
  className?: string;
  children?: React.ReactNode;
}

/** Toggleable menu row with a leading check indicator. Controlled via `checked` + `onCheckedChange`. */
export function DropdownMenuCheckboxItem({ className, children, ...props }: DropdownMenuCheckboxItemProps) {
  return (
    <DropdownMenuPrimitive.CheckboxItem className={cn(menuItemClasses, "pl-8", className)} {...props}>
      <span className={indicatorSlotClasses}>
        <DropdownMenuPrimitive.ItemIndicator>
          <Check aria-hidden className="size-4" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </DropdownMenuPrimitive.CheckboxItem>
  );
}

export interface DropdownMenuRadioItemProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>, "className" | "children"> {
  className?: string;
  children?: React.ReactNode;
}

/** Single-choice menu row with a leading dot indicator. Use inside DropdownMenuRadioGroup. */
export function DropdownMenuRadioItem({ className, children, ...props }: DropdownMenuRadioItemProps) {
  return (
    <DropdownMenuPrimitive.RadioItem className={cn(menuItemClasses, "pl-8", className)} {...props}>
      <span className={indicatorSlotClasses}>
        <DropdownMenuPrimitive.ItemIndicator>
          <span aria-hidden className="block size-2 rounded-full bg-current" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </DropdownMenuPrimitive.RadioItem>
  );
}

export type DropdownMenuLabelProps = React.ComponentProps<typeof DropdownMenuPrimitive.Label>;

/** Small group heading inside a menu. */
export function DropdownMenuLabel({ className, ...props }: DropdownMenuLabelProps) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn("px-2 pt-2 pb-1 text-caption font-semibold text-fg-secondary", className)}
      {...props}
    />
  );
}

export type DropdownMenuSeparatorProps = React.ComponentProps<typeof DropdownMenuPrimitive.Separator>;

/** Hairline divider that spans edge to edge inside the menu padding. */
export function DropdownMenuSeparator({ className, ...props }: DropdownMenuSeparatorProps) {
  return <DropdownMenuPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />;
}

export interface DropdownMenuSubTriggerProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger>, "className" | "children"> {
  /** Leading 16px icon. */
  icon?: LucideIcon;
  /** Indent the label to line up with items that have an icon. */
  inset?: boolean;
  className?: string;
  children?: React.ReactNode;
}

/** Row that opens a nested submenu; shows a trailing chevron. */
export function DropdownMenuSubTrigger({
  icon: Icon,
  inset = false,
  className,
  children,
  ...props
}: DropdownMenuSubTriggerProps) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      className={cn(menuItemClasses, "data-[state=open]:bg-hover-raised", inset && "pl-8", className)}
      {...props}
    >
      {Icon ? (
        <Icon aria-hidden className="size-4 shrink-0 text-fg-secondary group-data-[disabled]:text-fg-muted" />
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <ChevronRight
        aria-hidden
        className="ml-auto size-4 shrink-0 text-fg-secondary group-data-[disabled]:text-fg-muted"
      />
    </DropdownMenuPrimitive.SubTrigger>
  );
}

export interface DropdownMenuSubContentProps
  extends Omit<React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>, "className"> {
  className?: string;
}

/** Portalled panel for a nested submenu. */
export function DropdownMenuSubContent({
  className,
  sideOffset = 6,
  collisionPadding = 8,
  ...props
}: DropdownMenuSubContentProps) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.SubContent
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(menuPanelClasses, className)}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}
