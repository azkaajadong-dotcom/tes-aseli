"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";
import { Kbd } from "./kbd";
import { inputBaseClasses, inputSizeClasses, type InputSize } from "./input";

export interface SearchInputProps
  extends Omit<React.ComponentProps<"input">, "value" | "onChange" | "onSubmit" | "type" | "size" | "children"> {
  /** Current search text. */
  value: string;
  /** Called with the next value on every keystroke and when cleared. */
  onValueChange: (value: string) => void;
  /** Called with the current value when Enter is pressed. */
  onSubmit?: (value: string) => void;
  placeholder?: string;
  /** Control height: sm = 32px, md = 40px (44px minimum on coarse pointers). */
  size?: InputSize;
  /** Keyboard hint shown at the right while the field is empty, e.g. "Ctrl K". */
  shortcutHint?: string;
}

/**
 * Search field with a leading Search icon, a clear button (when non-empty) and
 * an optional shortcut hint (when empty). Pass `aria-label` or wire it with a
 * Field; `className` applies to the wrapping element.
 */
export function SearchInput({
  value,
  onValueChange,
  onSubmit,
  placeholder,
  size = "md",
  shortcutHint,
  className,
  id,
  disabled,
  onKeyDown,
  ref,
  ...props
}: SearchInputProps) {
  const t = useTranslations("Ui");
  const inputRef = useRef<HTMLInputElement>(null);

  const setRef = (node: HTMLInputElement | null) => {
    inputRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };

  const showClear = value.length > 0;
  const showHint = !showClear && !disabled && Boolean(shortcutHint);

  const handleClear = () => {
    onValueChange("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.key === "Enter" && !event.nativeEvent.isComposing && onSubmit) {
      event.preventDefault();
      onSubmit(value);
    }
  };

  return (
    <div className={cn("relative flex w-full min-w-0 items-center", className)}>
      <Search aria-hidden className="pointer-events-none absolute left-2 size-4 text-fg-secondary" />
      <input
        ref={setRef}
        id={id}
        type="search"
        value={value}
        disabled={disabled}
        placeholder={placeholder ?? t("search")}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={handleKeyDown}
        className={cn(
          inputBaseClasses,
          inputSizeClasses[size],
          "block appearance-none pl-8",
          showClear ? "pr-12 pointer-coarse:pr-16" : showHint ? "pr-16" : "pr-3",
        )}
        {...props}
      />
      {showClear ? (
        <span className="absolute inset-y-0 right-1 flex items-center">
          <IconButton
            label={t("clearSearch")}
            icon={X}
            size="sm"
            variant="ghost"
            tooltipSide="bottom"
            disabled={disabled}
            onClick={handleClear}
          />
        </span>
      ) : showHint ? (
        <Kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 select-none">
          {shortcutHint}
        </Kbd>
      ) : null}
    </div>
  );
}
