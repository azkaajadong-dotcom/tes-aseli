"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, FileCheck2, FolderKanban, Library, Lightbulb, Scale, Search, X } from "lucide-react";
import { useMetaText } from "@/i18n/meta";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ProjectMark } from "@/components/layout/project-mark";
import { TraceId } from "@/components/domain/trace-id";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChip } from "@/components/ui/filter-chip";
import { SearchInput } from "@/components/ui/search-input";
import { useProjects } from "@/lib/store/hooks";
import { CONCEPT_STATUS, EVIDENCE_BASIS } from "@/lib/meta";
import type { ID } from "@/lib/store/types";
import type { LucideIcon } from "lucide-react";

type ResultType = "project" | "concept" | "reference" | "decision" | "evidence" | "blueprint";
interface Result {
  key: string;
  type: ResultType;
  label: string;
  detail: string;
  traceId?: string;
  projectId: ID;
  projectTitle: string;
  href: string;
  icon: LucideIcon;
  badge?: React.ReactNode;
}

const TYPES: { value: ResultType; key: "projects" | "concepts" | "references" | "decisions" | "evidence" | "blueprint"; icon: LucideIcon }[] = [
  { value: "project", key: "projects", icon: FolderKanban },
  { value: "concept", key: "concepts", icon: Lightbulb },
  { value: "reference", key: "references", icon: Library },
  { value: "decision", key: "decisions", icon: Scale },
  { value: "evidence", key: "evidence", icon: FileCheck2 },
  { value: "blueprint", key: "blueprint", icon: Search },
];

