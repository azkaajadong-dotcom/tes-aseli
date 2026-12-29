import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/** Deterministic placeholder for the app shell while local data loads (also the prerendered HTML). */
export function ShellSkeleton({ label }: { label?: string }) {
  const t = useTranslations("App.Shell.shell");
  const status = label ?? t("loading");
  return (
    <div className="flex min-h-dvh" aria-busy="true">
      <div className="glass-side hidden w-[248px] shrink-0 lg:block">
        <div className="flex h-[68px] items-center gap-2.5 px-4">
          <Skeleton className="size-8 rounded-sm" />
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="space-y-2 px-3">
          <Skeleton className="h-12 w-full" />
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-[68px] items-center gap-3 border-b border-border px-4 md:px-8">
          <Skeleton className="h-10 w-full max-w-md" />
          <Skeleton className="ml-auto size-10 rounded-full" />
        </div>
        <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 md:px-8">
          <p className="sr-only" role="status">
            {status}
          </p>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
          <div className="grid gap-6 md:grid-cols-3">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
