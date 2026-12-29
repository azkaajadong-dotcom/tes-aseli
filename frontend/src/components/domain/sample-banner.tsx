import { useTranslations } from "next-intl";
import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shown on every screen of the sample project. */
export function SampleBanner({ className }: { className?: string }) {
  const t = useTranslations("Domain.sampleBanner");
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-3 rounded-md border border-border bg-sunken px-4 py-3 text-small text-fg",
        className,
      )}
    >
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-fg-secondary" aria-hidden />
      <p>
        <span className="font-semibold">{t("strong")}</span>{t("rest")}
      </p>
    </div>
  );
}
