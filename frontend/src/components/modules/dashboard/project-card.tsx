"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, FlaskConical, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { ProjectMark } from "@/components/layout/project-mark";
import { RelativeTime } from "@/components/domain/relative-time";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { StageTrack } from "@/components/domain/stage-track";
import { projectCounts, stageSummary } from "@/lib/store/derive";
import type { Project } from "@/lib/store/types";
import { useMetaText } from "@/i18n/meta";
import { cn } from "@/lib/utils";

/** Project card: current stage, derived progress and counts. The whole card links to the overview. */
export function ProjectCard({ project, onEdit, onDelete, canManage, canDelete, className }: { project: Project; onEdit?: () => void; onDelete?: () => void; canManage?: boolean; canDelete?: boolean; className?: string }) {
  const t = useTranslations("App.Overview.card");
  const tStage = useTranslations("MetaLabels.stage");
  const mt = useMetaText();
  const counts = projectCounts(project);
  const { current } = stageSummary(project);
  return (
    <Card as="article" padding="md" interactive className={cn("relative flex flex-col gap-3", project.archived && "opacity-75", className)}>
      <div className="flex items-start gap-3">
        <ProjectMark title={project.title} tint={project.tint} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-h4 text-fg">
            <Link href={`/projects/${project.id}`} className="rounded-xs hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring after:absolute after:inset-0 after:content-['']">
              {project.title}
            </Link>
            {project.isSample ? <Badge tone="outline" size="sm" icon={FlaskConical}>{mt.label("provenance", "sample")}</Badge> : null}
            {project.archived ? <Badge tone="warning" size="sm">{t("archived")}</Badge> : null}
          </h3>
          <p className="mt-0.5 line-clamp-2 text-small text-fg-secondary">{project.summary || t("noSummary")}</p>
        </div>
        {onEdit || onDelete ? (
          <div className="relative z-10">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton label={t("optionsFor", { title: project.title })} icon={MoreHorizontal} size="sm" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem icon={Pencil} disabled={!canManage} onSelect={() => onEdit?.()}>{t("editDetails")}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem icon={Trash2} tone="danger" disabled={!canDelete} onSelect={() => onDelete?.()}>{t("deleteProject")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      <StageTrack project={project} variant="compact" />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-fg-secondary">
        <span className="inline-flex items-center gap-1">
          {t("updated")} <RelativeTime date={project.updatedAt} />
        </span>
        {current ? <span className="ml-auto">{t("next", { label: tStage(current.key) })}</span> : <span className="ml-auto">{t("allStagesStarted")}</span>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-caption text-fg-secondary">
        <span><span className="font-semibold text-fg tabular">{counts.references}</span> {t("references")}</span>
        <span><span className="font-semibold text-fg tabular">{counts.concepts}</span> {t("concepts")}</span>
        <span><span className="font-semibold text-fg tabular">{counts.decisions}</span> {t("decisions")}</span>
        <span><span className="font-semibold text-fg tabular">{counts.evidence}</span> {t("evidence")}</span>
        <span className="ml-auto inline-flex items-center gap-1 font-semibold text-brand">{t("open")} <ArrowRight className="size-3.5" aria-hidden /></span>
      </div>
    </Card>
  );
}
