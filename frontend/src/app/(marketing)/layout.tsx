import { getTranslations } from "next-intl/server";
import { MarketingFooter, MarketingHeader } from "@/components/marketing/site-chrome";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Common");
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="sr-only z-50 rounded-sm bg-brand-solid px-4 py-2 text-small font-semibold text-on-brand focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skipToContent")}
      </a>
      <MarketingHeader />
      <div className="flex-1">{children}</div>
      <MarketingFooter />
    </div>
  );
}
