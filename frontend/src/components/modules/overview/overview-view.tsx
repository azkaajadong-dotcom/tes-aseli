"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, FileText, FlaskConical, Library, Lightbulb, Network, Scale, Shuffle, Sparkles, Telescope, Waypoints, type LucideIcon } from "lucide-react";
import { PageContainer, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { ActivityTimeline } from "@/components/domain/activity-timeline";
import { RelativeTime } from "@/components/domain/relative-time";
import { StageTrack } from "@/components/domain/stage-track";
import { TraceId } from "@/components/domain/trace-id";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useCan, useProjectRole } from "@/lib/store/hooks";
import { pendingReviews, projectCounts, stageSummary } from "@/lib/store/derive";
import { CONCEPT_STATUS } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { cn } from "@/lib/utils";

const STAGE_ICON: Record<string, LucideIcon> = {
  "raw-idea": Lightbulb,
  analysis: Sparkles,
  references: Telescope,
  extraction: Library,
  transformation: Shuffle,
  alternatives: Waypoints,
  decisions: Network,
  testing: FlaskConical,
  iteration: Scale,
  blueprint: FileText,
};

function StatLink({ href, label, value, hint }: { href: string; label: string; value: number | string; hint: string }) {
  return (
    <Link href={href} className="group rounded-lg border border-border bg-surface p-4 shadow-xs transition-colors hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <span className="block text-small text-fg-secondary">{label}</span>
      <span className="mt-1 block text-h2 text-fg tabular group-hover:text-brand">{value}</span>
      <span className="mt-0.5 block text-caption text-fg-secondary">{hint}</span>
    </Link>
  );
}

