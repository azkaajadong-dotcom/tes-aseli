"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ArrowLeft, Bookmark, BookmarkCheck, Flag, MessageSquare, Send, ThumbsUp } from "lucide-react";
import { PageContainer } from "@/components/layout/page";
import { ProjectMark } from "@/components/layout/project-mark";
import { RelativeTime } from "@/components/domain/relative-time";
import { UserChip } from "@/components/domain/user-chip";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { FeedbackType } from "@/lib/store/types";
import { FEEDBACK_TYPES, ReportDialog, STAGE_LABEL_KEYS } from "./community-view";

export function ShowcaseDetailView() {
  const t = useTranslations("App.Community");
  const tCommon = useTranslations("Common");
  const mt = useMetaText();
  const { entryId } = useParams<{ entryId: string }>();
  const router = useRouter();
  const entry = useAppStore((s) => s.community.find((c) => c.id === entryId));
  const project = useAppStore((s) => s.projects.find((p) => p.id === entry?.projectId));
  const addFeedback = useAppStore((s) => s.addCommunityFeedback);
  const toggleHelpful = useAppStore((s) => s.toggleFeedbackHelpful);
  const toggleSave = useAppStore((s) => s.toggleSaveEntry);
  const unshare = useAppStore((s) => s.unshareEntry);
  const users = useUsers();
  const session = useSession();
  const [type, setType] = useState<FeedbackType>("suggestion");
  const [body, setBody] = useState("");
  const [touched, setTouched] = useState(false);
  const [reporting, setReporting] = useState(false);
  const me = session?.userId;

  if (!entry || entry.status !== "published") {
    return (
      <PageContainer width="narrow">
        <EmptyState
          size="lg"
          icon={MessageSquare}
          title={t("detail.unavailableTitle")}
          description={t("detail.unavailableDescription")}
          action={<Button asChild><Link href="/community">{t("detail.backToCommunity")}</Link></Button>}
        />
      </PageContainer>
    );
  }

  const stageText = (raw: string) => {
    const key = STAGE_LABEL_KEYS[raw];
    return key ? t(key) : raw;
  };
  const author = users[entry.authorId];
  const isMine = entry.authorId === me;
  const saved = Boolean(me && entry.saves.includes(me));
  const canSeeProject = project && project.members.some((m) => m.userId === me);
  const error = touched && body.trim().length < 10 ? t("detail.feedbackError") : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (body.trim().length < 10) return;
    addFeedback(entry.id, { type, body });
    setBody("");
    setTouched(false);
    toast.success(t("detail.feedbackPostedToast"), { description: t("detail.feedbackPostedDescription") });
  };

  const sorted = [...entry.feedback].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <PageContainer className="space-y-6">
      <Link href="/community" className="inline-flex items-center gap-1 text-small font-medium text-fg-secondary hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> {t("detail.backLink")}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <header className="flex items-start gap-4">
            <ProjectMark title={entry.title} tint={author?.avatarTint ?? "sky"} size="lg" />
            <div className="min-w-0">
              <h1 className="text-h2 text-fg">{entry.title}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-small text-fg-secondary">
                <UserChip userId={entry.authorId} size="sm" />
                <span>· {t("detail.shared")} <RelativeTime date={entry.createdAt} /></span>
                {entry.isSample ? <Badge tone="outline" size="sm">{mt.label("provenance", "sample")}</Badge> : null}
              </div>
            </div>
          </header>

          <p className="max-w-[68ch] whitespace-pre-line text-body text-fg">{entry.summary}</p>

          <div className="flex flex-wrap gap-1.5">
            {entry.tags.map((tag) => (
              <Badge key={tag} tone="outline">#{tag}</Badge>
            ))}
            {entry.lookingFor.map((l) => (
              <Badge key={l} tone="brand">{t(`lookingFor.${l}`)}</Badge>
            ))}
          </div>

          <Card padding="md" className="flex flex-wrap items-center gap-2">
            <Button
              variant={saved ? "soft" : "secondary"}
              leadingIcon={saved ? BookmarkCheck : Bookmark}
              aria-pressed={saved}
              onClick={() => toggleSave(entry.id)}
            >
              {saved ? t("card.saved") : tCommon("save")} <span className="tabular">({entry.saves.length})</span>
            </Button>
            {canSeeProject ? (
              <Button asChild variant="secondary">
                <Link href={`/projects/${project!.id}`}>{t("detail.openProject")}</Link>
              </Button>
            ) : null}
            {isMine ? (
              <Button variant="ghost" onClick={() => { unshare(entry.id); toast.success(t("detail.removedToast")); router.push("/community"); }}>
                {t("detail.unshare")}
              </Button>
            ) : (
              <Button variant="ghost" leadingIcon={Flag} className="ml-auto" onClick={() => setReporting(true)}>
                {t("detail.report")}
              </Button>
            )}
          </Card>

          {/* Feedback */}
          <section aria-labelledby="feedback-title" className="space-y-4">
            <div>
              <h2 id="feedback-title" className="text-h3 text-fg">{t("detail.feedbackTitle")} <span className="text-small font-normal text-fg-secondary tabular">({sorted.length})</span></h2>
              <p className="text-small text-fg-secondary">{t("detail.feedbackDescription")}</p>
            </div>

            <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-border bg-surface p-4">
              <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                <Field label={t("detail.feedbackTypeLabel")} required>
                  <SimpleSelect
                    aria-label={t("detail.feedbackTypeLabel")}
                    value={type}
                    onValueChange={(v) => setType(v as FeedbackType)}
                    options={FEEDBACK_TYPES.map((k) => ({ value: k, label: t(`feedbackTypes.${k}.label`), description: t(`feedbackTypes.${k}.description`) }))}
                  />
                </Field>
                <Field label={t("detail.feedbackLabel")} required error={error} counter={{ value: body.length, max: 600 }}>
                  <Textarea value={body} onChange={(e) => { setBody(e.target.value); setTouched(true); }} autoResize minRows={3} maxRows={8} placeholder={t("detail.feedbackPlaceholder")} />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" leadingIcon={Send} disabled={!body.trim()}>{t("detail.postFeedback")}</Button>
              </div>
            </form>

            {sorted.length ? (
              <ul className="space-y-3">
                {sorted.map((f) => {
                  const helpful = Boolean(me && f.helpfulBy.includes(me));
                  return (
                    <li key={f.id} className="rounded-lg border border-border bg-surface p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={f.type === "concern" ? "warning" : f.type === "question" ? "info" : f.type === "encouragement" ? "success" : "brand"} size="sm">{t(`feedbackTypes.${f.type}.label`)}</Badge>
                        <UserChip userId={f.authorId} size="xs" />
                        <span className="text-caption text-fg-secondary"><RelativeTime date={f.createdAt} /></span>
                      </div>
                      <p className="mt-2 whitespace-pre-line text-body text-fg">{f.body}</p>
                      <div className="mt-3 flex items-center gap-2">
                        <Button size="sm" variant={helpful ? "soft" : "ghost"} leadingIcon={ThumbsUp} aria-pressed={helpful} onClick={() => toggleHelpful(entry.id, f.id)}>
                          {t("detail.helpful")} <span className="tabular">({f.helpfulBy.length})</span>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState size="sm" icon={MessageSquare} title={t("detail.noFeedbackTitle")} description={t("detail.noFeedbackDescription")} />
            )}
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <Card padding="md">
            <h2 className="text-h4 text-fg">{t("detail.whereTitle")}</h2>
            <p className="mt-1 text-small text-fg-secondary">{t("detail.whereDescription")}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {[["references", entry.snapshot.references], ["concepts", entry.snapshot.concepts], ["decisions", entry.snapshot.decisions], ["evidence", entry.snapshot.evidence]].map(([k, n]) => (
                <div key={k as string} className="rounded-md bg-sunken px-3 py-2">
                  <dt className="text-caption text-fg-secondary">{t(`stats.${k}`)}</dt>
                  <dd className="text-h3 text-fg tabular">{n}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-small text-fg-secondary">{t("detail.stage")} <span className="font-semibold text-fg">{stageText(entry.snapshot.stageLabel)}</span></p>
          </Card>
          <Alert tone="info" title={t("detail.onlySharedTitle")}>
            {t("detail.onlySharedBody")}
          </Alert>
        </aside>
      </div>

      <ReportDialog entry={entry} open={reporting} onOpenChange={setReporting} />
    </PageContainer>
  );
}
