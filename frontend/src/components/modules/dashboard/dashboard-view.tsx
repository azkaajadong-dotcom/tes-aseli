"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, Bell, CircleHelp, FolderPlus, Plus, Sparkles, UserRound } from "lucide-react";
import { PageContainer, Section } from "@/components/layout/page";
import { ActivityTimeline } from "@/components/domain/activity-timeline";
import { RelativeTime } from "@/components/domain/relative-time";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useCurrentUser, useProjects, useUnreadNotificationCount } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { pendingReviews, stageSummary } from "@/lib/store/derive";
import { ProjectCard } from "./project-card";

export function DashboardView() {
  const t = useTranslations("App.Overview.dashboard");
  const tCommon = useTranslations("App.Overview.common");
  const user = useCurrentUser();
  const projects = useProjects();
  const notifications = useAppStore((s) => s.notifications);
  const unread = useUnreadNotificationCount();

  const rows = projects.map((p) => ({ p, stages: stageSummary(p), pending: pendingReviews(p).length }));
  const recent = rows.slice().sort((a, b) => b.p.updatedAt.localeCompare(a.p.updatedAt)).slice(0, 3);
  const needing = rows.filter((r) => r.pending > 0).sort((a, b) => b.pending - a.pending);
  const activity = rows
    .flatMap(({ p }) => p.activity.map((e) => ({ ...e, projectId: p.id })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  return (
    <PageContainer className="space-y-8">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-h2 text-fg md:text-h1">
            {t("greeting")}, {user?.name?.split(" ")[0] ?? t("anonymousName")}
          </h1>
          <p className="mt-1 max-w-[68ch] text-body text-fg-secondary">
            {projects.length
              ? t("subtitle")
              : t("subtitleEmpty")}
          </p>
        </div>
        <Button asChild leadingIcon={Plus}>
          <Link href="/projects/new">{tCommon("newProject")}</Link>
        </Button>
      </header>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <Section
            id="recent"
            title={t("projectsTitle")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href="/projects">{t("allProjects")} <ArrowRight aria-hidden /></Link>
              </Button>
            }
          >
            {projects.length ? (
              <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {recent.map(({ p }) => (
                  <li key={p.id}>
                    <ProjectCard project={p} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                size="lg"
                icon={FolderPlus}
                title={tCommon("noProjectsTitle")}
                description={t("emptyDescription")}
                action={<Button asChild leadingIcon={Plus}><Link href="/projects/new">{tCommon("createFirst")}</Link></Button>}
                secondaryAction={<Button asChild variant="secondary"><Link href="/how-it-works">{t("seeHowItWorks")}</Link></Button>}
              />
            )}
          </Section>
        </div>

        <div className="space-y-8">
          <Section id="review" title={t("reviewTitle")} description={t("reviewDescription")}>
            {needing.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                {needing.map(({ p, pending }) => (
                  <li key={p.id}>
                    <Link href={`/projects/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                      <Sparkles className="size-4 shrink-0 text-brand" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-small font-semibold text-fg">{p.title}</span>
                        <span className="block text-caption text-fg-secondary">{pending === 1 ? t("reviewItemOne", { count: pending }) : t("reviewItemOther", { count: pending })}</span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-fg-secondary" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Card padding="md" className="flex items-center gap-3">
                <Sparkles className="size-5 shrink-0 text-fg-secondary" aria-hidden />
                <p className="text-small text-fg-secondary">{t("reviewEmpty")}</p>
              </Card>
            )}
          </Section>

          <Section
            id="notifications"
            title={t("notificationsTitle")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href="/notifications">{unread ? t("viewAllUnread", { count: unread }) : t("viewAll")}</Link>
              </Button>
            }
          >
            {notifications.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                {notifications.slice(0, 4).map((n) => (
                  <li key={n.id} className="px-4 py-3">
                    <Link href={n.href ?? "/notifications"} className="block">
                      <span className="flex items-start gap-2">
                        <Bell className={n.read ? "mt-0.5 size-3.5 shrink-0 text-fg-muted" : "mt-0.5 size-3.5 shrink-0 text-brand"} aria-hidden />
                        <span className="min-w-0">
                          <span className="block text-small font-semibold text-fg">{n.title}</span>
                          <span className="block text-caption text-fg-secondary"><RelativeTime date={n.createdAt} /></span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Card padding="md"><p className="text-small text-fg-secondary">{t("notificationsEmpty")}</p></Card>
            )}
          </Section>

          <Section id="shortcuts" title={t("getStarted")}>
            <ul className="grid gap-2">
              {[
                { href: "/how-it-works", icon: CircleHelp, label: t("shortcutHow") },
                { href: "/discover", icon: Sparkles, label: t("shortcutDiscover") },
                { href: "/lineage", icon: ArrowRight, label: t("shortcutLineage") },
                { href: "/community", icon: UserRound, label: t("shortcutCommunity") },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2.5 text-small font-medium text-fg hover:border-border-strong">
                    <l.icon className="size-4 text-fg-secondary" aria-hidden />
                    {l.label}
                    <ArrowRight className="ml-auto size-4 text-fg-secondary" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>

      {activity.length ? (
        <Section id="activity" title={t("activityTitle")}>
          <Card padding="md">
            <div className="grid gap-x-10 md:grid-cols-2">
              <ActivityTimeline events={activity.filter((_, i) => i % 2 === 0)} limit={4} />
              <ActivityTimeline events={activity.filter((_, i) => i % 2 === 1)} limit={4} />
            </div>
          </Card>
        </Section>
      ) : null}
    </PageContainer>
  );
}
