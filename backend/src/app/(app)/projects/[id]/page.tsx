"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Select, Textarea } from "@/components/ui";
import { useSession } from "@/components/session-provider";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { IdeaView, ProjectView, ReferenceView } from "@/lib/ui/types";
import { IdeasTab } from "@/components/workspace/ideas-tab";
import { ReferencesTab } from "@/components/workspace/references-tab";
import { EvaluationsTab } from "@/components/workspace/evaluations-tab";
import { LineageTab } from "@/components/workspace/lineage-tab";
import { BlueprintsTab } from "@/components/workspace/blueprints-tab";
import { AssistantTab } from "@/components/workspace/assistant-tab";
import { CollaborationTab } from "@/components/workspace/collaboration-tab";
import { MembersTab } from "@/components/workspace/members-tab";

type TabKey = "ideas" | "concepts" | "references" | "evaluations" | "lineage" | "blueprints" | "assistant" | "collaboration" | "members";

const EDITOR_ROLES = ["owner", "admin", "editor"];
const MANAGER_ROLES = ["owner", "admin"];

export default function ProjectWorkspacePage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { user } = useSession();
  const [tab, setTab] = useState<TabKey>("ideas");

  const loader = useCallback(async () => {
    const [p, i, r] = await Promise.all([
      apiFetch<ProjectView>(`/api/projects/${projectId}`),
      apiFetch<IdeaView[]>(`/api/projects/${projectId}/ideas?pageSize=100&sort=updated_at&order=desc`),
      apiFetch<ReferenceView[]>(`/api/projects/${projectId}/references?pageSize=100&order=desc`).catch(() => ({ data: [] as ReferenceView[] })),
    ]);
    const ideaList = i.data;
    const conceptLists = await Promise.all(
      ideaList.map((idea) =>
        apiFetch<Array<{ id: string; title: string }>>(`/api/ideas/${idea.id}/concepts?pageSize=100`)
          .then((res) => res.data)
          .catch(() => [] as Array<{ id: string; title: string }>),
      ),
    );
    return {
      project: p.data,
      ideas: ideaList,
      references: r.data,
      concepts: conceptLists.flat(),
    };
  }, [projectId]);
  const { data, loading, error: loadError, reload } = useApiQuery(loader);
  const project = data?.project ?? null;
  const ideas = useMemo(() => data?.ideas ?? [], [data?.ideas]);
  const references = data?.references ?? [];
  const allConcepts = data?.concepts ?? [];

  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState("draft");
  const [saving, setSaving] = useState(false);

  const canEdit = project ? EDITOR_ROLES.includes(project.role) : false;
  const canManage = project ? MANAGER_ROLES.includes(project.role) : false;
  const isOwner = project?.role === "owner";

  async function deleteProject() {
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}`, { method: "DELETE" });
      router.replace("/projects");
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const ideaOptions = useMemo(() => ideas.map((i) => ({ id: i.id, title: i.title })), [ideas]);
  const referenceCount = references.length;

  function startEdit() {
    if (!project) return;
    setEditName(project.name);
    setEditDescription(project.description ?? "");
    setEditStatus(project.status);
    setEditing(true);
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!project) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: {
          name: editName.trim(),
          description: editDescription.trim() || null,
          status: editStatus,
        },
      });
      setEditing(false);
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !project) {
    return <Loading label="Loading project…" />;
  }
  if (!project) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error ?? loadError ?? "Project not found."}</Alert>
        <Link href="/projects" className="text-sm text-sky-700 underline dark:text-sky-300">
          Back to projects
        </Link>
      </div>
    );
  }
  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "ideas", label: "Ideas" },
    { key: "concepts", label: `Concepts (${allConcepts.length})` },
    { key: "references", label: `References (${referenceCount})` },
    { key: "evaluations", label: "Evaluations & evidence" },
    { key: "lineage", label: "Lineage graph" },
    { key: "blueprints", label: "Blueprints" },
    { key: "assistant", label: "Assistant" },
    { key: "collaboration", label: "Collaboration" },
    { key: "members", label: "Members" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={project.name}
        description={
          <span>
            <Badge tone={project.status === "active" ? "success" : project.status === "archived" ? "neutral" : "info"}>
              {titleCase(project.status)}
            </Badge>{" "}
            <Badge tone="neutral">Your role: {titleCase(project.role)}</Badge>{" "}
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Updated {formatDateTime(project.updatedAt)}
            </span>
          </span>
        }
        actions={
          <>
            <Link href="/projects" className="text-sm text-sky-700 underline dark:text-sky-300">
              All projects
            </Link>
            {canManage && !editing ? (
              <Button size="sm" variant="secondary" onClick={startEdit}>
                Edit project
              </Button>
            ) : null}
            {isOwner && !editing ? (
              confirmDelete ? (
                <>
                  <Button size="sm" variant="danger" disabled={deleting} onClick={() => void deleteProject()}>
                    {deleting ? "Deleting…" : "Confirm delete project"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
                  Delete project
                </Button>
              )
            ) : null}
          </>
        }
      />

      {project.description ? (
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{project.description}</p>
      ) : null}
      {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}

      {editing ? (
        <Card title="Edit project">
          <form onSubmit={(e) => void saveEdit(e)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="edit-project-name">
              <Input id="edit-project-name" required maxLength={200} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </Field>
            <Field label="Status" htmlFor="edit-project-status">
              <Select id="edit-project-status" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description" htmlFor="edit-project-description">
                <Textarea id="edit-project-description" maxLength={5000} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
              </Field>
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <nav className="flex flex-wrap gap-1 border-b border-neutral-200 pb-1 dark:border-neutral-800" aria-label="Project sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            aria-current={tab === t.key ? "page" : undefined}
            className={`rounded-t-md px-3 py-1.5 text-sm font-medium ${
              tab === t.key
                ? "border-b-2 border-sky-600 text-sky-800 dark:text-sky-300"
                : "text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "ideas" ? <IdeasTab projectId={projectId} canEdit={canEdit} /> : null}
      {tab === "concepts" ? (
        <Card title="Concepts in this project" subtitle="Concepts are created under an idea (Concepts section of an idea page) or generated with AI there.">
          {project.id && ideas.length === 0 ? (
            <Empty>Create an idea first; concepts belong to an idea.</Empty>
          ) : allConcepts.length === 0 ? (
            <Empty>No concepts yet. Open an idea to add or generate concepts.</Empty>
          ) : (
            <ul className="space-y-2">
              {allConcepts.map((c) => (
                <li key={c.id} className="rounded-md border border-neutral-200 p-2 text-sm dark:border-neutral-800">
                  <a href={`/projects/${projectId}/concepts/${c.id}`} className="font-medium text-sky-700 hover:underline dark:text-sky-300">
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
      {tab === "references" ? <ReferencesTab projectId={projectId} canEdit={canEdit} ideas={ideaOptions} /> : null}
      {tab === "evaluations" ? <EvaluationsTab projectId={projectId} canEdit={canEdit} concepts={allConcepts} /> : null}
      {tab === "lineage" ? <LineageTab projectId={projectId} /> : null}
      {tab === "blueprints" ? (
        <BlueprintsTab projectId={projectId} canEdit={canEdit} ideas={ideaOptions} concepts={allConcepts} />
      ) : null}
      {tab === "assistant" ? <AssistantTab projectId={projectId} canAsk={canEdit} ideas={ideaOptions} /> : null}
      {tab === "collaboration" ? (
        <CollaborationTab
          projectId={projectId}
          targets={{ ideas: ideaOptions, concepts: allConcepts }}
          currentUserId={user?.id ?? ""}
          canManage={canManage}
        />
      ) : null}
      {tab === "members" ? (
        <MembersTab
          projectId={projectId}
          canManage={canManage}
          currentUserId={user?.id ?? ""}
          currentUserRole={project.role}
        />
      ) : null}
    </div>
  );
}
