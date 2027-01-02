import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, BookOpen, CircleHelp, FlaskConical, Mail, ShieldCheck, UsersRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { MarketingPageShell } from "./features-page";

/* ------------------------------------------------------------------ */
/* About                                                               */
/* ------------------------------------------------------------------ */

const BELIEF_KEYS = ["traceability", "honesty", "people", "beginners"] as const;
const WHO_KEYS = ["students", "creators", "communities", "teams", "researchers", "anyone"] as const;

export async function AboutPage() {
  const t = await getTranslations("MarketingInfo.about");
  return (
    <MarketingPageShell
      title={t("title")}
      intro={t("intro")}
      above={<Badge tone="brand">{t("badge")}</Badge>}
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-5 text-body text-fg-secondary">
          <h2 className="text-h2 text-fg">{t("whyTitle")}</h2>
          <p className="max-w-[68ch]">{t("whyP1")}</p>
          <p className="max-w-[68ch]">{t("whyP2")}</p>
          <h2 className="pt-4 text-h2 text-fg">{t("believeTitle")}</h2>
          <ul className="space-y-3">
            {BELIEF_KEYS.map((k) => (
              <li key={k} className="flex gap-3"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" /><span><strong className="font-semibold text-fg">{t(`beliefs.${k}.title`)}.</strong> {t(`beliefs.${k}.text`)}</span></li>
            ))}
          </ul>
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <h2 className="text-h4 text-fg">{t("whoTitle")}</h2>
            <ul className="mt-3 space-y-2 text-small text-fg-secondary">
              {WHO_KEYS.map((k) => (
                <li key={k} className="flex items-center gap-2"><UsersRound className="size-4 shrink-0 text-brand" aria-hidden />{t(`who.${k}`)}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-dashed border-border-ai bg-brand-subtle p-6">
            <h2 className="flex items-center gap-2 text-h4 text-fg"><FlaskConical className="size-4 text-brand" aria-hidden /> {t("honestTitle")}</h2>
            <p className="mt-2 text-small text-fg-secondary">{t("honestText")}</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <h2 className="text-h4 text-fg">{t("whereTitle")}</h2>
            <p className="mt-2 text-small text-fg-secondary">{t("whereText")}</p>
            <Button asChild variant="secondary" className="mt-4" trailingIcon={ArrowRight}><Link href="/how-it-works">{t("howItWorks")}</Link></Button>
          </div>
        </aside>
      </div>
    </MarketingPageShell>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

const FAQ_KEYS = ["q1", "q2", "q3", "q4", "q5", "q6", "q7", "q8", "q9", "q10", "q11", "q12"] as const;

export async function FaqPage() {
  const t = await getTranslations("MarketingInfo.faq");
  return (
    <MarketingPageShell title={t("title")} intro={t("intro")} above={<Badge tone="brand">{t("badge")}</Badge>}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="rounded-2xl border border-border bg-surface px-5 shadow-xs sm:px-6">
          <Accordion type="single" collapsible className="w-full">
            {FAQ_KEYS.map((k) => (
              <AccordionItem key={k} value={k} className="last:border-b-0">
                <AccordionTrigger>{t(`items.${k}.q`)}</AccordionTrigger>
                <AccordionContent>{t(`items.${k}.a`)}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-chrome p-5">
            <CircleHelp className="size-5 text-brand" aria-hidden />
            <h2 className="mt-2 text-h4 text-fg">{t("stillTitle")}</h2>
            <p className="mt-1 text-small text-fg-secondary">{t("stillText")}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Button asChild variant="secondary" size="sm" leadingIcon={BookOpen}><Link href="/how-it-works">{t("howItWorks")}</Link></Button>
              <Button asChild variant="secondary" size="sm" leadingIcon={Mail}><Link href="/contact">{t("contact")}</Link></Button>
            </div>
          </div>
        </aside>
      </div>
    </MarketingPageShell>
  );
}

/* ------------------------------------------------------------------ */
/* Contact                                                             */
/* ------------------------------------------------------------------ */

/**
 * Operational support address. Configured via NEXT_PUBLIC_CONTACT_EMAIL (a
 * real, monitored mailbox) — when unset the page falls back to a clearly
 * labelled placeholder instead of presenting an unroutable address as real.
 */
function contactAddress(): { address: string; placeholder: boolean } {
  const configured = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "").trim();
  if (configured && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured) && !configured.toLowerCase().endsWith(".example")) {
    return { address: configured, placeholder: false };
  }
  return { address: "hello@karsavena.example", placeholder: true };
}

export async function ContactPage() {
  const t = await getTranslations("MarketingInfo.contact");
  const { address, placeholder } = contactAddress();
  const emailKey = placeholder ? "emailText" : "emailTextLive";
  // Split the sentence around the address token so it can be styled.
  const [before, after] = t(emailKey, { address: "\u0000" }).split("\u0000");
  return (
    <MarketingPageShell title={t("title")} intro={t("intro")} above={<Badge tone="brand">{t("badge")}</Badge>}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <Mail className="size-5 text-brand" aria-hidden />
          <h2 className="mt-3 text-h3 text-fg">{t("emailTitle")}</h2>
          <p className="mt-1 text-small text-fg-secondary">{before}<span className="font-semibold text-fg">{address}</span>{after}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
          <ShieldCheck className="size-5 text-brand" aria-hidden />
          <h2 className="mt-3 text-h3 text-fg">{t("safetyTitle")}</h2>
          <p className="mt-1 text-small text-fg-secondary">{t("safetyBefore")} <strong className="font-semibold text-fg">{t("safetyStrong")}</strong> {t("safetyAfter")} <Link href="/privacy" className="font-medium text-brand underline underline-offset-4">{t("privacyPolicy")}</Link>.</p>
        </div>
      </div>
      <div className="mt-6 rounded-2xl border border-dashed border-border-ai bg-brand-subtle p-6">
        <h2 className="text-h4 text-fg">{t("localTitle")}</h2>
        <p className="mt-1 max-w-[68ch] text-small text-fg-secondary">{t("localText")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm"><Link href="/faq">{t("readFaq")}</Link></Button>
          <Button asChild variant="secondary" size="sm"><Link href="/how-it-works">{t("howItWorks")}</Link></Button>
        </div>
      </div>
    </MarketingPageShell>
  );
}

/* ------------------------------------------------------------------ */
/* Legal: Privacy & Terms                                              */
/* ------------------------------------------------------------------ */

/** ISO date of the last legal revision — shown as-is in both languages. */
export const LEGAL_UPDATED = "2026-12-27";

export async function LegalShell({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  const t = await getTranslations("MarketingInfo.legal");
  return (
    <main id="main-content">
      <div className="border-b border-border bg-chrome/50">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-14">
          <Badge tone="outline">{t("lastUpdated", { date: LEGAL_UPDATED })}</Badge>
          <h1 className="k-rise mt-3 text-h1 text-fg">{title}</h1>
          <p className="mt-3 max-w-[62ch] text-body text-fg-secondary">{intro}</p>
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:px-8">
        <aside className="rounded-lg border border-border bg-sunken p-4 text-small text-fg-secondary lg:sticky lg:top-24 lg:self-start">
          <p className="font-semibold text-fg">{t("plainTitle")}</p>
          <p className="mt-1">{t("plainText")}</p>
        </aside>
        <article className="min-w-0 space-y-8 text-body text-fg">{children}</article>
      </div>
    </main>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 space-y-3">
      <h2 id={`${id}-title`} className="text-h3 text-fg">{title}</h2>
      <div className="space-y-3 text-body text-fg-secondary [&_li]:text-fg-secondary [&_strong]:text-fg [&_a]:font-medium [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-4">{children}</div>
    </section>
  );
}
