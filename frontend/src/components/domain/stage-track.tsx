"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { deriveStages } from "@/lib/store/derive";
import type { Project } from "@/lib/store/types";
import { cn } from "@/lib/utils";

/**
 * The Evolution Track: Raw Idea → … → Blueprint. Progress is derived from
 * stored project data (see derive.ts), never set by hand.
 */
export function StageTrack({ project, variant = "full", className }: { project: Project; variant?: "full" | "compact"; className?: string }) {
  const t = useTranslations("Domain.stageTrack");
  const tExtra = useTranslations("Domain.stageTrackExtra");
  const tStage = useTranslations("MetaLabels.stage");
  const stages = deriveStages(project);
  const done = stages.filter((s) => s.done).length;
  const current = stages.find((s) => s.current);

  if (variant === "compact") {
    const label = t("aria", { done, total: stages.length, next: current ? t("next", { label: tStage(current.key) }) : "" }) + ".";
    return (
      <div className={cn("min-w-0", className)}>
        <div role="img" aria-label={label} className="flex gap-1">
          {stages.map((s) => (
            <span
              key={s.key}
              title={t("tooltip", { label: tStage(s.key), status: s.done ? t("done") : s.current ? t("isNext") : t("notYet") })}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                s.done ? "bg-brand-solid" : s.current ? "bg-sky" : "bg-border",
              )}
            />
          ))}
        </div>
        <p className="mt-1.5 truncate text-caption text-fg-secondary" aria-hidden>
          {t("ofStages", { done, total: stages.length })}
          {current ? t("nextShort", { label: tStage(current.key) }) : null}
        </p>
      </div>
    );
  }

  return (
    <ol className={cn("grid gap-x-2 gap-y-4 sm:grid-cols-2 lg:grid-cols-5 2xl:grid-cols-10", className)} aria-label={t("listAria")}>
      {stages.map((s, i) => (
        <li key={s.key} className="relative min-w-0">
          <Link
            href={`/projects/${project.id}/${s.segment}`}
            className="group flex items-start gap-3 rounded-sm p-1 -m-1 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring 2xl:flex-col 2xl:gap-2"
            aria-current={s.current ? "step" : undefined}
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-caption font-semibold tabular",
                s.done && "bg-brand-solid text-on-brand",
                s.current && "border-2 border-brand bg-surface text-brand",
                !s.done && !s.current && "border border-border-control bg-surface text-fg-secondary",
              )}
            >
              {s.done ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-small font-semibold text-fg group-hover:text-brand">{tStage(s.key)}</span>
              <span className="block text-caption text-fg-secondary">
                <span className="sr-only">{s.done ? tExtra("doneSr") : s.current ? tExtra("nextSr") : tExtra("notStartedSr")}</span>
                {tExtra(`details.${s.detailKey}`, s.detailParams)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
