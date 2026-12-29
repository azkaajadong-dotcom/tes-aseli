"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RelativeTime } from "@/components/domain/relative-time";
import { useUnreadNotificationCount } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { cn } from "@/lib/utils";

export function NotificationsPopover() {
  const t = useTranslations("App.Shell.notifications");
  const notifications = useAppStore((s) => s.notifications);
  const unread = useUnreadNotificationCount();
  const markRead = useAppStore((s) => s.markNotificationRead);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const latest = notifications.slice(0, 6);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton
          label={unread ? t("unreadLabel", { count: unread }) : t("label")}
          icon={Bell}
          tooltip={false}
          indicator={
            unread ? (
              <span className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-brand-solid px-1 text-[0.625rem] leading-4 font-bold text-on-brand tabular">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null
          }
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-body font-semibold text-fg">{t("label")}</h2>
          {unread ? (
            <Button variant="link" size="sm" onClick={markAll}>
              {t("markAll")}
            </Button>
          ) : null}
        </div>
        {latest.length ? (
          <ul className="max-h-96 divide-y divide-border overflow-y-auto">
            {latest.map((n) => {
              const body = (
                <>
                  <span className="flex items-start gap-2">
                    <span
                      aria-hidden
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand")}
                    />
                    <span className="min-w-0">
                      <span className="block text-small font-semibold text-fg">
                        {n.title}
                        {!n.read ? <span className="sr-only">{t("unreadSr")}</span> : null}
                      </span>
                      {n.body ? <span className="mt-0.5 block text-small text-fg-secondary">{n.body}</span> : null}
                      <span className="mt-1 block text-caption text-fg-secondary">
                        <RelativeTime date={n.createdAt} />
                      </span>
                    </span>
                  </span>
                </>
              );
              return (
                <li key={n.id}>
                  {n.href ? (
                    <Link
                      href={n.href}
                      onClick={() => markRead(n.id)}
                      className="block px-4 py-3 hover:bg-hover-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      {body}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => markRead(n.id)} className="block w-full px-4 py-3 text-left hover:bg-hover-raised">
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-6">
            <EmptyState icon={BellOff} title={t("emptyTitle")} description={t("emptyDescription")} size="sm" />
          </div>
        )}
        <div className="border-t border-border p-2">
          <Button asChild variant="ghost" size="sm" fullWidth>
            <Link href="/notifications">{t("viewAll")}</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
