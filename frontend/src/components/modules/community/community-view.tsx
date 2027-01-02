"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  FlaskConical,
  Flag,
  MessageSquare,
  Search,
  Share2,
  ShieldAlert,
  ThumbsUp,
  UsersRound,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ProjectMark } from "@/components/layout/project-mark";
import { RelativeTime } from "@/components/domain/relative-time";
import { UserChip } from "@/components/domain/user-chip";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Fieldset } from "@/components/ui/field";
import { FilterChip } from "@/components/ui/filter-chip";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { SearchInput } from "@/components/ui/search-input";
import { SimpleSelect } from "@/components/ui/select";
import { SwitchField } from "@/components/ui/switch";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { CommunityEntry, FeedbackType, Project, ReportReason } from "@/lib/store/types";
import { cn } from "@/lib/utils";

export const LOOKING_FOR = ["feedback", "collaborators", "testers"] as const;

export const FEEDBACK_TYPES: FeedbackType[] = ["question", "suggestion", "concern", "encouragement"];

const REPORT_REASONS: ReportReason[] = ["spam", "harassment", "plagiarism", "unsafe", "privacy", "other"];

/** Maps the English stage labels stored on a community snapshot to message keys. */
export const STAGE_LABEL_KEYS: Record<string, string> = {
  Testing: "stageLabel.testing",
  "Evidence-based iteration": "stageLabel.iteration",
  "Alternative exploration": "stageLabel.alternatives",
  "Blueprint in progress": "stageLabel.blueprintInProgress",
  "In development": "stageLabel.inDevelopment",
};

/* ------------------------------------------------------------------ */
/* Share dialog                                                        */
/* ------------------------------------------------------------------ */

function makeShareSchema(messages: { summaryMin: string; summaryMax: string; tagsMax: string; lookingForMin: string }) {
  return z.object({
    summary: z.string().trim().min(20, messages.summaryMin).max(400, messages.summaryMax),
    tags: z.array(z.string()).max(5, messages.tagsMax),
    lookingFor: z.array(z.enum(["feedback", "collaborators", "testers"])).min(1, messages.lookingForMin),
  });
}
type ShareValues = z.infer<ReturnType<typeof makeShareSchema>>;

