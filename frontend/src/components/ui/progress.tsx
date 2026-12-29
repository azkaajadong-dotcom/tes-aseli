"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Progress as ProgressPrimitive } from "radix-ui";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ProgressProps
  extends Omit<React.ComponentProps<typeof ProgressPrimitive.Root>, "value" | "max" | "children"> {
  /** Current progress; clamped to 0…max. */
  value: number;
  /** Upper bound. Default 100. */
  max?: number;
  /** Accessible name. Shown above the bar when showLabel is set, otherwise screen-reader only. */
  label: string;
  /** Render the label visibly above the bar. */
  showLabel?: boolean;
  /** Show the value text at the right of the label row. */
  showValue?: boolean;
  /** Custom value text such as "45%" (used for both the visible text and aria-valuetext). Default "{value} of {max}". */
  valueLabel?: string;
  size?: "sm" | "md";
  tone?: "brand" | "success";
}

/** Progress bar on a bg-border track; the indicator animates its width. */
export function Progress({
  value,
  max = 100,
  label,
  showLabel = false,
  showValue = false,
  valueLabel,
  size = "md",
  tone = "brand",
  className,
  ...props
}: ProgressProps) {
  const labelId = useId();
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const safeValue = Number.isFinite(value) ? Math.min(Math.max(value, 0), safeMax) : 0;
  const percent = (safeValue / safeMax) * 100;
  const valueText = valueLabel ?? `${safeValue} of ${safeMax}`;
  const hasHeader = showLabel || showValue;

  return (
    <div className={cn("flex w-full flex-col", className)}>
      {hasHeader ? (
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span id={labelId} className={showLabel ? "text-small font-medium text-fg" : "sr-only"}>
            {label}
          </span>
          {showValue ? <span className="tabular ml-auto shrink-0 text-small text-fg-secondary">{valueText}</span> : null}
        </div>
      ) : null}
      <ProgressPrimitive.Root
        value={safeValue}
        max={safeMax}
        getValueLabel={() => valueText}
        aria-label={showLabel ? undefined : label}
        aria-labelledby={showLabel ? labelId : undefined}
        className={cn("relative w-full overflow-hidden rounded-full bg-border", size === "sm" ? "h-1.5" : "h-2")}
        {...props}
      >
        <ProgressPrimitive.Indicator
          className={cn(
            "h-full rounded-full transition-[width] duration-200 ease-out",
            tone === "success" ? "bg-success" : "bg-brand-solid",
          )}
          style={{ width: `${percent}%` }}
        />
      </ProgressPrimitive.Root>
    </div>
  );
}

export interface StepperStep {
  id: string;
  label: string;
  description?: string;
}

export interface StepperProps {
  steps: StepperStep[];
  /** Zero-based index of the current step. */
  current: number;
  orientation?: "horizontal" | "vertical";
  className?: string;
}

function StepText({ step, state }: { step: StepperStep; state: "completed" | "current" | "upcoming" }) {
  const t = useTranslations("Ui");
  return (
    <>
      {state === "completed" ? <span className="sr-only">{t("completed")}</span> : null}
      <span className={cn("text-small", state === "upcoming" ? "font-medium text-fg-secondary" : "font-semibold text-fg")}>
        {step.label}
      </span>
      {step.description ? <span className="mt-0.5 text-caption text-fg-secondary">{step.description}</span> : null}
    </>
  );
}

function stepState(index: number, current: number): "completed" | "current" | "upcoming" {
  if (index < current) return "completed";
  if (index === current) return "current";
  return "upcoming";
}

function StepMarker({ index, state }: { index: number; state: "completed" | "current" | "upcoming" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "tabular flex size-6 shrink-0 items-center justify-center rounded-full text-caption font-semibold transition-colors duration-150",
        state === "completed" && "bg-brand-solid text-on-brand",
        state === "current" && "border-2 border-brand bg-surface text-brand ring-2 ring-brand-soft",
        state === "upcoming" && "border border-border-control bg-surface text-fg-secondary",
      )}
    >
      {state === "completed" ? <Check className="size-3.5" /> : index + 1}
    </span>
  );
}

/**
 * Ordered progress through named steps. Completed steps show a filled brand
 * circle with a check, the current step carries aria-current="step" and a
 * brand ring, upcoming steps stay quiet. Horizontal steppers collapse to
 * "Step 2 of 4 · Label" when their container is narrower than 32rem.
 */
export function Stepper({ steps, current, orientation = "horizontal", className }: StepperProps) {
  if (steps.length === 0) return null;

  const clampedCurrent = Math.min(Math.max(current, 0), steps.length - 1);
  const compactStep = steps[clampedCurrent];
  const compactNumber = Math.min(Math.max(current, 0) + 1, steps.length);

  if (orientation === "vertical") {
    return (
      <ol className={cn("flex flex-col", className)}>
        {steps.map((step, index) => {
          const state = stepState(index, current);
          const isLast = index === steps.length - 1;
          return (
            <li
              key={step.id}
              aria-current={state === "current" ? "step" : undefined}
              className="flex gap-3"
            >
              <span className="flex flex-col items-center">
                <StepMarker index={index} state={state} />
                {!isLast ? (
                  <span
                    aria-hidden
                    className={cn("my-1 w-px flex-1", state === "completed" ? "bg-brand" : "bg-border-strong")}
                  />
                ) : null}
              </span>
              <span className={cn("flex min-w-0 flex-col pt-0.5", isLast ? "pb-0" : "pb-6")}>
                <StepText step={step} state={state} />
              </span>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <div className={cn("@container w-full", className)}>
      <p className="@lg:hidden text-small text-fg-secondary">
        Step <span className="tabular font-semibold text-fg">{compactNumber}</span> of{" "}
        <span className="tabular">{steps.length}</span>
        {compactStep ? (
          <>
            {" "}
            · <span className="font-semibold text-fg">{compactStep.label}</span>
          </>
        ) : null}
      </p>
      <ol className="hidden @lg:flex @lg:items-start @lg:gap-3">
        {steps.map((step, index) => {
          const state = stepState(index, current);
          const isLast = index === steps.length - 1;
          return (
            <li
              key={step.id}
              aria-current={state === "current" ? "step" : undefined}
              className={cn("flex min-w-0 items-start gap-3", !isLast && "flex-1")}
            >
              <StepMarker index={index} state={state} />
              <span className="flex min-w-0 flex-col pt-0.5">
                <StepText step={step} state={state} />
              </span>
              {!isLast ? (
                <span
                  aria-hidden
                  className={cn("mt-3 h-px min-w-4 flex-1", state === "completed" ? "bg-brand" : "bg-border-strong")}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
