import { cn } from "@/lib/utils";

/**
 * Placeholder fill that stays visible on canvas and surface in both themes:
 * bg-border is a step darker than surface in light mode and a step lighter in dark mode.
 */
const skeletonFill = "animate-shimmer rounded-sm bg-border";

export type SkeletonProps = React.ComponentProps<"div">;

/** Shimmering placeholder block. Decorative (aria-hidden); pair it with an sr-only loading message. */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return <div aria-hidden="true" className={cn(skeletonFill, className)} {...props} />;
}

export interface SkeletonTextProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Number of placeholder lines. Default 3. */
  lines?: number;
}

/** Stack of text-line placeholders; the last line is 60% wide. */
export function SkeletonText({ lines = 3, className, ...props }: SkeletonTextProps) {
  const count = Math.max(1, Math.floor(lines));
  return (
    <div aria-hidden="true" className={cn("flex w-full flex-col gap-2", className)} {...props}>
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className={cn("h-4", index === count - 1 ? "w-3/5" : "w-full")} />
      ))}
    </div>
  );
}
