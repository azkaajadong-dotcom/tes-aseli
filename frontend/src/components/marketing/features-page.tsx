import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BadgeCheck,
  FileText,
  FlaskConical,
  Library,
  Lightbulb,
  Network,
  Scale,
  Shuffle,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function MarketingPageShell({ title, intro, children, above }: { title: string; intro?: string; children: React.ReactNode; above?: React.ReactNode }) {
  return (
    <main id="main-content">
      <div className="border-b border-border bg-chrome/50">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          {above}
          <h1 className="k-rise max-w-[24ch] text-h1 text-fg sm:text-display">{title}</h1>
          {intro ? <p className="mt-4 max-w-[62ch] text-body text-fg-secondary sm:text-[1rem] sm:leading-7">{intro}</p> : null}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">{children}</div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Features                                                            */
/* ------------------------------------------------------------------ */

const FEATURE_META: { id: "idea-intelligence" | "reference-discovery" | "innovation-studio" | "creative-lineage" | "evaluation" | "blueprint"; icon: LucideIcon; tint: string }[] = [
  { id: "idea-intelligence", icon: Lightbulb, tint: "bg-tint-sky text-tint-sky-fg" },
  { id: "reference-discovery", icon: Library, tint: "bg-tint-mint text-tint-mint-fg" },
  { id: "innovation-studio", icon: Shuffle, tint: "bg-tint-lavender text-tint-lavender-fg" },
  { id: "creative-lineage", icon: Network, tint: "bg-tint-sky text-tint-sky-fg" },
  { id: "evaluation", icon: Scale, tint: "bg-tint-peach text-tint-peach-fg" },
  { id: "blueprint", icon: FileText, tint: "bg-tint-pink text-tint-pink-fg" },
];

const FEATURE_KEYS = ["f1", "f2", "f3", "f4", "f5", "f6"] as const;

export default async function FeaturesPage() {
  const t = await getTranslations("MarketingFeatures");
  return (
    <MarketingPageShell
      title={t("title")}
      intro={t("intro")}
      above={<Badge tone="brand">{t("badge")}</Badge>}
    >
      <nav aria-label={t("onThisPage")} className="mb-12 flex flex-wrap gap-2">
        {FEATURE_META.map((m) => (
          <a key={m.id} href={`#${m.id}`} className="inline-flex h-9 items-center gap-2 rounded-full border border-border-strong bg-surface px-3 text-small font-medium text-fg-secondary hover:border-border-control hover:text-fg">
            <m.icon className="size-4" aria-hidden />
            {t(`modules.${m.id}.name`)}
          </a>
        ))}
      </nav>
      <div className="space-y-16">
        {FEATURE_META.map((m, i) => (
          <section key={m.id} id={m.id} aria-labelledby={`${m.id}-title`} className="scroll-mt-24 grid gap-8 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div>
              <span className={cn("grid size-11 place-items-center rounded-md", m.tint)}><m.icon className="size-5" aria-hidden /></span>
              <p className="mt-4 text-caption font-semibold text-fg-secondary">{t("moduleOf", { i: i + 1 })}</p>
              <h2 id={`${m.id}-title`} className="mt-1 text-h2 text-fg">{t(`modules.${m.id}.name`)}</h2>
              <p className="mt-2 max-w-[44ch] text-body text-fg-secondary">{t(`modules.${m.id}.purpose`)}</p>
              <div className="mt-5 rounded-lg border border-dashed border-border-ai bg-brand-subtle p-4">
                <p className="flex items-center gap-1.5 text-small font-semibold text-fg"><BadgeCheck className="size-4 text-brand" aria-hidden /> {t("honestyRule")}</p>
                <p className="mt-1 text-small text-fg-secondary">{t(`modules.${m.id}.honest`)}</p>
              </div>
              <p className="mt-4 text-caption text-fg-secondary"><FlaskConical className="mr-1 inline size-3.5" aria-hidden /> {t(`modules.${m.id}.sample`)}</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {FEATURE_KEYS.map((k) => (
                <li key={k} className="rounded-lg border border-border bg-canvas p-4">
                  <p className="text-small font-semibold text-fg">{t(`modules.${m.id}.features.${k}.title`)}</p>
                  <p className="mt-1 text-small text-fg-secondary">{t(`modules.${m.id}.features.${k}.text`)}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-16 grid gap-6 md:grid-cols-2" aria-label={t("alsoIncluded")}>
        <div className="rounded-2xl border border-border bg-chrome p-6 sm:p-8">
          <UsersRound className="size-5 text-brand" aria-hidden />
          <h2 className="mt-3 text-h3 text-fg">{t("collabTitle")}</h2>
          <p className="mt-1 text-small text-fg-secondary">{t("collabText")}</p>
        </div>
        <div className="rounded-2xl border border-border bg-chrome p-6 sm:p-8">
          <Sparkles className="size-5 text-brand" aria-hidden />
          <h2 className="mt-3 text-h3 text-fg">{t("assistantTitle")}</h2>
          <p className="mt-1 text-small text-fg-secondary">{t("assistantText")}</p>
        </div>
      </section>

      <div className="mt-14 flex flex-wrap gap-3">
        <Button asChild size="lg" trailingIcon={ArrowRight}><Link href="/sign-up">{t("startCreating")}</Link></Button>
        <Button asChild size="lg" variant="secondary"><Link href="/how-it-works">{t("exploreHow")}</Link></Button>
      </div>
    </MarketingPageShell>
  );
}
