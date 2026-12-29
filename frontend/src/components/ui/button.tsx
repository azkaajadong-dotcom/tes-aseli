import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Spinner } from "./spinner";

export const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap select-none",
    "rounded-sm font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "active:translate-y-px disabled:pointer-events-none aria-disabled:pointer-events-none",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary: [
          "bg-brand-solid text-on-brand shadow-xs",
          "hover:bg-brand-solid-hover active:bg-brand-solid-active",
          "disabled:bg-sunken disabled:text-fg-muted disabled:shadow-none",
        ],
        secondary: [
          "border border-border-strong bg-surface text-fg shadow-xs",
          "hover:border-border-control hover:bg-hover",
          "disabled:border-border disabled:bg-sunken disabled:text-fg-muted disabled:shadow-none",
        ],
        soft: [
          "bg-brand-soft text-brand-soft-fg",
          "hover:bg-brand-soft-hover",
          "disabled:bg-sunken disabled:text-fg-muted",
        ],
        ghost: ["text-fg-secondary", "hover:bg-hover hover:text-fg", "disabled:text-fg-muted"],
        destructive: [
          "bg-danger-solid text-white shadow-xs",
          "hover:bg-danger-solid-hover",
          "disabled:bg-sunken disabled:text-fg-muted disabled:shadow-none",
        ],
        link: [
          "h-auto rounded-xs px-0 text-brand underline-offset-4 hover:underline",
          "active:translate-y-0 disabled:text-fg-muted",
        ],
      },
      size: {
        sm: "h-8 px-3 text-small [&_svg]:size-4 pointer-coarse:min-h-11",
        md: "h-10 px-4 text-body [&_svg]:size-4 pointer-coarse:min-h-11",
        lg: "h-11 px-5 text-body [&_svg]:size-5",
      },
      fullWidth: { true: "w-full" },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0 pointer-coarse:min-h-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render as the child element (e.g. a Next <Link>) while keeping button styles. */
  asChild?: boolean;
  /** Shows a spinner, sets aria-busy and blocks clicks. Keeps the label visible. */
  loading?: boolean;
  /** Optional label announced while loading, e.g. "Analyzing idea…". */
  loadingLabel?: string;
  leadingIcon?: LucideIcon;
  trailingIcon?: LucideIcon;
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant,
  size,
  fullWidth,
  asChild = false,
  loading = false,
  loadingLabel,
  leadingIcon: LeadingIcon,
  trailingIcon: TrailingIcon,
  disabled,
  children,
  type,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, fullWidth }), loading && "cursor-progress", className);

  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      type={type ?? "button"}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner size={size === "lg" ? "md" : "sm"} /> : LeadingIcon ? <LeadingIcon aria-hidden /> : null}
      {children}
      {loading && loadingLabel ? <span className="sr-only">{loadingLabel}</span> : null}
      {!loading && TrailingIcon ? <TrailingIcon aria-hidden /> : null}
    </button>
  );
}
