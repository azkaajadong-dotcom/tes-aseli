"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, GitCompareArrows, Info, Scale, ThumbsUp } from "lucide-react";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { ConceptCard } from "@/components/domain/concept-card";
import { ProvenanceBadge, provenanceOf } from "@/components/domain/provenance-badge";
import { RecordDecisionDialog } from "@/components/domain/record-decision-dialog";
import { TraceId } from "@/components/domain/trace-id";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { ASSESSMENT, CONCEPT_STATUS, EVIDENCE_BASIS, EVALUATION_CATEGORY, RISK_LEVEL } from "@/lib/meta";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Concept, ID, Project, UserProfile } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import {
  BASIS_ORDER,
  COMPARE_MAX,
  COMPARE_MIN,
  compareAttributeRows,
  defaultCompareIds,
  evidenceCountsByBasis,
  latestEvaluations,
  openRisksForConcept,
  sortConceptsForPicker,
} from "./studio-helpers";

function parseIds(raw: string | null, project: Project): ID[] {
  const valid = new Set(project.concepts.map((c) => c.id));
  const ids = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => valid.has(s));
  const unique = [...new Set(ids)].slice(0, COMPARE_MAX);
  if (unique.length >= COMPARE_MIN) return unique;
  const fallback = defaultCompareIds(project);
  const merged = [...unique];
  for (const id of fallback) if (!merged.includes(id) && merged.length < COMPARE_MAX) merged.push(id);
  return merged;
}

