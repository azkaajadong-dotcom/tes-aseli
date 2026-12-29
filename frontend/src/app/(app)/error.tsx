"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("App.Shell.error");
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className="mx-auto max-w-[960px] px-4 py-16 md:px-8">
      <ErrorState
        title={t("title")}
        description={t("description")}
        onRetry={() => retry()}
        details={message}
        action={
          <Button asChild variant="secondary">
            <Link href="/dashboard">{t("goToDashboard")}</Link>
          </Button>
        }
      />
    </div>
  );
}
