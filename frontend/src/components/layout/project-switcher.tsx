"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, FolderKanban, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useMetaText } from "@/i18n/meta";
import { useActiveProject, useProjects } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { cn } from "@/lib/utils";
import { ProjectMark } from "./project-mark";

/** Shows the active project (the one module shortcuts open) and switches it. */
export function ProjectSwitcher({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const router = useRouter();
  const t = useTranslations("App.Shell.projectSwitcher");
  const tCommon = useTranslations("App.Shell.common");
  const tMeta = useMetaText();
  const projects = useProjects();
  const active = useActiveProject();
  const setActiveProject = useAppStore((s) => s.setActiveProject);

  if (!projects.length) {
    return (
      <Link
        href="/projects/new"
        onClick={onNavigate}
        className={cn(
          "flex h-11 items-center gap-2 rounded-sm border border-dashed border-border-control px-3 text-small font-semibold text-fg-secondary hover:border-brand hover:text-brand",
          collapsed && "justify-center px-0",
        )}
        aria-label={collapsed ? t("createFirst") : undefined}
      >
        <Plus className="size-4" aria-hidden />
        {collapsed ? null : t("createFirst")}
      </Link>
    );
  }

  const trigger = (
    <DropdownMenuTrigger
      className={cn(
        "flex h-12 w-full min-w-0 items-center gap-2.5 rounded-sm border border-border bg-surface px-2 text-left shadow-xs transition-colors hover:border-border-strong",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=open]:border-border-control",
        collapsed && "h-11 justify-center border-transparent bg-transparent px-0 shadow-none",
      )}
      aria-label={collapsed ? t("currentProjectAria", { title: active?.title ?? t("none") }) : undefined}
    >
      {active ? <ProjectMark title={active.title} tint={active.tint} /> : null}
      {collapsed ? null : (
        <>
          <span className="min-w-0 flex-1">
            <span className="block text-caption text-fg-secondary">{t("currentProject")}</span>
            <span className="block truncate text-small font-semibold text-fg">{active?.title}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-fg-secondary" aria-hidden />
        </>
      )}
    </DropdownMenuTrigger>
  );

  return (
    <DropdownMenu>
      {collapsed ? (
        <Tooltip content={t("projectTooltip", { title: active?.title ?? "" })} side="right">
          {trigger}
        </Tooltip>
      ) : (
        trigger
      )}
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>{t("switchProject")}</DropdownMenuLabel>
        {projects.slice(0, 8).map((p) => (
          <DropdownMenuItem
            key={p.id}
            onSelect={() => {
              setActiveProject(p.id);
              onNavigate?.();
              router.push(`/projects/${p.id}`);
            }}
          >
            <ProjectMark title={p.title} tint={p.tint} size="sm" />
            <span className="min-w-0 flex-1 truncate">{p.title}</span>
            {p.isSample ? <span className="text-caption text-fg-secondary">{tMeta.label("provenance", "sample")}</span> : null}
            {p.id === active?.id ? <Check className="size-4 text-brand" aria-label={t("current")} /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={FolderKanban} onSelect={() => { onNavigate?.(); router.push("/projects"); }}>
          {t("allProjects")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={Plus} onSelect={() => { onNavigate?.(); router.push("/projects/new"); }}>
          {tCommon("newProject")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