function highlight(text: string, q: string) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-xs bg-selected px-0.5 text-fg">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function SearchView() {
  const t = useTranslations("App.Account.search");
  const tSection = useTranslations("MetaLabels.blueprintSection");
  const mt = useMetaText();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projects = useProjects();
  const urlQuery = searchParams.get("q") ?? "";
  const query = urlQuery;
  const [input, setInput] = useState(urlQuery);
  const [prevUrlQuery, setPrevUrlQuery] = useState(urlQuery);
  const [types, setTypes] = useState<Set<ResultType>>(new Set());

  // The URL changed from outside (back/forward, a link): mirror it into the input.
  if (urlQuery !== prevUrlQuery) {
    setPrevUrlQuery(urlQuery);
    if (input.trim() !== urlQuery) setInput(urlQuery);
  }

  // Debounce the input into the URL query.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = input.trim();
      if (next !== urlQuery) {
        const params = new URLSearchParams(searchParams.toString());
        if (next) params.set("q", next);
        else params.delete("q");
        router.replace(`/search${params.toString() ? `?${params}` : ""}`, { scroll: false });
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  const all = useMemo<Result[]>(() => {
    const out: Result[] = [];
    for (const p of projects) {
      out.push({ key: `p-${p.id}`, type: "project", label: p.title, detail: p.summary, projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}`, icon: FolderKanban });
      for (const c of p.concepts) {
        const s = CONCEPT_STATUS[c.status];
        out.push({ key: `c-${c.id}`, type: "concept", label: c.title, detail: c.summary, traceId: c.traceId, projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}/studio?concept=${c.id}`, icon: Lightbulb, badge: <Badge tone={s.tone} size="sm" icon={s.icon}>{mt.label("conceptStatus", c.status, s.label)}</Badge> });
      }
      for (const r of p.references)
        out.push({ key: `r-${r.id}`, type: "reference", label: r.title, detail: r.description, traceId: r.traceId, projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}/references?ref=${r.id}`, icon: Library });
      for (const d of p.decisions)
        out.push({ key: `d-${d.id}`, type: "decision", label: d.title, detail: d.rationale, traceId: d.traceId, projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}/lineage?node=${d.traceId}`, icon: Scale });
      for (const e of p.evidence) {
        const b = EVIDENCE_BASIS[e.basis];
        out.push({ key: `e-${e.id}`, type: "evidence", label: e.title, detail: e.summary, traceId: e.traceId, projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}/testing?evidence=${e.id}`, icon: FileCheck2, badge: <Badge tone={b.tone} size="sm" icon={b.icon}>{mt.label("provenance", e.basis, b.label)}</Badge> });
      }
      for (const s of p.blueprint.sections)
        if (s.content.trim()) out.push({ key: `b-${p.id}-${s.key}`, type: "blueprint", label: `${tSection(s.key)} — ${p.blueprint.title}`, detail: s.content.slice(0, 160), projectId: p.id, projectTitle: p.title, href: `/projects/${p.id}/blueprint`, icon: Search });
    }
    return out;
  }, [projects, mt, tSection]);

  const q = query.toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    return all.filter((r) => {
      if (types.size && !types.has(r.type)) return false;
      return `${r.label} ${r.detail} ${r.traceId ?? ""} ${r.projectTitle}`.toLowerCase().includes(q);
    });
  }, [all, q, types]);

  const countByType = useMemo(() => {
    const m = new Map<ResultType, number>();
    if (!q) return m;
    for (const r of all) if (`${r.label} ${r.detail} ${r.traceId ?? ""} ${r.projectTitle}`.toLowerCase().includes(q)) m.set(r.type, (m.get(r.type) ?? 0) + 1);
    return m;
  }, [all, q]);

  const grouped = useMemo(() => {
    const m = new Map<ResultType, Result[]>();
    for (const t of TYPES) {
      const list = results.filter((r) => r.type === t.value);
      if (list.length) m.set(t.value, list);
    }
    return [...m.entries()];
  }, [results]);

  return (
    <PageContainer width="narrow">
      <PageHeader title={t("title")} description={t("description")} />
      <form
        role="search"
        className="mb-5"
        onSubmit={(e) => {
          e.preventDefault();
          const next = input.trim();
          const params = new URLSearchParams(searchParams.toString());
          if (next) params.set("q", next);
          else params.delete("q");
          router.replace(`/search${params.toString() ? `?${params}` : ""}`, { scroll: false });
        }}
      >
        <SearchInput value={input} onValueChange={setInput} placeholder={t("placeholder")} size="md" aria-label={t("inputAria")} autoFocus />
      </form>

      <div className="mb-5 flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filterAria")}>
        {TYPES.map((type) => {
          const n = countByType.get(type.value) ?? 0;
          return (
            <FilterChip key={type.value} icon={type.icon} count={n} pressed={types.has(type.value)} onPressedChange={(p) => setTypes((prev) => { const next = new Set(prev); if (p) next.add(type.value); else next.delete(type.value); return next; })}>
              {t(`types.${type.key}`)}
            </FilterChip>
          );
        })}
        {types.size ? <Button size="sm" variant="ghost" leadingIcon={X} onClick={() => setTypes(new Set())}>{t("clearFilters")}</Button> : null}
      </div>

      {!q ? (
        <EmptyState icon={Search} title={t("empty.title")} description={t("empty.description")} />
      ) : results.length === 0 ? (
        <EmptyState icon={Search} title={t("noResults.title", { query })} description={t("noResults.description")} action={<Button variant="secondary" onClick={() => { setInput(""); setTypes(new Set()); }}>{t("clearFilters")}</Button>} />
      ) : (
        <div className="space-y-6" aria-live="polite">
          <p className="text-small text-fg-secondary tabular">{results.length === 1 ? t("resultCountOne", { count: results.length, query }) : t("resultCountMany", { count: results.length, query })}</p>
          {grouped.map(([type, list]) => {
            const meta = TYPES.find((x) => x.value === type)!;
            return (
              <section key={type} aria-labelledby={`res-${type}`}>
                <h2 id={`res-${type}`} className="mb-2 flex items-center gap-2 text-h4 text-fg">
                  <meta.icon className="size-4 text-brand" aria-hidden />
                  {t(`types.${meta.key}`)} <span className="text-caption font-normal text-fg-secondary tabular">({list.length})</span>
                </h2>
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                  {list.map((r) => (
                    <li key={r.key}>
                      <Link href={r.href} className="flex items-start gap-3 px-4 py-3 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                        <ProjectMark title={r.projectTitle} tint={projects.find((p) => p.id === r.projectId)?.tint ?? "sky"} size="sm" className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            {r.traceId ? <TraceId id={r.traceId} /> : null}
                            <span className="text-body font-semibold text-fg">{highlight(r.label, query)}</span>
                            {r.badge}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-small text-fg-secondary">{highlight(r.detail, query)}</span>
                          <span className="mt-0.5 block text-caption text-fg-secondary">{t("inProject", { project: r.projectTitle })}</span>
                        </span>
                        <ArrowRight className="mt-1 size-4 shrink-0 text-fg-secondary" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