export function ShareDialog({ project, open, onOpenChange }: { project: Project; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("App.Community");
  const tCommon = useTranslations("Common");
  const shareToCommunity = useAppStore((s) => s.shareToCommunity);
  const existing = useAppStore((s) => s.community.find((c) => c.projectId === project.id && c.status === "published"));
  const schema = useMemo(
    () =>
      makeShareSchema({
        summaryMin: t("share.errors.summaryMin"),
        summaryMax: t("share.errors.summaryMax"),
        tagsMax: t("share.errors.tagsMax"),
        lookingForMin: t("share.errors.lookingForMin"),
      }),
    [t],
  );
  const form = useForm<ShareValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { summary: existing?.summary ?? project.summary, tags: existing?.tags ?? [], lookingFor: existing?.lookingFor ?? ["feedback"] },
  });
  const onSubmit = form.handleSubmit((v) => {
    shareToCommunity(project.id, v);
    toast.success(t("share.toastSuccess"), { description: t("share.toastDescription") });
    onOpenChange(false);
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{existing ? t("share.titleUpdate") : t("share.titleCreate")}</DialogTitle>
            <DialogDescription>
              {t("share.description")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Field label={t("share.summaryLabel")} required description={t("share.summaryDescription")} error={form.formState.errors.summary?.message} counter={{ value: form.watch("summary")?.length ?? 0, max: 400 }}>
              <Textarea {...form.register("summary")} autoResize minRows={3} maxRows={8} />
            </Field>
            <Controller control={form.control} name="tags" render={({ field, fieldState }) => (
              <Field label={t("share.tagsLabel")} optional error={fieldState.error?.message} description={t("share.tagsDescription")}>
                <TagInput value={field.value} onValueChange={field.onChange} maxTags={5} suggestions={[t("share.tagSuggestions.lowTech"), t("share.tagSuggestions.education"), t("share.tagSuggestions.sustainability"), t("share.tagSuggestions.accessibility"), t("share.tagSuggestions.health"), t("share.tagSuggestions.community")]} placeholder={t("share.tagsPlaceholder")} aria-label={t("share.tagsAria")} />
              </Field>
            )} />
            <Controller control={form.control} name="lookingFor" render={({ field, fieldState }) => (
              <Fieldset legend={t("share.lookingForLegend")} required error={fieldState.error?.message}>
                <RadioCardGroup value={field.value[0] ?? "feedback"} onValueChange={(v) => field.onChange([v])} className="grid gap-2 sm:grid-cols-3">
                  {LOOKING_FOR.map((k) => (
                    <RadioCard key={k} value={k} title={t(`lookingFor.${k}`)} />
                  ))}
                </RadioCardGroup>
              </Fieldset>
            )} />
            <Alert tone="info" title={t("share.alertTitle")}>
              {t("share.alertBody")}
            </Alert>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{tCommon("cancel")}</Button>
            <Button type="submit" leadingIcon={Share2}>{existing ? t("share.submitUpdate") : t("share.submitCreate")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Report dialog                                                       */
/* ------------------------------------------------------------------ */

export function ReportDialog({ entry, open, onOpenChange }: { entry: CommunityEntry | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("App.Community");
  const tCommon = useTranslations("Common");
  const reportEntry = useAppStore((s) => s.reportEntry);
  const [reason, setReason] = useState<ReportReason>("spam");
  const [details, setDetails] = useState("");
  if (!entry) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{t("report.title")}</DialogTitle>
          <DialogDescription>{t("report.description", { title: entry.title })}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Fieldset legend={t("report.reasonLegend")} required>
            <RadioCardGroup value={reason} onValueChange={(v) => setReason(v as ReportReason)} className="grid gap-2 sm:grid-cols-2">
              {REPORT_REASONS.map((r) => (
                <RadioCard key={r} value={r} title={t(`report.reasons.${r}`)} />
              ))}
            </RadioCardGroup>
          </Fieldset>
          <Field label={t("report.detailsLabel")} optional counter={{ value: details.length, max: 400 }}>
            <Textarea value={details} onChange={(e) => setDetails(e.target.value)} autoResize minRows={2} maxRows={5} />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{tCommon("cancel")}</Button>
          <Button variant="destructive" leadingIcon={Flag} onClick={() => { reportEntry(entry.id, { reason, details }); toast.success(t("report.toastSuccess"), { description: t("report.toastDescription") }); onOpenChange(false); }}>{t("report.submit")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Entry card                                                          */
/* ------------------------------------------------------------------ */

export function CommunityEntryCard({ entry, onOpen }: { entry: CommunityEntry; onOpen?: () => void }) {
  const t = useTranslations("App.Community");
  const tCommon = useTranslations("Common");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const users = useUsers();
  const session = useSession();
  const toggleSave = useAppStore((s) => s.toggleSaveEntry);
  const author = users[entry.authorId];
  const me = session?.userId;
  const saved = Boolean(me && entry.saves.includes(me));
  const feedbackCount = entry.feedback.length;
  const stageText = (raw: string) => {
    const key = STAGE_LABEL_KEYS[raw];
    return key ? t(key) : raw;
  };
  return (
    <Card as="article" padding="md" interactive className="relative flex h-full flex-col gap-3">
      <div className="flex items-start gap-3">
        <ProjectMark title={entry.title} tint={author?.avatarTint ?? "sky"} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="text-h4 text-fg">
            {onOpen ? (
              <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                {entry.title}
              </button>
            ) : (
              <Link href={`/community/${entry.id}`} className="after:absolute after:inset-0 after:content-['']">{entry.title}</Link>
            )}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-fg-secondary">
            <span className="inline-flex items-center gap-1.5">
              <Avatar name={author?.name ?? t("member")} tint={author?.avatarTint} size="xs" />
              <span className="font-medium text-fg">{author?.id === me ? tPeople("you") : (author?.name ?? t("member"))}</span>
              {entry.isSample ? <Badge tone="outline" size="sm" icon={FlaskConical}>{mt.label("provenance", "sample")}</Badge> : null}
            </span>
            <span>· <RelativeTime date={entry.createdAt} /></span>
          </div>
        </div>
      </div>
      <p className="line-clamp-3 text-small text-fg-secondary">{entry.summary}</p>
      <div className="flex flex-wrap gap-1.5">
        {entry.tags.map((tag) => (
          <Badge key={tag} tone="outline" size="sm">#{tag}</Badge>
        ))}
      </div>
      <dl className="grid grid-cols-4 gap-2 rounded-md bg-sunken px-3 py-2 text-center">
        {[["references", entry.snapshot.references], ["concepts", entry.snapshot.concepts], ["decisions", entry.snapshot.decisions], ["evidence", entry.snapshot.evidence]].map(([k, n]) => (
          <div key={k as string}>
            <dt className="text-caption text-fg-secondary">{t(`stats.${k}`)}</dt>
            <dd className="text-body font-semibold text-fg tabular">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Badge tone="brand" size="sm">{stageText(entry.snapshot.stageLabel)}</Badge>
        {entry.lookingFor.map((l) => (
          <Badge key={l} tone="neutral" size="sm">{t(`lookingFor.${l}`)}</Badge>
        ))}
        <span className="ml-auto flex items-center gap-3 text-caption text-fg-secondary">
          <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-hidden /> {feedbackCount}</span>
          <button
            type="button"
            aria-pressed={saved}
            aria-label={saved ? t("card.unsaveAria", { title: entry.title }) : t("card.saveAria", { title: entry.title })}
            onClick={() => toggleSave(entry.id)}
            className="relative z-10 inline-flex items-center gap-1 rounded-xs px-1 py-0.5 font-semibold text-fg-secondary hover:text-brand focus-visible:outline-2 focus-visible:outline-ring"
          >
            {saved ? <BookmarkCheck className="size-4 text-brand" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
            {saved ? t("card.saved") : tCommon("save")} <span className="tabular">({entry.saves.length})</span>
          </button>
        </span>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Feed                                                                */
/* ------------------------------------------------------------------ */

export function CommunityView() {
  const t = useTranslations("App.Community");
  const router = useRouter();
  const searchParams = useSearchParams();
  const entries = useAppStore((s) => s.community);
  const projects = useAppStore((s) => s.projects);
  const roles = useAppStore((s) => s.roles);
  const users = useUsers();
  const session = useSession();

  const viewParam = searchParams.get("view");
  const [tab, setTab] = useState<"all" | "saved" | "mine" | "reports">(viewParam === "reports" ? "reports" : "all");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [lookingFor, setLookingFor] = useState<CommunityEntry["lookingFor"][number] | null>(null);
  const [sort, setSort] = useState<"recent" | "discussed" | "evidence">("recent");
  const [sharing, setSharing] = useState<Project | null>(null);
  const [reporting, setReporting] = useState<CommunityEntry | null>(null);

  const me = session?.userId;
  const visible = entries.filter((e) => e.status === "published" && !(me && e.reports.some((r) => r.reporterId === me && r.status === "open")));
  const myReports = entries.flatMap((e) => e.reports.filter((r) => r.reporterId === me).map((r) => ({ e, r })));
  // The project list only carries the caller's role (members are loaded with
  // the project aggregate), so ownership/admin is read from the role map too.
  const myProjects = projects.filter(
    (p) =>
      p.members.some((m) => m.userId === me && (m.role === "owner" || m.role === "admin")) ||
      (me !== undefined && (roles[p.id] === "owner" || roles[p.id] === "admin")),
  );
  const sharedIds = new Set(entries.filter((e) => e.status === "published" && e.projectId).map((e) => e.projectId));

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of visible) for (const tagValue of e.tags) m.set(tagValue, (m.get(tagValue) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [visible]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = visible.filter((e) => {
      if (tab === "saved" && !(me && e.saves.includes(me))) return false;
      if (tab === "mine" && e.authorId !== me) return false;
      if (tag && !e.tags.includes(tag)) return false;
      if (lookingFor && !e.lookingFor.includes(lookingFor)) return false;
      if (q && !`${e.title} ${e.summary} ${e.tags.join(" ")} ${users[e.authorId]?.name ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (sort === "discussed") out = [...out].sort((a, b) => b.feedback.length - a.feedback.length || b.createdAt.localeCompare(a.createdAt));
    else if (sort === "evidence") out = [...out].sort((a, b) => b.snapshot.evidence - a.snapshot.evidence || b.createdAt.localeCompare(a.createdAt));
    else out = [...out].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return out;
  }, [visible, tab, query, tag, lookingFor, sort, me, users]);

  const filtersOn = Boolean(query.trim() || tag || lookingFor);
  const clear = () => { setQuery(""); setTag(null); setLookingFor(null); };

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title={t("header.title")}
        description={t("header.description")}
      />

      <Alert tone="info" icon={FlaskConical} title={t("demoNoticeTitle")}>
        {t("demoNoticeBody")}
      </Alert>

      {/* Share your own projects */}
      {myProjects.length ? (
        <section aria-labelledby="share-title" className="rounded-lg border border-border bg-surface p-4 shadow-xs">
          <h2 id="share-title" className="text-h4 text-fg">{t("shareSection.title")}</h2>
          <p className="mt-0.5 text-small text-fg-secondary">{t("shareSection.description")}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {myProjects.map((p) => {
              const shared = sharedIds.has(p.id);
              return (
                <li key={p.id} className="flex items-center gap-2 rounded-md border border-border bg-canvas px-2.5 py-1.5">
                  <ProjectMark title={p.title} tint={p.tint} size="sm" />
                  <span className="max-w-40 truncate text-small font-medium text-fg">{p.title}</span>
                  {shared ? (
                    <>
                      <Badge tone="success" size="sm">{t("shareSection.shared")}</Badge>
                      <Button size="sm" variant="ghost" onClick={() => setSharing(p)}>{t("shareSection.update")}</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="secondary" leadingIcon={Share2} onClick={() => setSharing(p)}>{t("shareSection.share")}</Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Tabs as links */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div className="flex gap-6 overflow-x-auto" role="tablist" aria-label={t("tabs.aria")}>
          {([
            ["all", t("tabs.showcase"), visible.length],
            ["saved", t("tabs.saved"), visible.filter((e) => me && e.saves.includes(me)).length],
            ["mine", t("tabs.mine"), visible.filter((e) => e.authorId === me).length],
            ["reports", t("tabs.reports"), myReports.length],
          ] as const).map(([key, label, n]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "relative h-11 shrink-0 border-b-2 border-transparent px-0.5 text-body font-medium text-fg-secondary hover:text-fg",
                tab === key && "border-brand text-fg",
              )}
            >
              {label} <span className="text-caption text-fg-secondary tabular">({n})</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 pb-2">
          <SimpleSelect
            aria-label={t("sort.aria")}
            size="sm"
            value={sort}
            onValueChange={(v) => setSort(v as typeof sort)}
            options={[
              { value: "recent", label: t("sort.recent") },
              { value: "discussed", label: t("sort.discussed") },
              { value: "evidence", label: t("sort.evidence") },
            ]}
            className="w-40"
          />
        </div>
      </div>

      {tab !== "reports" ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="sm:w-80">
              <SearchInput value={query} onValueChange={setQuery} placeholder={t("search.placeholder")} aria-label={t("search.aria")} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filters.lookingForAria")}>
              {LOOKING_FOR.map((k) => (
                <FilterChip key={k} pressed={lookingFor === k} onPressedChange={(p) => setLookingFor(p ? k : null)}>{t(`lookingFor.${k}`)}</FilterChip>
              ))}
            </div>
          </div>
          {allTags.length ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filters.tagAria")}>
              <span className="text-caption text-fg-secondary">{t("filters.tagsLabel")}</span>
              {allTags.map(([tagValue, n]) => (
                <FilterChip key={tagValue} pressed={tag === tagValue} count={n} onPressedChange={(p) => setTag(p ? tagValue : null)}>{tagValue}</FilterChip>
              ))}
              {filtersOn ? <Button size="sm" variant="ghost" onClick={clear}>{t("filters.clear")}</Button> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "reports" ? (
        myReports.length ? (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
            {myReports.map(({ e, r }) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-small">
                <Flag className="size-4 shrink-0 text-fg-secondary" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-fg">{e.title}</span>
                  <span className="text-fg-secondary">{t(`report.reasons.${r.reason}`)} · <RelativeTime date={r.createdAt} /></span>
                </span>
                <Badge tone={r.status === "open" ? "warning" : "neutral"}>{r.status === "open" ? t("reports.statusOpen") : t("reports.statusReviewed")}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ShieldAlert} title={t("reports.emptyTitle")} description={t("reports.emptyDescription")} />
        )
      ) : list.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <li key={e.id}>
              <CommunityEntryCard entry={e} onOpen={() => router.push(`/community/${e.id}`)} />
            </li>
          ))}
        </ul>
      ) : tab === "all" && !filtersOn ? (
        <EmptyState
          size="lg"
          icon={UsersRound}
          title={t("empty.nothingTitle")}
          description={t("empty.nothingDescription")}
          action={myProjects[0] ? <Button leadingIcon={Share2} onClick={() => setSharing(myProjects[0])}>{t("empty.shareProject")}</Button> : undefined}
        />
      ) : (
        <EmptyState
          icon={UsersRound}
          title={tab === "saved" ? t("empty.savedTitle") : tab === "mine" ? t("empty.mineTitle") : t("empty.noMatchTitle")}
          description={tab === "saved" ? t("empty.savedDescription") : tab === "mine" ? t("empty.mineDescription") : t("empty.noMatchDescription")}
          action={filtersOn ? <Button variant="secondary" onClick={clear}>{t("filters.clear")}</Button> : undefined}
        />
      )}

      <Alert tone="neutral" icon={ShieldAlert} title={t("guidelines.title")}>
        {t("guidelines.body")}
      </Alert>

      {sharing ? <ShareDialog project={sharing} open={Boolean(sharing)} onOpenChange={(o) => !o && setSharing(null)} /> : null}
      <ReportDialog entry={reporting} open={Boolean(reporting)} onOpenChange={(o) => !o && setReporting(null)} />
    </PageContainer>
  );
}
