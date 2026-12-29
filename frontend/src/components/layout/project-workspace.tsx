"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Suspense, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Eye, FolderSearch, MoreHorizontal, Pencil, Trash2, UsersRound } from "lucide-react";
import { AvatarGroup } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { tabsTriggerVariants } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { AssistantPanel, AssistantToggle } from "@/components/assistant/assistant-panel";
import { SampleBanner } from "@/components/domain/sample-banner";
import { StageTrack } from "@/components/domain/stage-track";
import { useIsWide } from "@/lib/hooks/use-client-values";
import { useMetaText } from "@/i18n/meta";
import { WORKSPACE_SECTIONS } from "@/lib/meta";
import { pendingReviews } from "@/lib/store/derive";
import { useCan, useHydrated, usePreferences, useProject, useProjectRole, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Project } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { ProjectMark } from "./project-mark";
import { ProjectSettingsDialog } from "./project-settings-dialog";

/* ------------------------------------------------------------------ */
/* Section tabs                                                        */
/* ------------------------------------------------------------------ */

function sectionFromPath(pathname: string | null, projectId: string) {
  if (!pathname) return null;
  const rest = pathname.slice(`/projects/${projectId}`.length).replace(/^\//, "");
  return rest.split("/")[0] ?? "";
}

function Tabs({ project, pathname }: { project: Project; pathname: string | null }) {
  const t = useTranslations("App.Shell.projectWorkspace");
  const tWorkspace = useTranslations("MetaLabels.workspace");
  const current = sectionFromPath(pathname, project.id);
  const pending = pendingReviews(project);
  const pendingBySegment = pending.reduce<Record<string, number>>((acc, p) => {
    acc[p.segment] = (acc[p.segment] ?? 0) + 1;
    return acc;
  }, {});
  return (
    <ul className="-mb-px flex gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {WORKSPACE_SECTIONS.map((section) => {
        const active = current === section.segment;
        const count = pendingBySegment[section.segment];
        const sectionKey = section.segment || "overview";
        return (
          <li key={section.segment} className="shrink-0">
            <Link
              href={`/projects/${project.id}${section.segment ? `/${section.segment}` : ""}`}
              aria-current={active ? "page" : undefined}
              className={cn(tabsTriggerVariants({ variant: "underline" }), "gap-2")}
            >
              <section.icon className="size-4" aria-hidden />
              <span>
                <span className="2xl:hidden">{tWorkspace(`${sectionKey}.shortLabel`)}</span>
                <span className="hidden 2xl:inline">{tWorkspace(`${sectionKey}.label`)}</span>
              </span>
              {count ? (
                <span
                  className="grid h-5 min-w-5 place-items-center rounded-full border border-dashed border-border-ai bg-brand-subtle px-1.5 text-caption font-semibold text-brand tabular"
                  title={count === 1 ? t("pendingTitleOne", { count }) : t("pendingTitleMany", { count })}
                >
                  {count}
                  <span className="sr-only">{t("pendingSr")}</span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function TabsWithPathname({ project }: { project: Project }) {
  return <Tabs project={project} pathname={usePathname()} />;
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

function ProjectHeader({ project, assistantOpen, onToggleAssistant }: { project: Project; assistantOpen: boolean; onToggleAssistant: () => void }) {
  const router = useRouter();
  const t = useTranslations("App.Shell.projectWorkspace");
  const tMeta = useMetaText();
  const tRole = useTranslations("MetaLabels.role");
  const users = useUsers();
  const { role, previewing } = useProjectRole(project.id);
  const canManage = useCan(project.id, "manage-project");
  const canDelete = useCan(project.id, "delete-project");
  const setProjectArchived = useAppStore((s) => s.setProjectArchived);
  const deleteProject = useAppStore((s) => s.deleteProject);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const people = project.members.map((m) => ({ name: users[m.userId]?.name ?? t("member"), tint: users[m.userId]?.avatarTint }));

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: t("myProjects"), href: "/projects" }, { label: project.title }]} />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <ProjectMark title={project.title} tint={project.tint} size="lg" />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-h2 text-fg md:text-h1">{project.title}</h1>
              {project.isSample ? <Badge tone="outline" size="md">{tMeta.label("provenance", "sample")}</Badge> : null}
              {project.archived ? <Badge tone="warning" size="md" icon={Archive}>{t("archived")}</Badge> : null}
            </div>
            {project.summary ? <p className="max-w-[72ch] text-body text-fg-secondary">{project.summary}</p> : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-caption text-fg-secondary">
              <span>{t(`visibility.${project.visibility}`)}</span>
              <span aria-hidden>·</span>
              <span>{t("yourRole", { role: role ? tRole(`${role}.label`) : t("roleNone") })}</span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:pt-1">
          <Link href={`/projects/${project.id}/team`} className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <span className="sr-only">{t("teamMembersSr")}</span>
            <AvatarGroup people={people} max={4} size="sm" />
          </Link>
          <AssistantToggle open={assistantOpen} onToggle={onToggleAssistant} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={t("projectOptions")} icon={MoreHorizontal} variant="secondary" size="sm" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem icon={Pencil} disabled={!canManage} onSelect={() => setEditOpen(true)}>
                {t("editDetails")}
              </DropdownMenuItem>
              <DropdownMenuItem icon={UsersRound} onSelect={() => router.push(`/projects/${project.id}/team`)}>
                {t("teamAndPermissions")}
              </DropdownMenuItem>
              <DropdownMenuItem
                icon={project.archived ? ArchiveRestore : Archive}
                disabled={!canManage}
                onSelect={() => {
                  void setProjectArchived(project.id, !project.archived)
                    .then(() => toast.success(project.archived ? t("restoredToast") : t("archivedToast"), {
                      description: project.archived ? undefined : t("archivedToastDesc"),
                    }))
                    .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
                }}
              >
                {project.archived ? t("restore") : t("archive")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem icon={Trash2} tone="danger" disabled={!canDelete} onSelect={() => setDeleteOpen(true)}>
                {t("deleteProject")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <StageTrack project={project} variant="compact" className="max-w-xl" />

      {previewing && role ? <RolePreviewBanner projectId={project.id} roleLabel={tRole(`${role}.label`)} /> : null}

      <ProjectSettingsDialog project={project} open={editOpen} onOpenChange={setEditOpen} />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tone="destructive"
        title={t("deleteTitle", { title: project.title })}
        description={t("deleteDescription")}
        confirmLabel={t("deleteProject")}
        onConfirm={() => {
          void deleteProject(project.id)
            .then(() => {
              toast.success(t("deletedToast"));
              router.push("/projects");
            })
            .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
        }}
      />
    </div>
  );
}

function RolePreviewBanner({ projectId, roleLabel }: { projectId: string; roleLabel: string }) {
  const t = useTranslations("App.Shell.projectWorkspace");
  const setViewAsRole = useAppStore((s) => s.setViewAsRole);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-warning-border bg-warning-soft px-4 py-2.5 text-small text-fg">
      <Eye className="size-4 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1">
        {t("previewBefore")}<span className="font-semibold">{roleLabel}</span>{t("previewAfter")}
      </span>
      <Button size="sm" variant="secondary" onClick={() => setViewAsRole(null)}>
        {t("exitPreview")}
      </Button>
      <span className="sr-only">{t("previewSr", { projectId })}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Workspace                                                           */
/* ------------------------------------------------------------------ */

export function WorkspaceSkeleton() {
  return (
    <div aria-busy="true">
      <div className="mx-auto w-full max-w-[1400px] space-y-4 px-4 pt-6 md:px-6 lg:px-8">
        <Skeleton className="h-4 w-40" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-sm" />
          <Skeleton className="h-8 w-64" />
        </div>
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-1.5 w-full max-w-xl" />
      </div>
      <div className="mt-6 border-b border-border">
        <div className="mx-auto flex max-w-[1400px] gap-6 px-4 pb-3 md:px-6 lg:px-8">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-20" />
          ))}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1400px] space-y-4 px-4 py-8 md:px-6 lg:px-8">
        <Skeleton className="h-6 w-48" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-48 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

function ProjectNotFound() {
  const t = useTranslations("App.Shell.projectWorkspace");
  return (
    <div className="mx-auto max-w-[960px] px-4 py-16 md:px-8">
      <EmptyState
        icon={FolderSearch}
        size="lg"
        title={t("notFoundTitle")}
        description={t("notFoundDescription")}
        action={
          <Button asChild>
            <Link href="/projects">{t("goToProjects")}</Link>
          </Button>
        }
        secondaryAction={
          <Button asChild variant="secondary">
            <Link href="/projects/new">{t("createProject")}</Link>
          </Button>
        }
      />
    </div>
  );
}

function ProjectLoadError({ projectId, message }: { projectId: string; message: string }) {
  const t = useTranslations("App.Shell.projectWorkspace");
  const loadProject = useAppStore((s) => s.loadProject);
  return (
    <EmptyState
      icon={FolderSearch}
      size="lg"
      title={t("notFoundTitle")}
      description={message}
      action={
        <Button onClick={() => void loadProject(projectId)}>{t("goToProjects")}</Button>
      }
      secondaryAction={
        <Button asChild variant="secondary">
          <Link href="/projects">{t("myProjects")}</Link>
        </Button>
      }
    />
  );
}

function Workspace({ children }: { children: React.ReactNode }) {
  const t = useTranslations("App.Shell.projectWorkspace");
  const { projectId } = useParams<{ projectId: string }>();
  const hydrated = useHydrated();
  const project = useProject(projectId);
  const { assistantOpen } = usePreferences();
  const setPreference = useAppStore((s) => s.setPreference);
  const setActiveProject = useAppStore((s) => s.setActiveProject);
  const loadProject = useAppStore((s) => s.loadProject);
  const loading = useAppStore((s) => s.loadingProjectId === projectId);
  const projectError = useAppStore((s) => s.projectError);
  const hasProject = useAppStore((s) => s.projects.some((p) => p.id === projectId));
  const isWide = useIsWide();

  useEffect(() => {
    if (!hydrated) return;
    if (!hasProject || !useAppStore.getState().details[projectId]) {
      void loadProject(projectId);
    }
  }, [hydrated, hasProject, projectId, loadProject]);

  useEffect(() => {
    if (project && useAppStore.getState().activeProjectId !== project.id) setActiveProject(project.id);
  }, [project, setActiveProject]);

  if (!hydrated) return <WorkspaceSkeleton />;
  if (!project) {
    if (loading) return <WorkspaceSkeleton />;
    if (projectError) {
      return (
        <div className="mx-auto max-w-[960px] px-4 py-16 md:px-8">
          <ProjectLoadError projectId={projectId} message={projectError} />
        </div>
      );
    }
    return <ProjectNotFound />;
  }

  const toggleAssistant = () => setPreference("assistantOpen", !assistantOpen);
  const closeAssistant = () => setPreference("assistantOpen", false);

  return (
    <div className="flex min-h-[calc(100dvh-68px)]">
      <div className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1400px] space-y-4 px-4 pt-6 md:px-6 lg:px-8">
          {project.isSample ? <SampleBanner /> : null}
          <ProjectHeader project={project} assistantOpen={assistantOpen} onToggleAssistant={toggleAssistant} />
        </div>
        <nav aria-label={t("sectionsAria")} className="mt-4 border-b border-border">
          <div className="mx-auto max-w-[1400px] px-4 md:px-6 lg:px-8">
            <Suspense fallback={<Tabs project={project} pathname={null} />}>
              <TabsWithPathname project={project} />
            </Suspense>
          </div>
        </nav>
        <div>{children}</div>
      </div>

      {isWide ? (
        assistantOpen ? (
          <aside
            id="project-assistant"
            className="sticky top-[68px] h-[calc(100dvh-68px)] w-[380px] shrink-0 border-l border-border"
          >
            <AssistantPanel projectId={project.id} onClose={closeAssistant} />
          </aside>
        ) : null
      ) : (
        <Sheet open={assistantOpen} onOpenChange={(open) => setPreference("assistantOpen", open)}>
          <SheetContent side="right" size="md" hideClose aria-describedby={undefined} className="p-0">
            <VisuallyHidden>
              <SheetTitle>{t("assistantTitle")}</SheetTitle>
            </VisuallyHidden>
            <div id="project-assistant" className="h-full">
              <AssistantPanel projectId={project.id} onClose={closeAssistant} />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

/** Client workspace for /projects/[projectId]/*. Must be rendered inside <Suspense> (reads URL params). */
export function ProjectWorkspace({ children }: { children: React.ReactNode }) {
  return <Workspace>{children}</Workspace>;
}

/** Use in workspace pages to get the current project (already guaranteed to exist by the workspace). */
export function useWorkspaceProject(): Project {
  const { projectId } = useParams<{ projectId: string }>();
  const project = useProject(projectId);
  if (!project) throw new Error("useWorkspaceProject must be used inside a project workspace");
  return project;
}
