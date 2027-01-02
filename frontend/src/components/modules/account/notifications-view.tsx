"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, BellOff, Check, CheckCheck, Trash2 } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Alert } from "@/components/ui/alert";
import { RelativeTime } from "@/components/domain/relative-time";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChip } from "@/components/ui/filter-chip";
import { toast } from "@/components/ui/toast";
import { useAppStore } from "@/lib/store/store";
import type { NotificationType } from "@/lib/store/types";
import { cn } from "@/lib/utils";

const FILTERS: (NotificationType | "all")[] = ["all", "ai", "decision", "comment", "feedback", "invitation", "member", "system"];

export function NotificationsView() {
  const t = useTranslations("App.Account.notifications");
  const notifications = useAppStore((s) => s.notifications);
  const markRead = useAppStore((s) => s.markNotificationRead);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const clear = useAppStore((s) => s.clearNotifications);
  const [filter, setFilter] = useState<NotificationType | "all">("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const unread = notifications.filter((n) => !n.read).length;
  const list = notifications.filter((n) => filter === "all" || n.type === filter);
  const typeLabel = (type: NotificationType) => t(`type.${type}`);

  return (
    <PageContainer width="narrow">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button variant="secondary" leadingIcon={CheckCheck} size="sm" disabled={!unread} onClick={() => { markAll(); toast.success(t("markAllToast")); }}>
              {t("markAll")}
            </Button>
            <Button variant="ghost" leadingIcon={Trash2} size="sm" disabled={!notifications.length} onClick={() => setConfirmClear(true)}>
              {t("clearAll")}
            </Button>
          </>
        }
      />
      <Alert tone="info" className="mb-4" title={t("localNoticeTitle")}>
        {t("localNoticeBody")}
      </Alert>

      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filterAria")}>
        {FILTERS.map((f) => (
          <FilterChip key={f} pressed={filter === f} onPressedChange={(p) => setFilter(p ? f : "all")} count={f === "all" ? notifications.length : notifications.filter((n) => n.type === f).length}>
            {f === "all" ? t("all") : typeLabel(f)}
          </FilterChip>
        ))}
      </div>
      {list.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {list.map((n) => {
            const inner = (
              <>
                <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-border-strong" : "bg-brand")} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-body font-semibold text-fg">{n.title}</span>
                    {!n.read ? <span className="text-caption font-semibold text-brand">{t("unread")}</span> : null}
                    <span className="text-caption text-fg-secondary">· {typeLabel(n.type)}</span>
                  </span>
                  {n.body ? <span className="mt-0.5 block text-small text-fg-secondary">{n.body}</span> : null}
                  <span className="mt-1 block text-caption text-fg-secondary"><RelativeTime date={n.createdAt} /></span>
                </span>
              </>
            );
            return (
              <li key={n.id} className={cn("flex items-start gap-3 px-4 py-3", !n.read && "bg-brand-subtle")}>
                {n.href ? (
                  <Link href={n.href} onClick={() => markRead(n.id)} className="flex min-w-0 flex-1 items-start gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
                    {inner}
                  </Link>
                ) : (
                  <button type="button" onClick={() => markRead(n.id)} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    {inner}
                  </button>
                )}
                {!n.read ? (
                  <Button size="sm" variant="ghost" leadingIcon={Check} onClick={() => markRead(n.id)} aria-label={t("markReadAria", { title: n.title })}>
                    {t("read")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState size="lg" icon={BellOff} title={filter === "all" ? t("empty.allTitle") : t("empty.filterTitle")} description={filter === "all" ? t("empty.allDescription") : t("empty.filterDescription")} action={filter !== "all" ? <Button variant="secondary" onClick={() => setFilter("all")}>{t("empty.showAll")}</Button> : undefined} />
      )}
      <p className="mt-4 flex items-center gap-1.5 text-caption text-fg-secondary"><Bell className="size-3.5" aria-hidden /> {t("footnote")}</p>
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        tone="destructive"
        title={t("confirmClear.title")}
        description={t("confirmClear.description")}
        confirmLabel={t("clearAll")}
        onConfirm={() => { clear(); toast.success(t("confirmClear.clearedToast")); setConfirmClear(false); }}
      />
    </PageContainer>
  );
}
