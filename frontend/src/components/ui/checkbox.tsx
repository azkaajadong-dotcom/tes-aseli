"use client";

import { useId } from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<React.ComponentProps<typeof CheckboxPrimitive.Root>, "className"> {
  /** Marks the checkbox as invalid: sets aria-invalid and uses the danger border while unchecked. */
  invalid?: boolean;
  className?: string;
}

/**
 * 18px checkbox supporting checked, unchecked and indeterminate states.
 * Pair it with CheckboxField (or a label) to give it a full-row click and touch target.
 */
export function Checkbox({ className, invalid = false, "aria-invalid": ariaInvalid, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root
      aria-invalid={invalid || ariaInvalid || undefined}
      className={cn(
        "inline-flex size-4.5 shrink-0 items-center justify-center rounded-xs border border-border-control bg-surface text-on-brand shadow-xs",
        "transition-[background-color,border-color,color] duration-150 ease-out",
        "hover:border-fg-secondary",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "data-[state=checked]:border-brand-solid data-[state=checked]:bg-brand-solid",
        "data-[state=indeterminate]:border-brand-solid data-[state=indeterminate]:bg-brand-solid",
        "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger",
        "disabled:cursor-not-allowed disabled:border-border disabled:bg-sunken disabled:text-fg-muted",
        "disabled:data-[state=checked]:border-border disabled:data-[state=checked]:bg-sunken disabled:data-[state=checked]:text-fg-muted",
        "disabled:data-[state=indeterminate]:border-border disabled:data-[state=indeterminate]:bg-sunken disabled:data-[state=indeterminate]:text-fg-muted",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="group flex items-center justify-center text-current">
        <Check aria-hidden className="size-3.5 group-data-[state=indeterminate]:hidden" />
        <Minus aria-hidden className="hidden size-3.5 group-data-[state=indeterminate]:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export interface CheckboxFieldProps {
  /** Label next to the checkbox. Clicking anywhere on the row toggles the checkbox. */
  label: React.ReactNode;
  /** Supporting text under the label. */
  description?: React.ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** Id shared by the checkbox and the label. Defaults to a generated id. */
  id?: string;
  required?: boolean;
  className?: string;
}

/** Checkbox with a label and optional description; the whole row is the click target. */
export function CheckboxField({
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  id,
  required = false,
  className,
}: CheckboxFieldProps) {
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
      <Checkbox
        id={fieldId}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange?.(next === true)}
        disabled={disabled}
        required={required}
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
