"use client";

import { useCallback, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, Badge, Button, Card, Empty, Field, Input, Loading, PageHeader, Select, Textarea } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";

interface ProjectItem {
  id: string;
  name: string;
  description: string | null;
  status: string;
  role: string;
  updatedAt: string;
}

export default function ProjectsPage() {
  const projectsLoader = useCallback(
    () => apiFetch<ProjectItem[]>("/api/projects?sort=updated_at&order=desc&pageSize=100").then((r) => r.data),
    [],
  );
  const { data: projectsData, loading, error: loadError, reload } = useApiQuery(projectsLoader);
  const projects = projectsData ?? [];
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("draft");
  const [creating, setCreating] = useState(false);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await apiFetch<ProjectItem>("/api/projects", {
        method: "POST",
        body: {
          name: name.trim(),
          description: description.trim() || undefined,
          status,
        },
      });
      setName("");
      setDescription("");
      setStatus("draft");
      reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Every project is a workspace for evolving ideas with traceable lineage, evidence and human decisions."
      />

      <Card title="New project" subtitle="You become the owner; invite collaborators afterwards.">
        {error || loadError ? <Alert tone="error">{error ?? loadError}</Alert> : null}
        <form onSubmit={(e) => void handleCreate(e)} className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="project-name">
            <Input
              id="project-name"
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Solar backpack exploration"
            />
          </Field>
          <Field label="Status" htmlFor="project-status">
            <Select id="project-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description (optional)" htmlFor="project-description">
              <Textarea
                id="project-description"
                value={description}
                maxLength={5000}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={creating || name.trim().length === 0}>
              {creating ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </Card>

      <div className="space-y-3">
        {loading ? <Loading label="Loading projects…" /> : null}
        {!loading && projects.length === 0 ? (
          <Empty>No projects yet. Create your first project above.</Empty>
        ) : null}
        {projects.map((project) => (
          <Link
            key={project.id}
            href={`/projects/${project.id}`}
            className="block rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-sky-300 dark:border-neutral-800 dark:bg-neutral-950 dark:hover:border-sky-700"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{project.name}</h2>
                {project.description ? (
                  <p className="mt-1 line-clamp-2 text-sm text-neutral-600 dark:text-neutral-400">
                    {project.description}
                  </p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={project.status === "active" ? "success" : project.status === "archived" ? "neutral" : "info"}>
                  {titleCase(project.status)}
                </Badge>
                <Badge tone="neutral">Your role: {titleCase(project.role)}</Badge>
              </div>
            </div>
            <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
              Updated {formatDateTime(project.updatedAt)}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
