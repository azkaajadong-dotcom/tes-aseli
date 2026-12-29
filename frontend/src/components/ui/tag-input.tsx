"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { inputBaseClasses } from "./input";

export interface TagInputProps extends Omit<React.ComponentProps<"div">, "onChange" | "children"> {
  /** Current tags. */
  value: string[];
  /** Called with the next tag list when a tag is added or removed. */
  onValueChange: (tags: string[]) => void;
  placeholder?: string;
  /** Maximum number of tags. Once reached, the text input is disabled and explains why. */
  maxTags?: number;
  /** Maximum length per tag. Default 32; longer input is clamped. */
  maxLength?: number;
  /** Suggestions filtered while typing. Pick with click or ArrowUp/ArrowDown + Enter. */
  suggestions?: string[];
  /** Marks the control as invalid: sets aria-invalid and switches to the danger styles. */
  invalid?: boolean;
  disabled?: boolean;
}

/**
 * Free-form tag field. Enter or comma adds a tag, Backspace on an empty input
 * removes the last one. Tags are trimmed and deduplicated case-insensitively.
 * The container carries the control look plus a focus-within ring; `id`,
 * `aria-label` and `aria-describedby` are forwarded to the inner input.
 */
export function TagInput({
  value,
  onValueChange,
  placeholder,
  maxTags,
  maxLength = 32,
  suggestions,
  invalid = false,
  disabled = false,
  id,
  className,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-required": ariaRequired,
  ...props
}: TagInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const t = useTranslations("Ui");
  const [draft, setDraft] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [announcement, setAnnouncement] = useState("");

  const isInvalid = invalid || ariaInvalid === true || ariaInvalid === "true";
  const atLimit = maxTags !== undefined && value.length >= maxTags;
  const inputDisabled = disabled || atLimit;

  const query = draft.trim().toLowerCase();
  const hasSuggestions = Boolean(suggestions && suggestions.length > 0);
  const matches =
    hasSuggestions && query && !atLimit
      ? (suggestions ?? [])
          .filter((item) => {
            const lower = item.toLowerCase();
            return lower.includes(query) && !value.some((tag) => tag.toLowerCase() === lower);
          })
          .sort((a, b) => Number(!a.toLowerCase().startsWith(query)) - Number(!b.toLowerCase().startsWith(query)))
          .slice(0, 8)
      : [];
  const listOpen = matches.length > 0 && !dismissed && !disabled && !atLimit;
  const activeOption = listOpen && activeIndex >= 0 && activeIndex < matches.length ? matches[activeIndex] : undefined;

  const addTag = (raw: string) => {
    if (disabled || atLimit) return;
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft("");
      return;
    }
    const tag = trimmed.slice(0, maxLength);
    if (value.some((item) => item.toLowerCase() === tag.toLowerCase())) {
      setAnnouncement(`${tag} is already added.`);
    } else {
      onValueChange([...value, tag]);
      setAnnouncement(`Added ${tag}.`);
    }
    setDraft("");
    setActiveIndex(-1);
  };

  const removeTag = (tag: string) => {
    if (disabled) return;
    onValueChange(value.filter((item) => item !== tag));
    setAnnouncement(`Removed ${tag}.`);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Enter") {
      if (activeOption) {
        event.preventDefault();
        addTag(activeOption);
      } else if (draft.trim() !== "") {
        event.preventDefault();
        addTag(draft);
      } else if (draft !== "") {
        event.preventDefault();
        setDraft("");
      }
      return;
    }

    if (event.key === ",") {
      event.preventDefault();
      addTag(draft);
      return;
    }

    if (event.key === "Backspace" && draft === "" && value.length > 0) {
      event.preventDefault();
      removeTag(value[value.length - 1]);
      return;
    }

    if (listOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % matches.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? matches.length - 1 : index - 1));
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setDismissed(true);
        setActiveIndex(-1);
      } else if (event.key === "Tab") {
        setDismissed(true);
      }
    }
  };

  const handleContainerClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    inputRef.current?.focus();
  };

  return (
    <div
      onClick={handleContainerClick}
      aria-invalid={isInvalid || undefined}
      className={cn(
        inputBaseClasses,
        "relative flex min-h-10 cursor-text flex-wrap items-center gap-1.5 px-1.5 py-1.5 pointer-coarse:min-h-11",
        "focus-within:border-brand focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-ring",
        "aria-invalid:focus-within:border-danger aria-invalid:focus-within:outline-danger",
        disabled && "cursor-not-allowed bg-sunken hover:border-border-control",
        className,
      )}
      {...props}
    >
      {value.map((tag, index) => (
        <span
          key={`${tag}-${index}`}
          className="inline-flex h-6 max-w-full items-center rounded-xs bg-sunken pl-2 pr-0.5 text-small text-fg"
        >
          <span className="min-w-0 truncate">{tag}</span>
          <button
            type="button"
            aria-label={`Remove tag ${tag}`}
            disabled={disabled}
            onClick={() => removeTag(tag)}
            className={cn(
              "relative ml-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-xs text-fg-secondary",
              "transition-colors duration-150 ease-out hover:bg-border hover:text-fg",
              "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring",
              "disabled:pointer-events-none disabled:text-fg-muted",
              "pointer-coarse:before:absolute pointer-coarse:before:-inset-x-2.5 pointer-coarse:before:-inset-y-2.5 pointer-coarse:before:content-['']",
            )}
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </span>
      ))}

      <input
        ref={inputRef}
        id={id}
        value={draft}
        disabled={inputDisabled}
        placeholder={atLimit ? `Maximum of ${maxTags} ${maxTags === 1 ? "tag" : "tags"} reached` : placeholder}
        maxLength={maxLength}
        autoComplete="off"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={isInvalid || undefined}
        aria-required={ariaRequired}
        role={hasSuggestions ? "combobox" : undefined}
        aria-expanded={hasSuggestions ? listOpen : undefined}
        aria-controls={hasSuggestions && listOpen ? listboxId : undefined}
        aria-autocomplete={hasSuggestions ? "list" : undefined}
        aria-activedescendant={activeOption ? `${listboxId}-option-${activeIndex}` : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setDismissed(false);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        onFocus={() => setDismissed(false)}
        onBlur={() => {
          setDismissed(true);
          setActiveIndex(-1);
        }}
        className={cn(
          "h-6 min-w-16 flex-1 border-0 bg-transparent p-0 text-base text-fg outline-none md:text-body",
          "placeholder:text-fg-secondary focus:outline-none focus-visible:outline-none",
          "disabled:cursor-not-allowed disabled:text-fg-muted disabled:placeholder:text-fg-muted",
        )}
      />

      {listOpen ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={t("tagSuggestions")}
          className="absolute left-0 right-0 top-full z-20 mt-1 flex max-h-48 animate-pop-in flex-col overflow-y-auto rounded-md border border-border bg-raised p-1 shadow-md"
        >
          {matches.map((suggestion, index) => (
            <li
              key={suggestion}
              id={`${listboxId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => addTag(suggestion)}
              className={cn(
                "flex min-h-9 cursor-pointer select-none items-center rounded-sm px-2 text-body text-fg pointer-coarse:min-h-11",
                index === activeIndex && "bg-hover-raised",
              )}
            >
              {suggestion}
            </li>
          ))}
        </ul>
      ) : null}

      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}