export function OverviewView() {
  const t = useTranslations("App.Overview.overview");
  const tStage = useTranslations("MetaLabels.stage");
  const tExtra = useTranslations("Domain.stageTrackExtra");
  const tPending = useTranslations("Domain.pendingReview");
  const tRole = useTranslations("MetaLabels.role");
  const mt = useMetaText();
  const project = useWorkspaceProject();
  const { role } = useProjectRole(project.id);
  const canDecide = useCan(project.id, "record-decisions");
  const counts = projectCounts(project);
  const { stages, done, total, current } = stageSummary(project);
  const pending = pendingReviews(project);
  const selected = project.concepts.filter((c) => c.status === "selected");
  const exploring = project.concepts.filter((c) => c.status === "exploring" && c.review.status !== "dismissed");
  const latestDecision = project.decisions.at(-1);
  const nextStage = current;
  const realEvidence = project.evidence.filter((e) => e.basis === "measured" || e.basis === "user-feedback").length;
  const pendingLabel = (p: (typeof pending)[number]) => {
    if (!p.labelKey) return p.label;
    if (p.labelKey === "aiAssumptionOn") {
      const category = p.labelParams?.category ?? "";
      return tPending(p.labelKey, { ...p.labelParams, category: mt.label("evaluationCategory", category, category) });
    }
    return tPending(p.labelKey, p.labelParams);
  };

  return (
    <PageContainer className="space-y-8">
      {/* Current stage + next action */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card padding="lg" className="flex min-w-0 flex-col justify-between gap-4">
          <div>
            <p className="text-caption font-semibold text-fg-secondary">{t("trackEyebrow", { done, total })}</p>
            <h2 className="mt-1 text-h3 text-fg">
              {nextStage ? (
                <>{t("nextStage", { label: tStage(nextStage.key) })}</>
              ) : (
                <>{t("allStagesStarted")}</>
              )}
            </h2>
            {nextStage ? (
              <p className="mt-1 max-w-[60ch] text-body text-fg-secondary">
                {tExtra(`criteria.${nextStage.key}`)}. {nextStage.detailKey !== "notWritten" ? t("soFar", { detail: tExtra(`details.${nextStage.detailKey}`, nextStage.detailParams) }) : ""}
              </p>
            ) : (
              <p className="mt-1 max-w-[60ch] text-body text-fg-secondary">
                {t("trackNote")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {nextStage ? (
              <Button asChild leadingIcon={STAGE_ICON[nextStage.key] ?? ArrowRight}>
                <Link href={`/projects/${project.id}/${nextStage.segment}`}>
                  {t("continueTo", { label: tStage(nextStage.key) })} <ArrowRight aria-hidden />
                </Link>
              </Button>
            ) : (
              <Button asChild leadingIcon={ArrowRight}>
                <Link href={`/projects/${project.id}/evaluation`}>{t("reviewEvaluation")}</Link>
              </Button>
            )}
            {canDecide ? (
              <Button asChild variant="secondary">
                <Link href={`/projects/${project.id}/lineage?view=replay`}>{t("decisionReplay")}</Link>
              </Button>
            ) : null}
          </div>
        </Card>

        <Card padding="lg" tone={pending.length ? "ai" : "default"} className="flex min-w-0 flex-col gap-3">
          <div>
            <p className="flex items-center gap-2 text-caption font-semibold text-fg-secondary">
              <Sparkles className={cn("size-3.5", pending.length ? "text-brand" : "text-fg-secondary")} aria-hidden />
              {t("reviewTitle")}
            </p>
            <p className="mt-1 text-h2 text-fg tabular">{pending.length}</p>
            <p className="text-small text-fg-secondary">
              {pending.length ? t("reviewWaiting") : t("reviewNone")}
            </p>
          </div>
          {pending.length ? (
            <ul className="space-y-1.5">
              {pending.slice(0, 4).map((p) => (
                <li key={`${p.type}-${p.id}`}>
                  <Link href={`/projects/${project.id}/${p.segment}`} className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-small hover:bg-hover-raised">
                    {p.traceId ? <TraceId id={p.traceId} /> : <Badge tone="brand" size="sm" className="border border-dashed border-border-ai">{t("draft")}</Badge>}
                    <span className="min-w-0 flex-1 truncate text-fg">{pendingLabel(p)}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-fg-secondary" aria-hidden />
                  </Link>
                </li>
              ))}
              {pending.length > 4 ? (
                <li className="px-2 text-caption text-fg-secondary">{t("more", { count: pending.length - 4 })}</li>
              ) : null}
            </ul>
          ) : null}
        </Card>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatLink href={`/projects/${project.id}/references`} label={t("stats.references")} value={counts.references} hint={t("stats.elementsHint", { count: counts.elements })} />
        <StatLink href={`/projects/${project.id}/studio`} label={t("stats.concepts")} value={counts.concepts} hint={t("stats.transformationsHint", { count: counts.transformations })} />
        <StatLink href={`/projects/${project.id}/lineage`} label={t("stats.decisions")} value={counts.decisions} hint={t("stats.decisionsHint")} />
        <StatLink href={`/projects/${project.id}/testing`} label={t("stats.tests")} value={counts.tests} hint={t("stats.evidenceHint", { count: counts.evidence })} />
        <StatLink href={`/projects/${project.id}/testing`} label={t("stats.realEvidence")} value={realEvidence} hint={t("stats.realEvidenceHint")} />
        <StatLink href={`/projects/${project.id}/blueprint`} label={t("stats.blueprintSections")} value={project.blueprint.sections.filter((s) => s.content.trim()).length} hint={t("stats.blueprintHint", { total: project.blueprint.sections.length })} />
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-8">
          <Section id="track" title={t("trackSectionTitle")} description={t("trackSectionDescription")}>
            <div className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
              <StageTrack project={project} />
            </div>
          </Section>

          <Section
            id="concepts"
            title={t("conceptsTitle")}
            description={selected.length ? t("conceptsDescriptionSelected") : t("conceptsDescriptionNone")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href={`/projects/${project.id}/studio`}>{t("openStudio")} <ArrowRight aria-hidden /></Link>
              </Button>
            }
          >
            {project.concepts.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                {[...selected, ...exploring].slice(0, 5).map((c) => {
                  const s = CONCEPT_STATUS[c.status];
                  return (
                    <li key={c.id}>
                      <Link href={`/projects/${project.id}/studio?concept=${c.id}`} className="flex items-start gap-3 px-4 py-3 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                        <span className="mt-0.5 shrink-0"><TraceId id={c.traceId} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-body font-semibold text-fg">{c.title}</span>
                          <span className="block truncate text-small text-fg-secondary">{c.summary}</span>
                        </span>
                        <Badge tone={s.tone} icon={s.icon}>{mt.label("conceptStatus", c.status, s.label)}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState size="sm" icon={Lightbulb} title={t("noConceptsTitle")} description={t("noConceptsDescription")} action={<Button asChild size="sm"><Link href={`/projects/${project.id}/studio`}>{t("openInnovationStudio")}</Link></Button>} />
            )}
          </Section>
        </div>

        <div className="min-w-0 space-y-8">
          <Section id="idea" title={t("ideaTitle")} description={t("ideaDescription")}>
            <Card padding="md">
              <p className="whitespace-pre-line text-body text-fg">{project.idea.rawIdea || <span className="text-fg-secondary">{t("noIdea")}</span>}</p>
              {project.idea.problem ? (
                <dl className="mt-4 space-y-2 border-t border-border pt-3 text-small">
                  <div><dt className="font-semibold text-fg-secondary">{t("problem")}</dt><dd className="text-fg">{project.idea.problem}</dd></div>
                  {project.idea.targetUsers ? <div><dt className="font-semibold text-fg-secondary">{t("intendedUsers")}</dt><dd className="text-fg">{project.idea.targetUsers}</dd></div> : null}
                </dl>
              ) : null}
              <Button asChild variant="ghost" size="sm" className="mt-3 -ml-2">
                <Link href={`/projects/${project.id}/idea`}>{t("openIdeaIntelligence")} <ArrowRight aria-hidden /></Link>
              </Button>
            </Card>
          </Section>

          {latestDecision ? (
            <Section id="decision" title={t("latestDecisionTitle")} description={t("latestDecisionDescription")}>
              <Card padding="md">
                <div className="flex flex-wrap items-center gap-2">
                  <TraceId id={latestDecision.traceId} projectId={project.id} />
                  <Badge tone="neutral">{mt.label("decisionOutcome", latestDecision.outcome, latestDecision.outcome.replace("-", " "))}</Badge>
                  <span className="text-caption text-fg-secondary"><RelativeTime date={latestDecision.decidedAt} /></span>
                </div>
                <p className="mt-2 text-body font-semibold text-fg">{latestDecision.title}</p>
                <p className="mt-1 text-small text-fg-secondary">{latestDecision.rationale}</p>
              </Card>
            </Section>
          ) : null}

          <Section id="activity" title={t("recentActivityTitle")} actions={<Button asChild variant="ghost" size="sm"><Link href={`/projects/${project.id}/team?tab=activity`}>{t("allActivity")}</Link></Button>}>
            <ActivityTimeline events={project.activity} projectId={project.id} limit={6} />
          </Section>
        </div>
      </div>

      {role && !canDecide ? (
        <p className="text-caption text-fg-secondary">{t("roleNotice", { role: tRole(`${role}.label`) })}</p>
      ) : null}
    </PageContainer>
  );
}

