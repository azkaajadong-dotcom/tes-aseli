import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BadgeCheck,
  CircleCheck,
  FileText,
  FlaskConical,
  Library,
  Lightbulb,
  MessageSquareQuote,
  Network,
  PenLine,
  Ruler,
  Scale,
  Shuffle,
  Sparkles,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarketingPageShell } from "./features-page";

const STEP_META: { key: "s1" | "s2" | "s3" | "s4" | "s5" | "s6" | "s7" | "s8" | "s9" | "s10"; n: string; icon: LucideIcon; trace: string }[] = [
  { key: "s1", n: "01", icon: PenLine, trace: "Idea v1 → v2" },
  { key: "s2", n: "02", icon: Sparkles, trace: "IS-01 … IS-08" },
  { key: "s3", n: "03", icon: Library, trace: "REF-01 … REF-06" },
  { key: "s4", n: "04", icon: Waypoints, trace: "EL-01 … EL-07" },
  { key: "s5", n: "05", icon: Shuffle, trace: "TR-01 … TR-04" },
  { key: "s6", n: "06", icon: Lightbulb, trace: "C-01 … C-05" },
  { key: "s7", n: "07", icon: Scale, trace: "DEC-01 … DEC-03" },
  { key: "s8", n: "08", icon: FlaskConical, trace: "T-01 · EV-01 … EV-04" },
  { key: "s9", n: "09", icon: Network, trace: "EV-03 → R-01" },
  { key: "s10", n: "10", icon: FileText, trace: "Blueprint v1" },
];

export default async function HowItWorksPage() {
  const t = await getTranslations("MarketingHow");
  return (
    <MarketingPageShell title={t("title")} intro={t("intro")} above={<Badge tone="brand">{t("badge")}</Badge>}>
      <ol className="relative space-y-6">
        <span aria-hidden className="absolute top-4 bottom-4 left-[27px] hidden w-px bg-border md:block" />
        {STEP_META.map((s) => (
          <li key={s.key} className="relative grid gap-4 md:grid-cols-[56px_minmax(0,1fr)] md:gap-6">
            <span className="relative z-10 grid size-14 place-items-center rounded-full border border-border bg-surface text-fg shadow-xs">
              <s.icon className="size-5 text-brand" aria-hidden />
            </span>
            <div className="rounded-xl border border-border bg-surface p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-caption text-fg-secondary tabular">{s.n}</span>
                <h2 className="text-h3 text-fg">{t(`steps.${s.key}.title`)}</h2>
                <Badge tone="outline" size="sm" className="ml-auto font-mono">{s.trace}</Badge>
              </div>
              <p className="mt-2 max-w-[68ch] text-body text-fg-secondary">{t(`steps.${s.key}.text`)}</p>
              <p className="mt-3 rounded-md bg-sunken px-3 py-2 text-small text-fg"><span className="font-semibold text-fg-secondary">{t("samplePrefix")}</span>{t(`steps.${s.key}.example`)}</p>
            </div>
          </li>
        ))}
      </ol>

      <section id="lineage" className="mt-20 scroll-mt-24 rounded-2xl border border-border bg-chrome p-6 sm:p-10" aria-labelledby="lineage-title">
        <h2 id="lineage-title" className="text-h2 text-fg">{t("lineageTitle")}</h2>
        <p className="mt-3 max-w-[64ch] text-body text-fg-secondary">{t("lineageIntro")}</p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface p-5">
            <p className="text-caption font-semibold text-fg-secondary">{t("followTrace")}</p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-caption font-mono">
              {["REF-01", "EL-01", "TR-01", "C-01", "C-05", "DEC-03", "O-01"].map((id, i) => (
                <span key={id} className="flex items-center gap-1.5">
                  {i > 0 ? <ArrowRight className="size-3 text-fg-secondary" aria-hidden /> : null}
                  <span className={id === "C-05" ? "rounded-xs border border-brand bg-selected px-1.5 py-0.5 text-brand-soft-fg" : "rounded-xs border border-border bg-sunken px-1.5 py-0.5 text-fg-secondary"}>{id}</span>
                </span>
              ))}
            </div>
            <p className="mt-3 text-small text-fg-secondary">{t("followTraceText")}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5">
            <p className="text-caption font-semibold text-fg-secondary">{t("readProvenance")}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone="neutral" icon={PenLine}>{t("human")}</Badge>
              <Badge tone="brand" icon={Sparkles} className="border border-dashed border-border-ai">{t("aiSuggestion")}</Badge>
              <Badge tone="success" icon={BadgeCheck}>{t("acceptedBy")}</Badge>
              <Badge tone="success" icon={Ruler}>{t("measured")}</Badge>
              <Badge tone="info" icon={MessageSquareQuote}>{t("userFeedback")}</Badge>
              <Badge tone="brand" icon={Sparkles} className="border border-dashed border-border-ai">{t("aiAssumption")}</Badge>
              <Badge tone="warning" icon={CircleCheck}>{t("estimate")}</Badge>
            </div>
            <p className="mt-3 text-small text-fg-secondary"><strong className="font-semibold text-fg">{t("dashedStrong")}</strong>{t("dashedRest")}</p>
          </div>
        </div>

        <div className="mt-8">
          <Button asChild size="lg" trailingIcon={ArrowRight}><Link href="/sign-up">{t("cta")}</Link></Button>
        </div>
      </section>
    </MarketingPageShell>
  );
}