function CompareTable({
  project,
  concepts,
  users,
  meId,
  onDecide,
}: {
  project: Project;
  concepts: Concept[];
  users: Record<ID, UserProfile>;
  meId: string | undefined;
  onDecide: (concept: Concept) => void;
}) {
  const t = useTranslations("App.Studio.compare");
  const tRoot = useTranslations("App.Studio");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const attrRows = useMemo(() => compareAttributeRows(concepts), [concepts]);
  const evals = useMemo(() => new Map(concepts.map((c) => [c.id, latestEvaluations(project, c.id)])), [project, concepts]);
  const label = (id: ID | undefined) => {
    if (!id) return "—";
    return id === meId ? tPeople("you") : (users[id]?.name ?? tRoot("common.aTeammate"));
  };

  const rowDefs: { key: string; label: string; render: (c: Concept) => React.ReactNode }[] = [
    {
      key: "status",
      label: t("rows.status"),
      render: (c) => {
        const s = CONCEPT_STATUS[c.status];
        return (
          <Badge tone={s.tone} icon={s.icon}>
            {mt.label("conceptStatus", c.status, s.label)}
          </Badge>
        );
      },
    },
    {
      key: "provenance",
      label: t("rows.provenance"),
      render: (c) => {
        const u = c.review.reviewedBy ? users[c.review.reviewedBy] : undefined;
        const kind = provenanceOf(c.origin, c.review);
        // Only AI content names its reviewer; human content already shows its author in “Created by”.
        return <ProvenanceBadge kind={kind} by={kind === "ai-accepted" && u ? label(u.id) : undefined} />;
      },
    },
    {
      key: "branch",
      label: t("rows.branchVersion"),
      render: (c) => (
        <span className="text-small text-fg">
          {c.branch} · <span className="tabular">v{c.version}</span>
        </span>
      ),
    },
    ...attrRows.map((row) => ({
      key: `attr-${row.key}`,
      label: row.label,
      render: (c: Concept) => {
        const v = row.values[c.id];
        return v ? <span className="text-small text-fg">{v}</span> : <span className="text-small text-fg-secondary">—</span>;
      },
    })),
    ...BASIS_ORDER.map((basis) => {
      const meta = EVIDENCE_BASIS[basis];
      const evidenceLabel: Record<typeof basis, string> = {
        measured: t("evidence.measured"),
        "user-feedback": t("evidence.userFeedback"),
        "ai-assumption": t("evidence.aiAssumption"),
        estimate: t("evidence.estimate"),
      };
      return {
        key: `ev-${basis}`,
        label: evidenceLabel[basis],
        render: (c: Concept) => {
          const n = evidenceCountsByBasis(project, c.id)[basis];
          return (
            <span className={cn("inline-flex items-center gap-1.5 text-small tabular", n === 0 ? "text-fg-secondary" : "text-fg")}>
              <meta.icon className="size-3.5 shrink-0" aria-hidden />
              {n}
            </span>
          );
        },
      };
    }),
    {
      key: "assessments",
      label: t("rows.assessments"),
      render: (c) => {
        const entries = Object.values(evals.get(c.id) ?? {}).filter(Boolean);
        if (!entries.length)
          return (
            <span className="text-small text-fg-secondary">
              {mt.label("assessment", "not-assessed", ASSESSMENT["not-assessed"].label)}
            </span>
          );
        return (
          <ul className="space-y-1">
            {entries.map((e) => {
              const a = ASSESSMENT[e!.assessment];
              const cat = EVALUATION_CATEGORY[e!.category];
              return (
                <li key={e!.id} className="flex flex-wrap items-center gap-1.5 text-small">
                  <span className="text-fg-secondary">{mt.label("evaluationCategory", e!.category, cat.label)}:</span>
                  <Badge tone={a.tone} size="sm" icon={a.icon}>
                    {mt.label("assessment", e!.assessment, a.label)}
                  </Badge>
                  {e!.origin === "ai" ? <span className="text-caption text-fg-secondary">{t("aiAssumption")}</span> : null}
                </li>
              );
            })}
          </ul>
        );
      },
    },
    {
      key: "risks",
      label: t("rows.risks"),
      render: (c) => {
        const risks = openRisksForConcept(project, c.id).filter((r) => r.review.status !== "dismissed");
        if (!risks.length) return <span className="text-small text-fg-secondary">{t("noneRecorded")}</span>;
        return (
          <ul className="space-y-1">
            {risks.map((r) => (
              <li key={r.id} className="text-small text-fg">
                <TraceId id={r.traceId} projectId={project.id} /> {r.title}{" "}
                <span className="text-caption text-fg-secondary">
                  {t("riskLine", {
                    likelihood: mt.label("riskLevel", r.likelihood, RISK_LEVEL[r.likelihood].label).toLowerCase(),
                    impact: mt.label("riskLevel", r.impact, RISK_LEVEL[r.impact].label).toLowerCase(),
                  })}
                </span>
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      key: "created",
      label: t("rows.createdBy"),
      render: (c) => <span className="text-small text-fg">{label(c.createdBy)}</span>,
    },
  ];

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-xs">
      <table className="w-full min-w-[640px] border-collapse text-left">
        <caption className="sr-only">{t("caption", { count: concepts.length })}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-44 min-w-40 border-b border-border bg-sunken px-4 py-3 text-small font-semibold text-fg-secondary">
              <span className="sr-only">{t("attribute")}</span>
            </th>
            {concepts.map((c) => (
              <th key={c.id} scope="col" className="min-w-56 border-b border-l border-border bg-sunken px-4 py-3 align-top font-normal">
                <span className="flex flex-wrap items-center gap-1.5">
                  <TraceId id={c.traceId} projectId={project.id} />
                </span>
                <span className="mt-1 block text-body font-semibold text-fg">{c.title}</span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`/projects/${project.id}/studio?concept=${c.id}`}>{tRoot("related.openInStudio")}</Link>
                  </Button>
                  <Button size="sm" variant="primary" leadingIcon={Scale} onClick={() => onDecide(c)}>
                    {tRoot("actions.recordDecision")}
                  </Button>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowDefs.map((row, i) => (
            <tr key={row.key} className={i % 2 === 1 ? "bg-canvas" : undefined}>
              <th
                scope="row"
                className={cn(
                  "sticky left-0 z-10 border-b border-border px-4 py-3 align-top text-small font-semibold text-fg-secondary",
                  i % 2 === 1 ? "bg-canvas" : "bg-surface",
                )}
              >
                {row.label}
              </th>
              {concepts.map((c) => (
                <td key={c.id} className="border-b border-l border-border px-4 py-3 align-top">
                  {row.render(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CompareView() {
  const t = useTranslations("App.Studio.compare");
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const users = useUsers();
  const session = useSession();
  const canDecide = useCan(project.id, "record-decisions");
  const [deciding, setDeciding] = useState<Concept | null>(null);

  const selectedIds = parseIds(searchParams.get("ids"), project);
  const selected = selectedIds.map((id) => project.concepts.find((c) => c.id === id)).filter((c): c is Concept => Boolean(c));
  const candidates = sortConceptsForPicker(project.concepts);

  const setIds = (ids: ID[]) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("ids", ids.join(","));
    router.replace(`/projects/${project.id}/studio/compare?${params.toString()}`, { scroll: false });
  };
  const toggle = (id: ID) => {
    if (selectedIds.includes(id)) {
      if (selectedIds.length <= COMPARE_MIN) {
        toast.info(t("keepMin", { min: COMPARE_MIN }));
        return;
      }
      setIds(selectedIds.filter((x) => x !== id));
    } else {
      if (selectedIds.length >= COMPARE_MAX) {
        toast.info(t("maxToast", { max: COMPARE_MAX }), { description: t("maxToastDesc") });
        return;
      }
      setIds([...selectedIds, id]);
    }
  };

  if (project.concepts.length < COMPARE_MIN) {
    return (
      <PageContainer>
        <PageHeader as="h2" title={t("title")} description={t("descriptionEmpty")} />
        <EmptyState
          size="lg"
          icon={GitCompareArrows}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={
            <Button asChild leadingIcon={GitCompareArrows}>
              <Link href={`/projects/${project.id}/studio`}>{t("goToStudio")}</Link>
            </Button>
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="full" className="space-y-6">
      <PageHeader
        as="h2"
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={`/projects/${project.id}/studio?concept=${selected[0]?.id ?? ""}`}>
              <ArrowLeft aria-hidden />
              {t("backToStudio")}
            </Link>
          </Button>
        }
      />

      <Section title={t("chooseTitle")} description={t("chooseDescription", { min: COMPARE_MIN, max: COMPARE_MAX })}>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {candidates.map((c) => {
            const isSelected = selectedIds.includes(c.id);
            return (
              <li key={c.id}>
                <ConceptCard
                  as="div"
                  concept={c}
                  projectId={project.id}
                  variant="compact"
                  selectable
                  selected={isSelected}
                  onSelectChange={() => toggle(c.id)}
                  evidence={evidenceCountsByBasis(project, c.id)}
                  disabled={!isSelected && selectedIds.length >= COMPARE_MAX}
                />
              </li>
            );
          })}
        </ul>
      </Section>

      {selected.length >= COMPARE_MIN ? (
        <>
          <Alert tone="info" icon={Info}>{t("alertCounts")}</Alert>
          <div className="hidden md:block">
            <CompareTable project={project} concepts={selected} users={users} meId={session?.userId} onDecide={(c) => canDecide && setDeciding(c)} />
          </div>
          <div className="space-y-4 md:hidden">
            <Alert tone="neutral" title={t("pairsTitle")}>
              {t("pairsBody", { count: selected.length })}
            </Alert>
            {pairs(selected).map(([a, b], i) => (
              <CompareTable key={`${a.id}-${b.id}`} project={project} concepts={[a, b]} users={users} meId={session?.userId} onDecide={(c) => canDecide && setDeciding(c)} />
            ))}
          </div>
        </>
      ) : (
        <Alert tone="warning" title={t("selectMinTitle")}>
          {t("selectMinBody")}
        </Alert>
      )}

      {deciding ? (
        <RecordDecisionDialog
          projectId={project.id}
          subject={{ type: "concept", id: deciding.id, label: deciding.title, traceId: deciding.traceId }}
          open={Boolean(deciding)}
          onOpenChange={(open) => !open && setDeciding(null)}
          defaultOutcome="selected"
        />
      ) : null}
    </PageContainer>
  );
}

/** Split a list into consecutive pairs for narrow screens. */
function pairs<T>(items: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let i = 0; i + 1 < items.length; i += 2) out.push([items[i], items[i + 1]]);
  return out;
}
