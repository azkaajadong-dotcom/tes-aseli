"use client";

import { Select as SelectPrimitive } from "radix-ui";
import { Check, ChevronDown, ChevronUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { inputBaseClasses, inputSizeClasses, type InputSize } from "./input";

/**
 * Root of a select. Compose it with the parts below, or use SimpleSelect for the common case.
 * To label a composed select with Field, put Field inside Select around SelectTrigger only
 * (Field injects id and aria-* into its direct child) and render SelectContent as its sibling:
 *
 *   <Select value={v} onValueChange={setV}>
 *     <Field label="Evidence type"><SelectTrigger><SelectValue /></SelectTrigger></Field>
 *     <SelectContent>…</SelectContent>
 *   </Select>
 */
export const Select = SelectPrimitive.Root;

export interface SelectTriggerProps extends React.ComponentProps<typeof SelectPrimitive.Trigger> {
  /** Control height: sm = 32px, md = 40px (44px minimum on coarse pointers). */
  size?: InputSize;
  /** Marks the trigger as invalid: sets aria-invalid and switches to the danger styles. */
  invalid?: boolean;
}

/** Button that shows the selected value and opens the listbox. */
export function SelectTrigger({
  size = "md",
  invalid = false,
  className,
  children,
  "aria-invalid": ariaInvalid,
  ...props
}: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger
      aria-invalid={invalid || ariaInvalid || undefined}
      className={cn(
        inputBaseClasses,
        inputSizeClasses[size],
        "group flex min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden py-0 text-left data-[state=open]:border-brand data-[placeholder]:text-fg-secondary disabled:data-[placeholder]:text-fg-muted",
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-fg-secondary transition-transform duration-150 ease-out group-data-[state=open]:rotate-180 group-disabled:text-fg-muted"
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export type SelectValueProps = React.ComponentProps<typeof SelectPrimitive.Value>;

/**
 * Shows the selected item's content, or `placeholder` while empty.
 * Radix marks the empty state with data-placeholder on the trigger, which
 * SelectTrigger styles in fg-secondary.
 */
export function SelectValue({ className, ...props }: SelectValueProps) {
  return <SelectPrimitive.Value className={cn("block min-w-0 flex-1 truncate text-left", className)} {...props} />;
}

export type SelectContentProps = React.ComponentProps<typeof SelectPrimitive.Content>;

/**
 * Portaled listbox. The outer popper element stays transparent so Radix keeps
 * its positioning transform (and Presence can detect the fade-out); the inner
 * panel carries the visual style and pops in on open.
 */
export function SelectContent({
  className,
  children,
  position = "popper",
  sideOffset = 4,
  ...props
}: SelectContentProps) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={sideOffset}
        className="group z-50 data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out"
        {...props}
      >
        <div
          className={cn(
            "glass-strong flex max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] flex-col overflow-hidden rounded-md p-1 text-fg",
            "origin-[var(--radix-select-content-transform-origin)] group-data-[state=open]:animate-pop-in",
            className,
          )}
        >
          <SelectPrimitive.ScrollUpButton className="flex shrink-0 cursor-default select-none items-center justify-center py-1 text-fg-secondary">
            <ChevronUp aria-hidden className="size-4" />
          </SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="min-h-0 flex-1">{children}</SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="flex shrink-0 cursor-default select-none items-center justify-center py-1 text-fg-secondary">
            <ChevronDown aria-hidden className="size-4" />
          </SelectPrimitive.ScrollDownButton>
        </div>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export interface SelectItemProps extends React.ComponentProps<typeof SelectPrimitive.Item> {
  /** Optional second line under the label. Kept out of the trigger and the option's accessible name. */
  description?: React.ReactNode;
}

/** One option in the listbox: label, optional description, check indicator when selected. */
export function SelectItem({ className, children, description, textValue, ...props }: SelectItemProps) {
  return (
    <SelectPrimitive.Item
      textValue={textValue ?? (description && typeof children === "string" ? children : undefined)}
      className={cn(
        "group relative flex min-h-9 cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-body text-fg",
        "data-[highlighted]:bg-hover-raised",
        "data-[state=checked]:font-medium",
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        "data-[disabled]:pointer-events-none data-[disabled]:text-fg-muted",
        "pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <SelectPrimitive.ItemText className="truncate">{children}</SelectPrimitive.ItemText>
        {description ? (
          <span className="text-caption font-normal text-fg-secondary group-data-[disabled]:text-fg-muted">
            {description}
          </span>
        ) : null}
      </div>
      <SelectPrimitive.ItemIndicator className="flex size-4 shrink-0 items-center justify-center text-brand">
        <Check aria-hidden className="size-4" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

export type SelectGroupProps = React.ComponentProps<typeof SelectPrimitive.Group>;

/** Groups related options; label it with SelectLabel. */
export function SelectGroup({ className, ...props }: SelectGroupProps) {
  return <SelectPrimitive.Group className={cn("flex flex-col", className)} {...props} />;
}

export type SelectLabelProps = React.ComponentProps<typeof SelectPrimitive.Label>;

/** Caption above a SelectGroup. */
export function SelectLabel({ className, ...props }: SelectLabelProps) {
  return (
    <SelectPrimitive.Label className={cn("px-2 py-1.5 text-caption font-semibold text-fg-secondary", className)} {...props} />
  );
}

export type SelectSeparatorProps = React.ComponentProps<typeof SelectPrimitive.Separator>;

/** Hairline divider between option groups. */
export function SelectSeparator({ className, ...props }: SelectSeparatorProps) {
  return <SelectPrimitive.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />;
}

export interface SimpleSelectOption {
  value: string;
  label: string;
  /** Optional second line shown in the list only. */
  description?: string;
  /** Optional leading icon; also shown in the trigger once selected. */
  icon?: LucideIcon;
  disabled?: boolean;
}

export interface SimpleSelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: SimpleSelectOption[];
  placeholder?: string;
  id?: string;
  /** Enables form submission through Radix's hidden native select. */
  name?: string;
  disabled?: boolean;
  invalid?: boolean;
  size?: InputSize;
  "aria-label"?: string;
  "aria-describedby"?: string;
  /** Set by Field when validation fails; also switches the trigger to the danger styles. */
  "aria-invalid"?: boolean | "false" | "true";
  /** Set by Field when the select is required; forwarded to Radix's `required` (aria-required on the trigger). */
  "aria-required"?: boolean | "false" | "true";
  /** Applied to the trigger (e.g. width utilities). */
  className?: string;
}

/** Data-driven select: pass options and get a complete, accessible select control. Works inside Field. */
export function SimpleSelect({
  value,
  defaultValue,
  onValueChange,
  options,
  placeholder,
  id,
  name,
  disabled = false,
  invalid = false,
  size,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
  className,
}: SimpleSelectProps) {
  const isInvalid = invalid || ariaInvalid === true || ariaInvalid === "true";
  const isRequired = ariaRequired === true || ariaRequired === "true";

  return (
    <Select
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      name={name}
      disabled={disabled}
      required={isRequired || undefined}
    >
      <SelectTrigger
        id={id}
        size={size}
        invalid={isInvalid}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        className={className}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => {
          const OptionIcon = option.icon;
          return (
            <SelectItem
              key={option.value}
              value={option.value}
              textValue={option.label}
              description={option.description}
              disabled={option.disabled}
            >
              <span className="flex min-w-0 items-center gap-2">
                {OptionIcon ? (
                  <OptionIcon aria-hidden className="size-4 shrink-0 text-fg-secondary group-disabled:text-fg-muted" />
                ) : null}
                <span className="truncate">{option.label}</span>
              </span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
