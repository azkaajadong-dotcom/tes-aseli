import { cn } from "@/lib/utils";

export type KbdProps = React.ComponentProps<"kbd">;

/** Keycap for keyboard shortcuts, e.g. <Kbd>Ctrl K</Kbd>. */
export function Kbd({ className, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center whitespace-nowrap rounded-xs border border-border bg-surface px-1 text-caption font-medium text-fg-secondary",
        className,
      )}
      {...props}
    />
  );
}
