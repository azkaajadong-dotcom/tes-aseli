"use client";

import { useTranslations } from "next-intl";
import { Children, cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "./label";

export interface FieldCounter {
  value: number;
  /** Limit the counter is compared against; the counter turns danger when value exceeds it. */
  max: number;
}

export interface FieldProps {
  /** Visible label text. */
  label: ReactNode;
  /** Helper text under the control, wired through aria-describedby. */
  description?: ReactNode;
  /** Validation message. Renders under the control in the danger style and sets aria-invalid. */
  error?: string;
  /** Shows the quiet "Required" note and sets aria-required on the control. */
  required?: boolean;
  /** Shows the quiet "Optional" note. */
  optional?: boolean;
  /** Id for the control. Defaults to a generated id. */
  id?: string;
  /** Counter shown at the right of the label row, e.g. { value: 12, max: 120 }. */
  counter?: FieldCounter;
  /** Hide the label visually while keeping it available to assistive tech. */
  labelHidden?: boolean;
  className?: string;
  /**
   * The single control. Field clones it and injects id, aria-describedby
   * (description + error ids), aria-invalid (when error) and aria-required
   * (when required). Values the child already sets are kept; an existing
   * aria-describedby is merged rather than replaced.
   */
  children: ReactElement;
}

interface FieldInjection {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}

function injectFieldProps(children: ReactElement, { id, describedBy, invalid, required }: FieldInjection) {
  const child = Children.only(children) as ReactElement<Record<string, unknown>>;
  const childProps = child.props;

  const existingDescribedBy = typeof childProps["aria-describedby"] === "string" ? childProps["aria-describedby"] : undefined;
  const mergedDescribedBy = [existingDescribedBy, describedBy].filter(Boolean).join(" ") || undefined;

  return cloneElement(child, {
    id: childProps.id ?? id,
    "aria-describedby": mergedDescribedBy,
    "aria-invalid": childProps["aria-invalid"] !== undefined ? childProps["aria-invalid"] : invalid ? true : undefined,
    "aria-required": childProps["aria-required"] !== undefined ? childProps["aria-required"] : required ? true : undefined,
  });
}

function FieldError({ id, error }: { id: string; error?: string }) {
  return (
    <p
      id={id}
      aria-live="polite"
      className={cn(error ? "mt-1.5 flex items-start gap-1.5 text-small text-danger" : "sr-only")}
    >
      {error ? (
        <>
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </>
      ) : null}
    </p>
  );
}

/** Quiet "Required" / "Optional" note. The leading space keeps words apart in the accessible name. */
function FieldNote({ children }: { children: string }) {
  return <span className="ml-1 text-caption font-normal text-fg-secondary"> {children}</span>;
}

/**
 * Label + control + description + error for a single form control.
 * The error lives in a persistent polite live region so it is announced when it appears.
 */
export function Field({
  label,
  description,
  error,
  required = false,
  optional = false,
  id,
  counter,
  labelHidden = false,
  className,
  children,
}: FieldProps) {
  const autoId = useId();
  const child = isValidElement(children) ? (children as ReactElement<Record<string, unknown>>) : null;
  const childId = typeof child?.props.id === "string" && child.props.id ? child.props.id : undefined;
  const controlId = childId ?? id ?? autoId;
  const descriptionId = description ? `${controlId}-description` : undefined;
  const errorId = `${controlId}-error`;

  const describedBy = [descriptionId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;
  const control = injectFieldProps(children, {
    id: controlId,
    describedBy,
    invalid: Boolean(error),
    required,
  });

  const counterOver = counter ? counter.value > counter.max : false;

  return (
    <div className={cn("flex w-full flex-col", className)}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <Label htmlFor={controlId} required={required} optional={optional} className={cn(labelHidden && "sr-only")}>
          {label}
        </Label>
        {counter ? (
          <span
            className={cn(
              "tabular ml-auto inline-flex shrink-0 items-center gap-1 text-caption",
              counterOver ? "text-danger" : "text-fg-secondary",
            )}
          >
            {counterOver ? <CircleAlert aria-hidden className="size-3 shrink-0" /> : null}
            <span>
              {counter.value} / {counter.max}
              {counterOver ? <span className="sr-only">, over the limit of {counter.max}</span> : null}
            </span>
          </span>
        ) : null}
      </div>
      {control}
      {description ? (
        <div id={descriptionId} className="mt-1.5 text-small text-fg-secondary">
          {description}
        </div>
      ) : null}
      <FieldError id={errorId} error={error} />
    </div>
  );
}

export interface FieldsetProps extends Omit<React.ComponentProps<"fieldset">, "children"> {
  /** Legend rendered like a field label. */
  legend: ReactNode;
  /** Helper text under the group. */
  description?: ReactNode;
  /** Group-level validation message. */
  error?: string;
  /** Shows the quiet "Required" note in the legend. */
  required?: boolean;
  /** Shows the quiet "Optional" note in the legend. */
  optional?: boolean;
  /** Hide the legend visually while keeping it available to assistive tech. */
  labelHidden?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Group wrapper for radio and checkbox sets: a fieldset with a legend styled
 * like Label, a spaced stack of options, a description and an error live region.
 */
export function Fieldset({
  legend,
  description,
  error,
  required = false,
  optional = false,
  labelHidden = false,
  className,
  children,
  "aria-describedby": ariaDescribedBy,
  ...props
}: FieldsetProps) {
  const t = useTranslations("Common");
  const autoId = useId();
  const baseId = props.id ?? autoId;
  const descriptionId = description ? `${baseId}-description` : undefined;
  const errorId = `${baseId}-error`;
  const describedBy =
    [ariaDescribedBy, descriptionId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;

  return (
    <fieldset className={cn("min-w-0", className)} aria-describedby={describedBy} {...props}>
      <legend className={cn("mb-1.5 px-0 text-small font-semibold text-fg", labelHidden && "sr-only")}>
        {legend}
        {required ? <FieldNote>{t("required")}</FieldNote> : null}
        {optional ? <FieldNote>{t("optional")}</FieldNote> : null}
      </legend>
      <div className="flex flex-col gap-1">{children}</div>
      {description ? (
        <div id={descriptionId} className="mt-1.5 text-small text-fg-secondary">
          {description}
        </div>
      ) : null}
      <FieldError id={errorId} error={error} />
    </fieldset>
  );
}
