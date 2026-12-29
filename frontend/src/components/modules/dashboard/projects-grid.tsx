"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { FolderKanban, FolderPlus, Plus, Search } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { ProjectSettingsDialog } from "@/components/layout/project-settings-dialog";
import { useProjects } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Project } from "@/lib/store/types";
import { ProjectCard } from "./project-card";

/** My Projects: active and archived projects with search. */
export function ProjectsGrid() {
  const t = useTranslations("App.Overview.grid");
  const tCommon = useTranslations("App.Overview.common");
  const tCard = useTranslations("App.Overview.card");
  const tUi = useTranslations("Ui");
  const all = useProjects({ includeArchived: true });
  const deleteProject = useAppStore((s) => s.deleteProject);
  const setProjectArchived = useAppStore((s) => s.setProjectArchived);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("active");
  const [editing, setEditing] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);

  const active = all.filter((p) => !p.archived);
  const archived = all.filter((p) => p.archived);
  const q = query.trim().toLowerCase();
  const filter = (list: Project[]) => (q ? list.filter((p) => `${p.title} ${p.summary}`.toLowerCase().includes(q)) : list);
  const shown = filter(tab === "archived" ? archived : active);

  return (
    <PageContainer>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild leadingIcon={Plus}>
            <Link href="/projects/new">{tCommon("newProject")}</Link>
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="active" count={active.length}>{t("active")}</TabsTrigger>
            <TabsTrigger value="archived" count={archived.length}>{t("archived")}</TabsTrigger>
          </TabsList>
          <div className="w-full sm:w-72">
            <SearchInput value={query} onValueChange={setQuery} placeholder={t("searchPlaceholder")} aria-label={t("searchAria")} size="sm" />
          </div>
        </div>
        <TabsContent value="active" className="pt-5">
          {active.length === 0 ? (
            <EmptyState
              size="lg"
              icon={FolderKanban}
              title={tCommon("noProjectsTitle")}
              description={t("emptyDescription")}
              action={<Button asChild leadingIcon={FolderPlus}><Link href="/projects/new">{tCommon("createFirst")}</Link></Button>}
            />
          ) : shown.length === 0 ? (
            <EmptyState icon={FolderKanban} title={t("noMatchTitle")} description={t("noMatchDescription")} action={<Button variant="secondary" onClick={() => setQuery("")}>{tUi("clearSearch")}</Button>} />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {shown.map((p) => (
                <li key={p.id}>
                  <ProjectCard project={p} canManage canDelete onEdit={() => setEditing(p)} onDelete={() => setDeleting(p)} />
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
        <TabsContent value="archived" className="pt-5">
          {archived.length === 0 ? (
            <EmptyState icon={FolderKanban} title={t("nothingArchivedTitle")} description={t("nothingArchivedDescription")} />
          ) : shown.length === 0 ? (
            <EmptyState icon={FolderKanban} title={t("noArchivedMatchTitle")} action={<Button variant="secondary" onClick={() => setQuery("")}>{tUi("clearSearch")}</Button>} />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {shown.map((p) => (
                <li key={p.id}>
                  <ProjectCard
                    project={p}
                    canManage
                    canDelete
                    onEdit={() => setEditing(p)}
                    onDelete={() => setDeleting(p)}
                    className="opacity-90"
                  />
                  <div className="mt-2 flex justify-end">
                    <Button size="sm" variant="ghost" onClick={() => { void setProjectArchived(p.id, false).then(() => toast.success(t("restoredToast", { title: p.title }))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}>
                      {t("restore")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      {editing ? <ProjectSettingsDialog project={editing} open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} /> : null}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        tone="destructive"
        title={t("deleteTitle", { title: deleting?.title ?? "" })}
        description={t("deleteDescription")}
        confirmLabel={tCard("deleteProject")}
        onConfirm={() => { if (deleting) { void deleteProject(deleting.id).then(() => toast.success(t("deletedToast", { title: deleting.title }))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); } setDeleting(null); }}
      />
    </PageContainer>
  );
}
