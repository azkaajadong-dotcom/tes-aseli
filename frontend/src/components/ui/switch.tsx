"use client";

import { useId } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root>;

/**
 * 36x20 toggle. The thumb slides on checked, the track turns brand-solid.
 * On coarse pointers an invisible pseudo-element widens the hit area to at least 44px tall.
 */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "group relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-border-control p-0.5",
        "transition-colors duration-150 ease-out",
        "data-[state=checked]:bg-brand-solid",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-['']",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "block size-4 rounded-full bg-white shadow-xs",
          "transition-transform duration-150 ease-out",
          "data-[state=checked]:translate-x-4",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export interface SwitchFieldProps {
  /** Primary text on the left; clicking it toggles the switch. */
  label: React.ReactNode;
  /** Supporting text under the label. */
  description?: React.ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** Id shared by the switch and the label. Defaults to a generated id. */
  id?: string;
  className?: string;
}

/** Row with label and description on the left and the switch on the right. */
export function SwitchField({
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
  id,
  className,
}: SwitchFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const labelId = `${fieldId}-label`;
  const descriptionId = description ? `${fieldId}-description` : undefined;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 py-1 pointer-coarse:min-h-11 pointer-coarse:py-2",
        className,
      )}
    >
      <label
        htmlFor={fieldId}
        className={cn("flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5", disabled && "cursor-not-allowed")}
      >
        <span id={labelId} className={cn("text-body font-medium text-fg", disabled && "text-fg-muted")}>
          {label}
        </span>
        {description ? (
          <span id={descriptionId} className={cn("text-small text-fg-secondary", disabled && "text-fg-muted")}>
            {description}
          </span>
        ) : null}
      </label>
      <Switch
        id={fieldId}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
      />
    </div>
  );
}
