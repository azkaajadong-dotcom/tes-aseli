"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { Command } from "cmdk";
import {
  ArrowRight,
  Bell,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  Library,
  Lightbulb,
  Plus,
  Scale,
  Search,
  Settings,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { TraceId } from "@/components/domain/trace-id";
import { WORKSPACE_SECTIONS } from "@/lib/meta";
import { useActiveProject, useProjects } from "@/lib/store/hooks";
import { useShell } from "./shell-context";

interface SearchItem {
  key: string;
  group: string;
  label: string;
  detail?: string;
  traceId?: string;
  projectId?: string;
  href: string;
  icon: LucideIcon;
  keywords: string[];
}

interface StaticPage {
  key: string;
  labelKey: "dashboard" | "projects" | "newProject" | "community" | "notifications" | "profile" | "settings";
  href: string;
  icon: LucideIcon;
  keywords: string[];
}

const PAGES: StaticPage[] = [
  { key: "p-dashboard", labelKey: "dashboard", href: "/dashboard", icon: LayoutDashboard, keywords: ["home"] },
  { key: "p-projects", labelKey: "projects", href: "/projects", icon: FolderKanban, keywords: ["list"] },
  { key: "p-new", labelKey: "newProject", href: "/projects/new", icon: Plus, keywords: ["new", "start"] },
  { key: "p-community", labelKey: "community", href: "/community", icon: UsersRound, keywords: ["showcase", "feed"] },
  { key: "p-notifications", labelKey: "notifications", href: "/notifications", icon: Bell, keywords: ["inbox"] },
  { key: "p-profile", labelKey: "profile", href: "/profile", icon: UserRound, keywords: ["me", "account"] },
  { key: "p-settings", labelKey: "settings", href: "/settings", icon: Settings, keywords: ["theme", "privacy", "preferences"] },
];

export function CommandSearch() {
  const router = useRouter();
  const t = useTranslations("App.Shell.commandSearch");
  const tWorkspace = useTranslations("MetaLabels.workspace");
  const { searchOpen, setSearchOpen } = useShell();
  const [query, setQuery] = useState("");
  const projects = useProjects();
  const active = useActiveProject();

  const items = useMemo(() => {
    const goTo = t("groups.goTo");
    const out: SearchItem[] = PAGES.map((p) => ({
      key: p.key,
      group: goTo,
      label: t(`pages.${p.labelKey}`),
      href: p.href,
      icon: p.icon,
      keywords: p.keywords,
    }));
    if (active) {
      for (const section of WORKSPACE_SECTIONS) {
        const sectionKey = section.segment || "overview";
        out.push({
          key: `ws-${section.segment}`,
          group: t("groups.inProject", { title: active.title }),
          label: tWorkspace(`${sectionKey}.label`),
          href: `/projects/${active.id}${section.segment ? `/${section.segment}` : ""}`,
          icon: section.icon,
          keywords: [tWorkspace(`${sectionKey}.shortLabel`), active.title],
        });
      }
    }
    for (const p of projects) {
      out.push({ key: `proj-${p.id}`, group: t("groups.projects"), label: p.title, detail: p.summary, href: `/projects/${p.id}`, icon: FolderKanban, keywords: [p.summary] });
      for (const c of p.concepts)
        out.push({ key: `c-${c.id}`, group: t("groups.concepts"), label: c.title, detail: p.title, traceId: c.traceId, projectId: p.id, href: `/projects/${p.id}/studio?concept=${c.id}`, icon: Lightbulb, keywords: [c.traceId, c.summary, p.title] });
      for (const r of p.references)
        out.push({ key: `r-${r.id}`, group: t("groups.references"), label: r.title, detail: p.title, traceId: r.traceId, projectId: p.id, href: `/projects/${p.id}/references?ref=${r.id}`, icon: Library, keywords: [r.traceId, r.domain, ...r.tags, p.title] });
      for (const d of p.decisions)
        out.push({ key: `d-${d.id}`, group: t("groups.decisions"), label: d.title, detail: p.title, traceId: d.traceId, projectId: p.id, href: `/projects/${p.id}/lineage?node=${d.traceId}`, icon: Scale, keywords: [d.traceId, d.rationale, p.title] });
      for (const e of p.evidence)
        out.push({ key: `e-${e.id}`, group: t("groups.evidence"), label: e.title, detail: p.title, traceId: e.traceId, projectId: p.id, href: `/projects/${p.id}/testing?evidence=${e.id}`, icon: FileCheck2, keywords: [e.traceId, e.basis, p.title] });
    }
    return out;
  }, [projects, active, t, tWorkspace]);

  const groups = useMemo(() => {
    const map = new Map<string, SearchItem[]>();
    for (const item of items) map.set(item.group, [...(map.get(item.group) ?? []), item]);
    return [...map.entries()];
  }, [items]);

  const go = (href: string) => {
    setSearchOpen(false);
    setQuery("");
    router.push(href);
  };

  /**
   * Ranking: an exact trace-ID match (DEC-03) or a label that starts with the query comes first;
   * everything else falls back to cmdk's default fuzzy score. Returns 0 for no match.
   */
  const filter = useCallback((value: string, search: string, keywords?: string[]) => {
    const q = search.trim().toLowerCase();
    if (!q) return 1;
    const hay = `${value} ${keywords?.join(" ") ?? ""}`.toLowerCase();
    const trace = value.match(/\b(?:IS|REF|EL|TR|C|DEC|T|EV|R|O)-\d{2,}\b/)?.[0]?.toLowerCase();
    if (trace && trace === q) return 1;
    if (trace && trace.startsWith(q)) return 0.95;
    if (value.toLowerCase().startsWith(q)) return 0.9;
    if (hay.includes(q)) return 0.7;
    return 0;
  }, []);

  return (
    <Dialog
      open={searchOpen}
      onOpenChange={(open) => {
        setSearchOpen(open);
        if (!open) setQuery("");
      }}
    >
      <DialogContent size="lg" hideClose aria-describedby={undefined} className="overflow-hidden p-0">
        <VisuallyHidden>
          <DialogTitle>{t("title")}</DialogTitle>
        </VisuallyHidden>
        <Command label={t("dialogAria")} filter={filter} className="flex max-h-[min(36rem,80dvh)] flex-col">
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="size-5 shrink-0 text-fg-secondary" aria-hidden />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder={t("placeholder")}
              className="h-14 min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-secondary md:text-body"
            />
            <Kbd>Esc</Kbd>
          </div>
          <Command.List className="min-h-0 flex-1 overflow-y-auto p-2">
            <Command.Empty className="px-4 py-10 text-center text-small text-fg-secondary">
              {t("empty")}
            </Command.Empty>
            {groups.map(([group, list]) => (
              <Command.Group
                key={group}
                heading={group}
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-secondary"
              >
                {list.map((item) => (
                  <Command.Item
                    key={item.key}
                    value={`${item.label} ${item.traceId ?? ""} ${item.key}`}
                    keywords={item.keywords}
                    onSelect={() => go(item.href)}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 py-2 text-body text-fg data-[selected=true]:bg-hover-raised"
                  >
                    <item.icon className="size-4 shrink-0 text-fg-secondary" aria-hidden />
                    {item.traceId ? <TraceId id={item.traceId} /> : null}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.detail ? <span className="hidden max-w-[40%] truncate text-caption text-fg-secondary sm:block">{item.detail}</span> : null}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 text-caption text-fg-secondary">
            <span className="hidden items-center gap-1 sm:flex">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> {t("moveHint")}<Kbd>Enter</Kbd> {t("openHint")}
            </span>
            <button
              type="button"
              onClick={() => go(`/search?q=${encodeURIComponent(query)}`)}
              className="ml-auto inline-flex items-center gap-1 rounded-xs font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {query ? t("seeAllResults", { query }) : t("openFullSearch")}
              <ArrowRight className="size-3.5" aria-hidden />
            </button>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
