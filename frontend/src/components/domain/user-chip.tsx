"use client";

import { useTranslations } from "next-intl";
import { FlaskConical, Sparkles } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useSession, useUser } from "@/lib/store/hooks";
import type { Actor, ID } from "@/lib/store/types";
import { cn } from "@/lib/utils";

/** Avatar + name. Shows "You" for the current user and a Sample tag for sample personas. */
export function UserChip({
  userId,
  size = "sm",
  showSampleTag = true,
  className,
  nameClassName,
}: {
  userId: ID | undefined;
  size?: "xs" | "sm" | "md";
  showSampleTag?: boolean;
  className?: string;
  nameClassName?: string;
}) {
  const t = useTranslations("App.Domain.people");
  const tSample = useTranslations("MetaLabels.provenance.sample");
  const user = useUser(userId);
  const session = useSession();
  if (!user) return <span className={cn("text-small text-fg-secondary", className)}>{t("unknownMember")}</span>;
  const isMe = session?.userId === user.id;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <Avatar name={user.name} tint={user.avatarTint} size={size} />
      <span className={cn("truncate text-small font-medium text-fg", nameClassName)}>{isMe ? t("you") : user.name}</span>
      {user.isSample && showSampleTag ? (
        <Badge tone="outline" size="sm" icon={FlaskConical}>
          {tSample("label")}
        </Badge>
      ) : null}
    </span>
  );
}

/** Mark used wherever the AI acted, so it is never mistaken for a person. */
export function AIMark({ size = "sm", className }: { size?: "xs" | "sm" | "md"; className?: string }) {
  const dims = size === "xs" ? "size-5" : size === "sm" ? "size-6" : "size-8";
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full border border-dashed border-border-ai bg-brand-subtle text-brand",
        dims,
        className,
      )}
    >
      <Sparkles className={size === "md" ? "size-4" : "size-3"} />
    </span>
  );
}

export function ActorLabel({ actor, size = "sm" }: { actor: Actor; size?: "xs" | "sm" | "md" }) {
  const t = useTranslations("App.Domain.people");
  if (actor.type === "human") return <UserChip userId={actor.userId} size={size} />;
  if (actor.type === "ai")
    return (
      <span className="inline-flex items-center gap-2">
        <AIMark size={size} />
        <span className="text-small font-medium text-fg">{t("demoAi")}</span>
      </span>
    );
  return <span className="text-small font-medium text-fg-secondary">KARSAVENA</span>;
}

/** Avatar-only form of an actor (person avatar or the dashed AI mark). */
export function ActorAvatar({ actor, size = "sm" }: { actor: Actor; size?: "xs" | "sm" | "md" }) {
  if (actor.type === "ai") return <AIMark size={size} />;
  if (actor.type === "system")
    return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-sunken", size === "md" ? "size-8" : size === "sm" ? "size-6" : "size-5")} />;
  return <ActorPersonAvatar userId={actor.userId} size={size} />;
}

function ActorPersonAvatar({ userId, size }: { userId: ID; size: "xs" | "sm" | "md" }) {
  const t = useTranslations("App.Domain.people");
  const user = useUser(userId);
  return <Avatar name={user?.name ?? t("unknownMember")} tint={user?.avatarTint} size={size} />;
}

/** Name-only form of an actor, with the Sample tag for sample personas. */
export function ActorName({ actor }: { actor: Actor }) {
  const t = useTranslations("App.Domain.people");
  const tSample = useTranslations("MetaLabels.provenance.sample");
  const user = useUser(actor.type === "human" ? actor.userId : undefined);
  const session = useSession();
  if (actor.type === "ai") return <span className="font-semibold text-fg">{t("demoAi")}</span>;
  if (actor.type === "system") return <span className="font-semibold text-fg">KARSAVENA</span>;
  if (!user) return <span className="font-semibold text-fg">{t("unknownMember")}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-semibold text-fg">{session?.userId === user.id ? t("you") : user.name}</span>
      {user.isSample ? (
        <Badge tone="outline" size="sm" icon={FlaskConical}>
          {tSample("label")}
        </Badge>
      ) : null}
    </span>
  );
}

/** Plain display name helper for strings (toasts, aria labels). */
export function useDisplayName(userId: ID | undefined) {
  const t = useTranslations("App.Domain.people");
  const user = useUser(userId);
  const session = useSession();
  if (!user) return t("unknownMember");
  if (session?.userId === user.id) return t("youLower");
  return user.isSample ? t("sampleSuffix", { name: user.name }) : user.name;
}
