import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  ArrowUpRight,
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
  UsersRound,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import { BrandMark } from "@/components/layout/brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Product preview — built from the real design system, not a mockup  */
/* ------------------------------------------------------------------ */

async function ProductPreview() {
  const t = await getTranslations("Landing.preview");
  return (
    <div
      className="glass relative rounded-2xl p-2 sm:p-3"
      role="img"
      aria-label={t("aria")}
    >
      {/* Ambient halo behind the window */}
      <div aria-hidden className="pointer-events-none absolute -inset-8 -z-10 rounded-[2.5rem] bg-brand-solid opacity-[0.16] blur-3xl" />
      <div className="overflow-hidden rounded-xl border border-border bg-canvas/90">
        {/* Window chrome */}
        <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2.5">
          <BrandMark className="size-5" />
          <span className="text-caption font-bold tracking-wider text-fg">KARSAVENA</span>
          <span className="ml-2 hidden rounded-full bg-brand-subtle px-2 py-0.5 text-caption font-medium text-brand-soft-fg sm:inline">
            {t("sampleProject")}
          </span>
          <span className="ml-auto flex gap-1.5" aria-hidden>
            <span className="size-2 rounded-full bg-border-strong" />
            <span className="size-2 rounded-full bg-border-strong" />
            <span className="size-2 rounded-full bg-border-strong" />
          </span>
        </div>
        {/* Evolution track */}
        <div className="border-b border-border bg-surface px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-1">
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < 9 ? "bg-brand-solid" : i === 9 ? "bg-sky" : "bg-border")} />
            ))}
          </div>
          <p className="mt-1.5 text-caption text-fg-secondary">
            <span className="font-semibold text-fg tabular">9</span> {t("stagesDone")} · {t("nextLabel")}: <span className="font-medium text-fg">{t("nextStage")}</span>
          </p>
        </div>
        {/* Workspace body */}
        <div className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] sm:p-4">
          <div className="min-w-0 space-y-3">
            <div className="rounded-lg border border-border bg-surface p-3 shadow-xs sm:p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="code-id rounded-xs border border-border bg-sunken px-1.5 text-caption text-fg-secondary">C-05</span>
                <Badge tone="success" icon={CircleCheck} size="sm">{t("selected")}</Badge>
                <span className="text-caption text-fg-secondary">{t("branch")}</span>
              </div>
              <p className="mt-2 text-h4 text-fg">{t("conceptTitle")}</p>
              <p className="mt-1 text-small text-fg-secondary">{t("conceptText")}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-caption">
                <div><dt className="font-semibold text-fg-secondary">{t("coreMechanism")}</dt><dd className="text-fg">{t("coreMechanismValue")}</dd></div>
                <div><dt className="font-semibold text-fg-secondary">{t("weakPoint")}</dt><dd className="text-fg">{t("weakPointValue")}</dd></div>
              </dl>
            </div>
            <div className="rounded-lg border border-border bg-surface p-3 shadow-xs">
              <p className="mb-2 text-caption font-semibold text-fg-secondary">{t("evidenceHeading")}</p>
              <ul className="space-y-1.5 text-caption">
                <li className="flex items-center gap-1.5"><Ruler className="size-3.5 shrink-0 text-success" aria-hidden /><span className="code-id shrink-0 text-fg-secondary">EV-01</span><Badge tone="success" size="sm">{t("measured")}</Badge><span className="truncate text-fg">{t("ev1")}</span></li>
                <li className="flex items-center gap-1.5"><MessageSquareQuote className="size-3.5 shrink-0 text-info" aria-hidden /><span className="code-id shrink-0 text-fg-secondary">EV-02</span><Badge tone="info" size="sm">{t("userFeedback")}</Badge><span className="truncate text-fg">{t("ev2")}</span></li>
                <li className="flex items-center gap-1.5"><Sparkles className="size-3.5 shrink-0 text-brand" aria-hidden /><span className="code-id shrink-0 text-fg-secondary">EV-03</span><Badge tone="brand" size="sm" className="border border-dashed border-border-ai">{t("aiAssumption")}</Badge><span className="truncate text-fg">{t("ev3")}</span></li>
              </ul>
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            <div className="rounded-lg border border-dashed border-border-ai bg-brand-subtle p-3">
              <div className="flex items-center gap-1.5">
                <Badge tone="brand" size="sm" icon={Sparkles} className="border border-dashed border-border-ai">{t("aiSuggestion")}</Badge>
              </div>
              <p className="mt-2 text-small font-semibold text-fg">{t("proposalTitle")}</p>
              <p className="mt-0.5 text-caption text-fg-secondary">{t("proposalText")}</p>
              <div className="mt-2 flex gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-sm bg-surface px-2 py-1 text-caption font-semibold text-fg ring-1 ring-border"><CircleCheck className="size-3" aria-hidden />{t("accept")}</span>
                <span className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-caption font-semibold text-fg-secondary"><PenLine className="size-3" aria-hidden />{t("edit")}</span>
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-3 shadow-xs">
              <p className="flex items-center gap-1.5 text-caption font-semibold text-fg-secondary"><Scale className="size-3.5" aria-hidden /> {t("decision")} · <span className="code-id">DEC-03</span></p>
              <p className="mt-1 text-small font-semibold text-fg">{t("decisionTitle")}</p>
              <p className="mt-0.5 text-caption text-fg-secondary">{t("decisionWhy")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-caption text-fg-secondary"><Badge tone="neutral" size="sm" icon={PenLine}>{t("human")}</Badge> <span>{t("decisionBy")}</span></div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-3 shadow-xs">
              <p className="mb-1.5 text-caption font-semibold text-fg-secondary">{t("lineage")}</p>
              <div className="flex flex-wrap items-center gap-1 text-caption">
                <span className="code-id rounded-xs border border-border bg-sunken px-1 text-fg-secondary">EL-05</span>
                <ArrowRight className="size-3 text-fg-secondary" aria-hidden />
                <span className="code-id rounded-xs border border-border bg-sunken px-1 text-fg-secondary">TR-04</span>
                <ArrowRight className="size-3 text-fg-secondary" aria-hidden />
                <span className="code-id rounded-xs border border-brand bg-selected px-1 text-brand-soft-fg">C-05</span>
                <ArrowRight className="size-3 text-fg-secondary" aria-hidden />
                <span className="code-id rounded-xs border border-border bg-sunken px-1 text-fg-secondary">DEC-03</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                           */
/* ------------------------------------------------------------------ */

const MODULE_KEYS: { key: "idea" | "references" | "studio" | "lineage" | "evaluation" | "blueprint"; icon: LucideIcon; tint: string; href: string; previewKey: string }[] = [
  { key: "idea", icon: Lightbulb, tint: "bg-tint-sky text-tint-sky-fg", href: "/features#idea-intelligence", previewKey: "dna" },
  { key: "references", icon: Library, tint: "bg-tint-mint text-tint-mint-fg", href: "/features#reference-discovery", previewKey: "ref" },
  { key: "studio", icon: Shuffle, tint: "bg-tint-lavender text-tint-lavender-fg", href: "/features#innovation-studio", previewKey: "tr" },
  { key: "lineage", icon: Network, tint: "bg-tint-sky text-tint-sky-fg", href: "/features#creative-lineage", previewKey: "lineage" },
  { key: "evaluation", icon: Scale, tint: "bg-tint-peach text-tint-peach-fg", href: "/features#evaluation", previewKey: "eval" },
  { key: "blueprint", icon: FileText, tint: "bg-tint-pink text-tint-pink-fg", href: "/features#blueprint", previewKey: "bp" },
];

const WORKFLOW_KEYS: { key: "rawIdea" | "analysis" | "references" | "extraction" | "transformation" | "alternatives" | "decisions" | "testing" | "iteration" | "blueprint"; icon: LucideIcon }[] = [
  { key: "rawIdea", icon: PenLine },
  { key: "analysis", icon: Sparkles },
  { key: "references", icon: Library },
  { key: "extraction", icon: Waypoints },
  { key: "transformation", icon: Shuffle },
  { key: "alternatives", icon: Lightbulb },
  { key: "decisions", icon: Scale },
  { key: "testing", icon: FlaskConical },
  { key: "iteration", icon: Network },
  { key: "blueprint", icon: FileText },
];

const PROVENANCE_KEYS: { key: "human" | "aiSuggestion" | "accepted" | "measured" | "feedback" | "aiAssumption" | "estimate"; icon: LucideIcon; tone: "neutral" | "brand" | "success" | "info" | "warning"; dashed?: boolean }[] = [
  { key: "human", icon: PenLine, tone: "neutral" },
  { key: "aiSuggestion", icon: Sparkles, tone: "brand", dashed: true },
  { key: "accepted", icon: BadgeCheck, tone: "success" },
  { key: "measured", icon: Ruler, tone: "success" },
  { key: "feedback", icon: MessageSquareQuote, tone: "info" },
  { key: "aiAssumption", icon: Sparkles, tone: "brand", dashed: true },
  { key: "estimate", icon: CircleCheck, tone: "warning", dashed: true },
];

const SHOWCASE_KEYS: { key: "garden" | "flashcards" | "rack"; tags: string[] }[] = [
  { key: "garden", tags: ["education", "water"] },
  { key: "flashcards", tags: ["accessibility", "learning"] },
  { key: "rack", tags: ["bamboo", "reuse"] },
];

const ACTIVITY_KEYS: { who: string; tag: "Sample" | "AI"; whatKey: "a1" | "a2" | "a3" | "a4"; whenKey: "d3" | "d4" | "d5" | "d2" }[] = [
  { who: "Nadia Putri", tag: "Sample", whatKey: "a1", whenKey: "d3" },
  { who: "Raka Pratama", tag: "Sample", whatKey: "a2", whenKey: "d4" },
  { who: "Raka Pratama", tag: "Sample", whatKey: "a3", whenKey: "d5" },
  { who: "Demo AI", tag: "AI", whatKey: "a4", whenKey: "d2" },
];

export async function LandingPage() {
  const t = await getTranslations("Landing");
  const tc = await getTranslations("Common");
  return (
    <main id="main-content">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="relative mx-auto grid w-full max-w-[1200px] gap-12 px-4 pt-14 pb-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:items-center lg:gap-12 lg:px-8 lg:pt-20 lg:pb-24">
          <div className="min-w-0">
            <div className="k-rise" style={{ "--k-delay": "0ms" } as React.CSSProperties}>
              <Badge tone="brand" icon={Sparkles} className="border border-dashed border-border-ai bg-surface/70">
                {t("hero.badge")}
              </Badge>
            </div>
            <h1
              className="k-rise mt-5 text-display font-bold tracking-[-0.03em] text-fg lg:text-hero"
              style={{ "--k-delay": "70ms" } as React.CSSProperties}
            >
              {t("hero.titleBefore")}
              <span className="text-brand">{t("hero.titleHighlight")}</span>
              {t("hero.titleAfter")}
            </h1>
            <p
              className="k-rise mt-5 max-w-[50ch] text-[1.0625rem] leading-7 text-fg-secondary"
              style={{ "--k-delay": "140ms" } as React.CSSProperties}
            >
              {t("hero.intro")}
            </p>
            <div className="k-rise mt-7 flex flex-wrap gap-3" style={{ "--k-delay": "210ms" } as React.CSSProperties}>
              <Button asChild size="lg" trailingIcon={ArrowRight} className="cta-blue shadow-brand hover:shadow-none">
                <Link href="/sign-up">{t("hero.startCreating")}</Link>
              </Button>
              <Button asChild size="lg" variant="secondary" leadingIcon={Waypoints}>
                <Link href="/how-it-works">{t("hero.exploreHow")}</Link>
              </Button>
            </div>
            <p className="k-rise mt-4 flex items-center gap-1.5 text-small text-fg-secondary" style={{ "--k-delay": "280ms" } as React.CSSProperties}>
              <FlaskConical className="size-4" aria-hidden />
              {t("hero.localNote")}
            </p>
          </div>
          <div className="k-reveal min-w-0" style={{ "--k-delay": "160ms" } as React.CSSProperties}>
            <ProductPreview />
          </div>
        </div>
      </section>

      {/* Problem */}
      <section className="border-y border-border bg-surface/70" aria-labelledby="problem-title">
        <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:px-8 lg:py-20">
          <div>
            <h2 id="problem-title" className="text-h2 text-fg sm:text-h1">{t("problem.title")}</h2>
            <p className="mt-3 max-w-[46ch] text-body text-fg-secondary">{t("problem.intro")}</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {(["vague", "lost", "blackBox", "decisions"] as const).map((k) => (
              <li key={k} className="rounded-lg border border-border bg-surface p-4 shadow-xs transition-[border-color,box-shadow] duration-200 hover:border-border-strong hover:shadow-sm">
                <p className="text-body font-semibold text-fg">{t(`problem.items.${k}.title`)}</p>
                <p className="mt-1 text-small text-fg-secondary">{t(`problem.items.${k}.text`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Approach */}
      <section className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24" aria-labelledby="approach-title">
        <div className="max-w-[60ch]">
          <h2 id="approach-title" className="text-h2 text-fg sm:text-h1">{t("approach.title")}</h2>
          <p className="mt-3 text-body text-fg-secondary">{t("approach.intro")}</p>
        </div>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {([
            { key: "path", icon: Network },
            { key: "confirmed", icon: BadgeCheck },
            { key: "evidence", icon: Ruler },
          ] as const).map(({ key, icon: Icon }, i) => (
            <div key={key} className="group relative rounded-xl border border-border bg-surface p-6 shadow-xs transition-[border-color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md">
              <span className="grid size-10 place-items-center rounded-md bg-brand-soft text-brand-soft-fg transition-shadow duration-300 group-hover:shadow-glow"><Icon className="size-5" aria-hidden /></span>
              <h3 className="mt-4 text-h4 text-fg">{t(`approach.items.${key}.title`)}</h3>
              <p className="mt-1.5 text-small text-fg-secondary">{t(`approach.items.${key}.text`)}</p>
              <span aria-hidden className="absolute top-6 right-6 text-caption font-semibold text-fg-secondary tabular">{i + 1}/3</span>
            </div>
          ))}
        </div>
      </section>

      {/* Modules */}
      <section className="border-y border-border bg-surface/70" aria-labelledby="modules-title">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-[56ch]">
              <h2 id="modules-title" className="text-h2 text-fg sm:text-h1">{t("modules.title")}</h2>
              <p className="mt-3 text-body text-fg-secondary">{t("modules.intro")}</p>
            </div>
            <Button asChild variant="secondary" trailingIcon={ArrowRight}>
              <Link href="/features">{t("modules.allFeatures")}</Link>
            </Button>
          </div>
          <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {MODULE_KEYS.map((m) => (
              <li key={m.key}>
                <Link
                  href={m.href}
                  className="group flex h-full flex-col rounded-xl border border-border bg-surface p-6 shadow-xs transition-[border-color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className={cn("grid size-10 place-items-center rounded-md transition-shadow duration-300 group-hover:shadow-glow", m.tint)}>
                      <m.icon className="size-5" aria-hidden />
                    </span>
                    <ArrowUpRight className="size-4 text-fg-secondary transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand" aria-hidden />
                  </div>
                  <h3 className="mt-4 text-h4 text-fg group-hover:text-brand">{t(`modules.items.${m.key}.title`)}</h3>
                  <p className="mt-1.5 text-small text-fg-secondary">{t(`modules.items.${m.key}.text`)}</p>
                  <ul className="mt-4 space-y-1.5">
                    {(["p1", "p2", "p3"] as const).map((pk) => (
                      <li key={pk} className="flex items-center gap-2 text-small text-fg">
                        <CircleCheck className="size-3.5 shrink-0 text-brand" aria-hidden />
                        {t(`modules.items.${m.key}.${pk}`)}
                      </li>
                    ))}
                  </ul>
                  {/* A real trace-ID line from the sample project — the product's own language. */}
                  <p className="code-id mt-auto pt-5 text-caption text-fg-secondary">{t(`modules.preview.${m.previewKey}`)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Workflow — a rail of 10 nodes */}
      <section className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24" aria-labelledby="workflow-title">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-[60ch]">
            <h2 id="workflow-title" className="text-h2 text-fg sm:text-h1">{t("workflow.title")}</h2>
            <p className="mt-3 text-body text-fg-secondary">{t("workflow.intro")}</p>
          </div>
          <Button asChild variant="secondary" trailingIcon={ArrowRight}>
            <Link href="/how-it-works">{t("workflow.walkthrough")}</Link>
          </Button>
        </div>

        <ol className="relative mt-12 grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
          {/* Connector rails (desktop): top + bottom row lines */}
          <li aria-hidden className="pointer-events-none absolute top-[19px] right-6 left-6 hidden h-px bg-gradient-to-r from-transparent via-border-strong to-transparent lg:block" />
          <li aria-hidden className="pointer-events-none absolute top-[calc(50%+19px)] right-6 left-6 hidden h-px bg-gradient-to-r from-transparent via-border-strong to-transparent lg:block" />
          {WORKFLOW_KEYS.map((s, i) => (
            <li key={s.key} className="relative">
              <div className="flex items-center gap-3 lg:flex-col lg:items-start">
                <span
                  className={cn(
                    "relative z-10 grid size-10 shrink-0 place-items-center rounded-full border bg-surface shadow-xs transition-[box-shadow,border-color,color] duration-200",
                    "border-brand/35 text-brand",
                    "hover:border-brand hover:shadow-glow",
                  )}
                >
                  <s.icon className="size-4" aria-hidden />
                </span>
                <span className="text-caption font-semibold text-fg-secondary tabular lg:mt-3">{t("workflow.stage", { n: String(i + 1).padStart(2, "0") })}</span>
              </div>
              <p className="mt-2 text-body font-semibold text-fg">{t(`workflow.steps.${s.key}.label`)}</p>
              <p className="mt-0.5 max-w-[26ch] text-caption text-fg-secondary">{t(`workflow.steps.${s.key}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Traceable creative evolution */}
      <section className="border-y border-border bg-chrome/50" aria-labelledby="trace-title">
        <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:px-8 lg:py-24">
          <div>
            <h2 id="trace-title" className="text-h2 text-fg sm:text-h1">{t("trace.title")}</h2>
            <p className="mt-3 max-w-[46ch] text-body text-fg-secondary">
              {t("trace.introBefore")}<span className="code-id rounded-xs border border-border bg-surface px-1.5 text-caption">DEC-03</span> {tc("or")}{" "}
              <span className="code-id rounded-xs border border-border bg-surface px-1.5 text-caption">EV-01</span>{t("trace.introAfter")}
            </p>
            <p className="mt-4 max-w-[46ch] text-body text-fg-secondary">
              <strong className="font-semibold text-fg">{t("trace.ruleStrong")}</strong>{t("trace.ruleRest")}
            </p>
            <div className="mt-6">
              <Button asChild variant="secondary" trailingIcon={ArrowRight}>
                <Link href="/how-it-works#lineage">{t("trace.cta")}</Link>
              </Button>
            </div>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {PROVENANCE_KEYS.map((p) => (
              <li key={p.key} className={cn("rounded-lg border p-4", p.dashed ? "border-dashed border-border-ai bg-brand-subtle" : "border-border bg-surface shadow-xs")}>
                <Badge tone={p.tone} icon={p.icon} className={p.dashed ? "border border-dashed border-border-ai" : undefined}>{t(`trace.marks.${p.key}.label`)}</Badge>
                <p className="mt-2 text-small text-fg-secondary">{t(`trace.marks.${p.key}.text`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Collaboration */}
      <section className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24" aria-labelledby="collab-title">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <h2 id="collab-title" className="text-h2 text-fg sm:text-h1">{t("collab.title")}</h2>
            <p className="mt-3 max-w-[52ch] text-body text-fg-secondary">{t("collab.intro")}</p>
            <ul className="mt-6 space-y-4">
              {([
                [UsersRound, "roles"],
                [Scale, "decisions"],
                [MessageSquareQuote, "feedback"],
              ] as const).map(([Icon, key]) => (
                <li key={key} className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-soft-fg"><Icon className="size-4" aria-hidden /></span>
                  <span><span className="block text-body font-semibold text-fg">{t(`collab.${key}.title`)}</span><span className="block text-small text-fg-secondary">{t(`collab.${key}.text`)}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
            <p className="flex items-center justify-between text-caption font-semibold text-fg-secondary">
              <span>{t("collab.activityTitle")}</span>
              <span className="code-id font-medium">{t("collab.livePreview")}</span>
            </p>
            <ul className="mt-3 space-y-3">
              {ACTIVITY_KEYS.map((e) => (
                <li key={e.whatKey} className="flex items-start gap-3 text-small">
                  <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-caption font-semibold", e.tag === "AI" ? "border border-dashed border-border-ai bg-brand-subtle text-brand" : "bg-tint-lavender text-tint-lavender-fg")}>
                    {e.tag === "AI" ? <Sparkles className="size-3" /> : e.who.split(" ").map((w) => w[0]).join("")}
                  </span>
                  <span className="min-w-0"><span className="font-semibold text-fg">{e.who}</span> {t(`collab.activity.${e.whatKey}`)}<span className="block text-caption text-fg-secondary">{t(`collab.when.${e.whenKey}`)}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Showcase */}
      <section className="border-y border-border bg-surface/70" aria-labelledby="showcase-title">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-[56ch]">
              <h2 id="showcase-title" className="text-h2 text-fg sm:text-h1">{t("showcase.title")}</h2>
              <p className="mt-3 text-body text-fg-secondary">{t("showcase.intro")}</p>
            </div>
            <Button asChild variant="secondary" trailingIcon={ArrowRight}>
              <Link href="/showcase">{t("showcase.browse")}</Link>
            </Button>
          </div>
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {SHOWCASE_KEYS.map((p) => (
              <li key={p.key}>
                <Link
                  href="/showcase"
                  className="group flex h-full flex-col rounded-xl border border-border bg-surface p-5 shadow-xs transition-[border-color,box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand" size="sm">{t(`showcase.items.${p.key}.stage`)}</Badge>
                    <Badge tone="outline" size="sm" icon={FlaskConical}>{t("showcase.sample")}</Badge>
                  </div>
                  <h3 className="mt-3 text-h4 text-fg group-hover:text-brand">{t(`showcase.items.${p.key}.title`)}</h3>
                  <p className="mt-1.5 text-small text-fg-secondary">{t(`showcase.items.${p.key}.text`)}</p>
                  <p className="mt-auto pt-4 text-caption text-fg-secondary">#{p.tags.join(" #")}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto w-full max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-[linear-gradient(135deg,var(--k-brand-soft),var(--k-surface)_55%,var(--k-brand-subtle))] px-6 py-12 shadow-sm sm:px-12 sm:py-16">
          <div aria-hidden className="pointer-events-none absolute -top-28 -right-20 size-80 rounded-full bg-brand-solid opacity-20 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 size-72 rounded-full bg-info opacity-20 blur-3xl" />
          <div className="relative max-w-[56ch]">
            <h2 className="text-h1 text-fg sm:text-display">{t("cta.title")}</h2>
            <p className="mt-3 text-body text-fg-secondary">{t("cta.intro")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild size="lg" trailingIcon={ArrowRight} className="cta-blue shadow-brand hover:shadow-none">
                <Link href="/sign-up">{t("cta.start")}</Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/how-it-works">{t("cta.explore")}</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
