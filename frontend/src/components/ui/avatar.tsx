"use client";

import * as React from "react";
import { Avatar as AvatarPrimitive } from "radix-ui";
import { cn, initials } from "@/lib/utils";

export const AVATAR_TINTS = ["sky", "lavender", "mint", "peach", "pink"] as const;
export type AvatarTint = (typeof AVATAR_TINTS)[number];
export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const tintClasses: Record<AvatarTint, string> = {
  sky: "bg-tint-sky text-tint-sky-fg",
  lavender: "bg-tint-lavender text-tint-lavender-fg",
  mint: "bg-tint-mint text-tint-mint-fg",
  peach: "bg-tint-peach text-tint-peach-fg",
  pink: "bg-tint-pink text-tint-pink-fg",
};

/** Diameter + initials type size per avatar size (xs 20 · sm 24 · md 32 · lg 40 · xl 56). */
export const avatarSizeClasses: Record<AvatarSize, string> = {
  xs: "size-5 text-caption leading-none",
  sm: "size-6 text-caption",
  md: "size-8 text-caption",
  lg: "size-10 text-small",
  xl: "size-14 text-h4",
};

/** Deterministic pastel tint for a name (same person → same color everywhere). */
export function avatarTint(name: string): AvatarTint {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[hash % AVATAR_TINTS.length];
}

export interface AvatarProps
  extends Omit<React.ComponentProps<typeof AvatarPrimitive.Root>, "className" | "children"> {
  /** Full name: drives the initials fallback, the default tint and the accessible label. */
  name: string;
  /** Pastel tint. Derived deterministically from the name when omitted. */
  tint?: AvatarTint;
  /** Image URL. Falls back to initials when missing or when the image fails to load. */
  src?: string;
  /** xs 20px · sm 24px · md 32px (default) · lg 40px · xl 56px. */
  size?: AvatarSize;
  /** Overrides the accessible name (defaults to `name`). */
  label?: string;
  className?: string;
}

/** Circular avatar with initials fallback. Exposed as role="img" with the person's name. */
export function Avatar({ name, tint, src, size = "md", label, className, ...props }: AvatarProps) {
  const resolvedTint = tint ?? avatarTint(name);
  return (
    <AvatarPrimitive.Root
      role={props["aria-hidden"] ? undefined : "img"}
      aria-label={props["aria-hidden"] ? undefined : (label ?? name)}
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full align-middle font-semibold",
        avatarSizeClasses[size],
        tintClasses[resolvedTint],
        className,
      )}
      {...props}
    >
      {src ? <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback
        delayMs={src ? 300 : undefined}
        className="flex size-full items-center justify-center"
      >
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}

export interface AvatarPerson {
  name: string;
  tint?: AvatarTint;
  src?: string;
}

export interface AvatarGroupProps {
  people: AvatarPerson[];
  /** Avatars shown before the rest collapse into a "+N" chip. Default 4. */
  max?: number;
  /** Size shared by every avatar and the "+N" chip. Default "md". */
  size?: AvatarSize;
  className?: string;
}

/** "A, B, C and 2 more" — the group's accessible name. */
function groupLabel(names: string[], hiddenCount: number) {
  const parts = hiddenCount > 0 ? [...names, `${hiddenCount} more`] : names;
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Overlapping avatar stack with a "+N" overflow chip. Announced as a single
 * image labelled "A, B, C and 2 more".
 */
export function AvatarGroup({ people, max = 4, size = "md", className }: AvatarGroupProps) {
  if (people.length === 0) return null;

  const visible = people.slice(0, Math.max(0, max));
  const hiddenCount = people.length - visible.length;
  // 24px and smaller avatars overlap by 4px so two-letter initials stay readable.
  const overlap = size === "xs" || size === "sm" ? "-space-x-1" : "-space-x-2";

  return (
    <div
      role="img"
      aria-label={groupLabel(
        visible.map((person) => person.name),
        hiddenCount,
      )}
      className={cn("flex items-center", overlap, className)}
    >
      {visible.map((person, index) => (
        <Avatar
          key={`${person.name}-${index}`}
          name={person.name}
          tint={person.tint}
          src={person.src}
          size={size}
          className="ring-2 ring-surface"
        />
      ))}
      {hiddenCount > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            "relative inline-flex shrink-0 items-center justify-center rounded-full bg-sunken font-semibold text-fg-secondary ring-2 ring-surface",
            avatarSizeClasses[size],
          )}
        >
          +{hiddenCount}
        </span>
      ) : null}
    </div>
  );
}
