"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { inputBaseClasses, inputReadOnlyClasses } from "./input";

/** useLayoutEffect on the client (resize before paint, no jump), useEffect during SSR (no warning). */
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export interface TextareaProps extends React.ComponentProps<"textarea"> {
  /** Grow with the content instead of showing a resize handle. */
  autoResize?: boolean;
  /** Visible rows when autoResize is on; also the minimum height. Default 3. */
  minRows?: number;
  /** Maximum rows before the textarea stops growing and scrolls internally. */
  maxRows?: number;
  /** Marks the control as invalid: sets aria-invalid and switches to the danger styles. */
  invalid?: boolean;
}

/**
 * Multi-line text input with the same look as Input. With `autoResize`, the
 * height follows the content between `minRows` and `maxRows` rows.
 */
export function Textarea({
  autoResize = false,
  minRows = 3,
  maxRows,
  invalid = false,
  className,
  rows,
  value,
  onInput,
  ref,
  "aria-invalid": ariaInvalid,
  ...props
}: TextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const resize = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const styles = window.getComputedStyle(el);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 20;
    const paddingY = (Number.parseFloat(styles.paddingTop) || 0) + (Number.parseFloat(styles.paddingBottom) || 0);
    const borderY =
      (Number.parseFloat(styles.borderTopWidth) || 0) + (Number.parseFloat(styles.borderBottomWidth) || 0);
    const minHeight = minRows * lineHeight + paddingY + borderY;
    const maxHeight = maxRows ? maxRows * lineHeight + paddingY + borderY : Number.POSITIVE_INFINITY;

    // Reset first so scrollHeight reflects the actual content, then clamp.
    el.style.height = "auto";
    const needed = el.scrollHeight + borderY;
    el.style.height = `${Math.min(Math.max(needed, minHeight), maxHeight)}px`;
    el.style.overflowY = needed > maxHeight ? "auto" : "hidden";
  }, [minRows, maxRows]);

  useIsomorphicLayoutEffect(() => {
    if (!autoResize) return;
    resize();
    // Web fonts can change line metrics after first paint; measure again once they settle.
    let cancelled = false;
    if (typeof document !== "undefined" && "fonts" in document) {
      document.fonts.ready.then(() => {
        if (!cancelled) resize();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [autoResize, resize, value]);

  const handleInput: NonNullable<React.ComponentProps<"textarea">["onInput"]> = (event) => {
    onInput?.(event);
    if (autoResize) resize();
  };

  return (
    <textarea
      ref={setRef}
      rows={rows ?? (autoResize ? minRows : undefined)}
      value={value}
      aria-invalid={invalid || ariaInvalid || undefined}
      onInput={handleInput}
      className={cn(inputBaseClasses, inputReadOnlyClasses, "block py-2", autoResize ? "resize-none" : "resize-y", className)}
      {...props}
    />
  );
}
