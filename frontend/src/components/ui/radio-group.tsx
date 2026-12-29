"use client";

import { useId } from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { Check, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type RadioGroupProps = React.ComponentProps<typeof RadioGroupPrimitive.Root>;

/** Radio group root. Arrow keys move between options (handled by Radix). */
export function RadioGroup({ className, orientation = "vertical", ...props }: RadioGroupProps) {
  return (
    <RadioGroupPrimitive.Root
      orientation={orientation}
      className={cn(orientation === "horizontal" ? "flex flex-wrap gap-3" : "flex flex-col gap-1", className)}
      {...props}
    />
  );
}

export type RadioGroupItemProps = React.ComponentProps<typeof RadioGroupPrimitive.Item>;

/** 18px radio circle: outline while unselected, brand ring with a filled dot when selected. */
export function RadioGroupItem({ className, ...props }: RadioGroupItemProps) {
  return (
    <RadioGroupPrimitive.Item
      className={cn(
        "group inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-border-control bg-surface shadow-xs",
        "transition-[background-color,border-color,color] duration-150 ease-out",
        "hover:border-fg-secondary",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "data-[state=checked]:border-brand-solid",
        "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger",
        "disabled:cursor-not-allowed disabled:border-border disabled:bg-sunken",
        "disabled:data-[state=checked]:border-border",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <span aria-hidden className="size-2 rounded-full bg-brand-solid group-data-[disabled]:bg-fg-muted" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
}

export interface RadioFieldProps {
  /** Value passed to the surrounding RadioGroup. */
  value: string;
  /** Label next to the radio. Clicking anywhere on the row selects the option. */
  label: React.ReactNode;
  /** Supporting text under the label. */
  description?: React.ReactNode;
  disabled?: boolean;
  /** Id shared by the radio and the label. Defaults to a generated id. */
  id?: string;
  className?: string;
}

/** Radio item with a label and optional description; the whole row is the click target. */
export function RadioField({ value, label, description, disabled = false, id, className }: RadioFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const labelId = `${fieldId}-label`;
  const descriptionId = description ? `${fieldId}-description` : undefined;

  return (
    <label
      htmlFor={fieldId}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-sm py-1 pointer-coarse:min-h-11 pointer-coarse:py-3",
        disabled && "cursor-not-allowed",
        className,
      )}
    >
      <RadioGroupItem
        value={value}
        id={fieldId}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        className="mt-0.5"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={labelId} className={cn("text-body font-medium text-fg", disabled && "text-fg-muted")}>
          {label}
        </span>
        {description ? (
          <span id={descriptionId} className={cn("text-small text-fg-secondary", disabled && "text-fg-muted")}>
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export type RadioCardGroupProps = React.ComponentProps<typeof RadioGroupPrimitive.Root>;

/**
 * Grid for RadioCards (two columns from sm up; pass `sm:grid-cols-1` to force one column).
 * Arrow keys move between cards (handled by Radix).
 */
export function RadioCardGroup({ className, ...props }: RadioCardGroupProps) {
  return <RadioGroupPrimitive.Root className={cn("grid gap-3 sm:grid-cols-2", className)} {...props} />;
}

export interface RadioCardProps extends Omit<React.ComponentProps<typeof RadioGroupPrimitive.Item>, "children" | "title"> {
  value: string;
  /** Card heading. */
  title: string;
  /** Supporting copy under the heading. */
  description?: React.ReactNode;
  /** Optional icon shown in a brand tile at the top-left. */
  icon?: LucideIcon;
}

/** Selectable option card: whole card is the radio; the selected card gets brand border, tint and a check marker. */
export function RadioCard({ value, title, description, icon: Icon, disabled = false, className, ...props }: RadioCardProps) {
  return (
    <RadioGroupPrimitive.Item
      value={value}
      disabled={disabled}
      className={cn(
        "group relative flex h-full w-full flex-col gap-3 rounded-md border border-border bg-surface p-4 text-left text-fg shadow-xs",
        "transition-[background-color,border-color] duration-150 ease-out",
        "hover:border-border-strong",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "data-[state=checked]:border-brand data-[state=checked]:bg-brand-subtle data-[state=checked]:hover:border-brand",
        "disabled:cursor-not-allowed disabled:border-border disabled:bg-sunken disabled:shadow-none disabled:hover:border-border",
        "disabled:data-[state=checked]:border-border disabled:data-[state=checked]:bg-sunken",
        className,
      )}
      {...props}
    >
      <span className="flex w-full items-start justify-between gap-3">
        {Icon ? (
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-brand-subtle text-brand transition-colors duration-150 group-data-[state=checked]:bg-surface group-data-[disabled]:bg-sunken group-data-[disabled]:text-fg-muted"
          >
            <Icon className="size-5" />
          </span>
        ) : (
          <span aria-hidden className="block size-10" />
        )}
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border-control bg-surface text-on-brand transition-colors duration-150 group-data-[state=checked]:border-brand-solid group-data-[state=checked]:bg-brand-solid group-data-[disabled]:border-border group-data-[disabled]:bg-sunken group-data-[disabled]:text-fg-muted group-data-[state=checked]:group-data-[disabled]:border-border group-data-[state=checked]:group-data-[disabled]:bg-sunken"
        >
          <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
            <Check className="size-3.5" />
          </RadioGroupPrimitive.Indicator>
        </span>
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-h4 text-fg group-data-[disabled]:text-fg-muted">{title}</span>
        {description ? (
          <span className="text-small text-fg-secondary group-data-[disabled]:text-fg-muted">{description}</span>
        ) : null}
      </span>
    </RadioGroupPrimitive.Item>
  );
}
