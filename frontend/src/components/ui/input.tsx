import { cn } from "@/lib/utils";

/**
 * Shared control look for text-like fields. Input, Textarea, SelectTrigger and
 * TagInput all start from this string so focus, hover, invalid and disabled
 * states stay identical across form controls.
 */
export const inputBaseClasses = [
  "w-full min-w-0 rounded-sm border border-border-control bg-surface px-3 text-fg",
  "text-base md:text-body",
  "placeholder:text-fg-secondary",
  "transition-colors duration-150 ease-out",
  "hover:border-fg-secondary",
  "focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring",
  "aria-invalid:border-danger aria-invalid:focus-visible:border-danger aria-invalid:focus-visible:outline-danger",
  "disabled:cursor-not-allowed disabled:bg-sunken disabled:text-fg-muted disabled:placeholder:text-fg-muted disabled:hover:border-border-control",
].join(" ");

/**
 * Read-only styling, kept out of inputBaseClasses: buttons and divs (Select
 * trigger, TagInput container) also match :read-only, so only Input and
 * Textarea opt in.
 */
export const inputReadOnlyClasses = "read-only:bg-sunken read-only:hover:border-border-control";

/** Height steps shared by single-line controls. Both grow to 44px on touch pointers. */
export const inputSizeClasses = {
  sm: "h-8 pointer-coarse:min-h-11",
  md: "h-10 pointer-coarse:min-h-11",
} as const;

export type InputSize = keyof typeof inputSizeClasses;

export interface InputProps extends Omit<React.ComponentProps<"input">, "size"> {
  /** Control height: sm = 32px, md = 40px (44px minimum on coarse pointers). */
  size?: InputSize;
  /** Decorative icon rendered inside the control on the left. */
  leading?: React.ReactNode;
  /** Content rendered inside the control on the right (e.g. a clear IconButton or a Kbd hint). */
  trailing?: React.ReactNode;
  /** Marks the control as invalid: sets aria-invalid and switches to the danger styles. */
  invalid?: boolean;
}

/**
 * Single-line text input. When `leading` or `trailing` is set, the control is
 * wrapped in a relative container and `className` applies to that container
 * (so width and margin utilities size the whole control).
 */
export function Input({
  size = "md",
  leading,
  trailing,
  invalid = false,
  className,
  type,
  "aria-invalid": ariaInvalid,
  ...props
}: InputProps) {
  const resolvedInvalid = invalid || ariaInvalid || undefined;
  const sizeClasses = inputSizeClasses[size];

  if (!leading && !trailing) {
    return (
      <input
        type={type}
        aria-invalid={resolvedInvalid}
        className={cn(inputBaseClasses, inputReadOnlyClasses, sizeClasses, "block", className)}
        {...props}
      />
    );
  }

  return (
    <div className={cn("relative flex w-full min-w-0 items-center", className)}>
      {leading ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2 flex items-center text-fg-secondary [&_svg]:size-4"
        >
          {leading}
        </span>
      ) : null}
      <input
        type={type}
        aria-invalid={resolvedInvalid}
        className={cn(
          inputBaseClasses,
          inputReadOnlyClasses,
          sizeClasses,
          leading && "pl-8",
          trailing && "pr-12 pointer-coarse:pr-16",
        )}
        {...props}
      />
      {trailing ? <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span> : null}
    </div>
  );
}
