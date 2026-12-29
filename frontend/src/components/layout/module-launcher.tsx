"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { ArrowRight, FileText, FolderPlus, Network, Scale, Shuffle, Telescope, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useActiveProject, useHydrated, useProjects } from "@/lib/store/hooks";
import { PageContainer, PageHeader } from "./page";
import { ProjectMark } from "./project-mark";
import { ShellSkeleton } from "./shell-skeleton";

/** Icon names are passed from server pages (functions cannot cross the server → client boundary). */
const LAUNCHER_ICONS = {
  studio: Shuffle,
  references: Telescope,
  lineage: Network,
  evaluation: Scale,
  blueprint: FileText,
} as const;

export type LauncherIcon = keyof typeof LAUNCHER_ICONS;

/**
 * Module shortcuts in the main navigation (Innovation Studio, Reference Discovery…)
 * open that module for the current project. Without one, people pick a project here.
 */
export function ModuleLauncher({
  segment,
  icon,
}: {
  segment: LauncherIcon;
  icon: LauncherIcon;
}) {
  const t = useTranslations("AppLauncher");
  const title = t(`modules.${icon}.title`);
  const description = t(`modules.${icon}.description`);
  const Icon: LucideIcon = LAUNCHER_ICONS[icon];
  const router = useRouter();
  const hydrated = useHydrated();
  const projects = useProjects();
  const active = useActiveProject();

  useEffect(() => {
    if (hydrated && active && projects.length === 1) router.replace(`/projects/${active.id}/${segment}`);
  }, [hydrated, active, projects.length, router, segment]);

  if (!hydrated) return <ShellSkeleton />;

  return (
    <PageContainer width="narrow">
      <PageHeader title={title} description={description} />
      {projects.length === 0 ? (
        <EmptyState
          icon={Icon}
          size="lg"
          title={t("noProject")}
          description={t("noProjectHint", { module: title })}
          action={
            <Button asChild leadingIcon={FolderPlus}>
              <Link href="/projects/new">
                <FolderPlus aria-hidden />
                {t("createProject")}
              </Link>
            </Button>
          }
        />
      ) : (
        <section aria-labelledby="pick-project">
          <h2 id="pick-project" className="mb-3 text-h4 text-fg">
            {t("chooseProject")}
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface shadow-xs">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}/${segment}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <ProjectMark title={p.title} tint={p.tint} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold text-fg">
                      {p.title}
                      {p.id === active?.id ? <span className="ml-2 text-caption font-normal text-fg-secondary">{t("current")}</span> : null}
                    </span>
                    <span className="block truncate text-small text-fg-secondary">{p.summary || t("noSummary")}</span>
                  </span>
                  <ArrowRight className="size-4 text-fg-secondary" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageContainer>
  );
}
