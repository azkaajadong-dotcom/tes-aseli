import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, FlaskConical, MessageSquareQuote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarketingPageShell } from "./features-page";

/** Sample showcase (server-rendered, no session needed). Mirrors the seeded community entries. */
const SHOWCASE_KEYS: { key: "garden" | "flashcards" | "rack"; author: string; tags: string[]; looking: ("feedback" | "testers" | "collaborators")[]; counts: [number, number, number, number]; feedback?: "question" | "suggestion" }[] = [
  { key: "garden", author: "Ayu Lestari", tags: ["education", "water", "gardening"], looking: ["feedback", "testers"], counts: [7, 4, 3, 2], feedback: "question" },
  { key: "flashcards", author: "Dimas Hakim", tags: ["accessibility", "learning", "family"], looking: ["feedback", "collaborators"], counts: [9, 3, 2, 5] },
  { key: "rack", author: "Sari Wulandari", tags: ["bamboo", "reuse", "school"], looking: ["collaborators"], counts: [5, 2, 2, 1], feedback: "suggestion" },
];

export async function ShowcasePage() {
  const t = await getTranslations("MarketingShowcase");
  return (
    <MarketingPageShell title={t("title")} intro={t("intro")} above={<Badge tone="brand">{t("badge")}</Badge>}>
      <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {SHOWCASE_KEYS.map((p) => (
          <li key={p.key} className="flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand">{t(`items.${p.key}.stage`)}</Badge>
              <Badge tone="outline" icon={FlaskConical}>{t("sample")}</Badge>
            </div>
            <h2 className="mt-3 text-h4 text-fg">{t(`items.${p.key}.title`)}</h2>
            <p className="mt-1 text-caption text-fg-secondary">{t("sharedBy", { author: p.author })}</p>
            <p className="mt-2 text-small text-fg-secondary">{t(`items.${p.key}.summary`)}</p>
            <dl className="mt-4 grid grid-cols-4 gap-2 rounded-md bg-sunken px-3 py-2 text-center">
              {([["references", p.counts[0]], ["concepts", p.counts[1]], ["decisions", p.counts[2]], ["evidence", p.counts[3]]] as const).map(([k, n]) => (
                <div key={k}><dt className="text-caption text-fg-secondary">{t(k)}</dt><dd className="text-body font-semibold text-fg tabular">{n}</dd></div>
              ))}
            </dl>
            {p.feedback ? (
              <blockquote className="mt-3 rounded-md border border-border bg-canvas p-3 text-small text-fg">
                <MessageSquareQuote className="mb-1 size-4 text-fg-secondary" aria-hidden />
                <span className="mb-1 block text-caption font-semibold text-fg-secondary">{p.feedback === "question" ? t("communityQuestion") : t("communitySuggestion")}</span>
                “{t(`items.${p.key}.feedback`)}”
              </blockquote>
            ) : null}
            <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
              {p.looking.map((l) => <Badge key={l} tone="neutral" size="sm">{t(`looking.${l}`)}</Badge>)}
              <span className="ml-auto text-caption text-fg-secondary">#{p.tags.join(" #")}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-12 rounded-2xl border border-border bg-chrome p-6 sm:p-8">
        <h2 className="text-h3 text-fg">{t("ctaTitle")}</h2>
        <p className="mt-2 max-w-[62ch] text-body text-fg-secondary">{t("ctaText")}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild trailingIcon={ArrowRight}><Link href="/sign-up">{t("startCreating")}</Link></Button>
          <Button asChild variant="secondary"><Link href="/sign-in">{t("signIn")}</Link></Button>
        </div>
      </div>
    </MarketingPageShell>
  );
}
