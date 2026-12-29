"use client";

import { useTranslations } from "next-intl";
import { History } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import type { ActivityEvent } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { RelativeTime } from "./relative-time";
import { TraceText } from "./trace-id";
import { ActorAvatar, ActorName } from "./user-chip";

/** Chronological activity with clear human vs AI attribution. */
export function ActivityTimeline({
  events,
  projectId,
  limit,
  className,
  emptyDescription,
}: {
  events: ActivityEvent[];
  projectId?: string;
  limit?: number;
  className?: string;
  emptyDescription?: string;
}) {
  const t = useTranslations("App.Domain.activity");
  const list = typeof limit === "number" ? events.slice(0, limit) : events;
  if (!list.length)
    return (
      <EmptyState
        icon={History}
        title={t("emptyTitle")}
        description={emptyDescription ?? t("emptyDescription")}
        size="sm"
      />
    );
  return (
    <ol className={cn("space-y-0", className)}>
      {list.map((event, index) => (
        <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
          {index < list.length - 1 ? <span aria-hidden className="absolute top-8 bottom-1 left-3 w-px bg-border" /> : null}
          <div className="relative z-10 shrink-0 pt-0.5">
            <ActorAvatar actor={event.actor} size="sm" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-small">
              <ActorName actor={event.actor} />
            </p>
            <p className="mt-0.5 text-small text-fg">
              <TraceText text={event.summary} projectId={projectId} />
            </p>
            <p className="mt-0.5 text-caption text-fg-secondary">
              <RelativeTime date={event.at} />
              {event.actor.type === "ai" ? t("aiNote") : null}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
