import type { TintName } from "@/lib/store/types";
import { cn, initials } from "@/lib/utils";

const tints: Record<TintName, string> = {
  sky: "bg-tint-sky text-tint-sky-fg",
  lavender: "bg-tint-lavender text-tint-lavender-fg",
  mint: "bg-tint-mint text-tint-mint-fg",
  peach: "bg-tint-peach text-tint-peach-fg",
  pink: "bg-tint-pink text-tint-pink-fg",
};

/** Small square mark identifying a project by its tint and initials. */
export function ProjectMark({ title, tint, size = "md", className }: { title: string; tint: TintName; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-sm font-bold",
        size === "sm" && "size-6 text-[0.625rem]",
        size === "md" && "size-8 text-caption",
        size === "lg" && "size-10 text-small",
        tints[tint],
        className,
      )}
    >
      {initials(title)}
    </span>
  );
}
