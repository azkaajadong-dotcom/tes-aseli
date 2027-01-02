import { Suspense } from "react";
import { ConfirmEmailView } from "@/components/modules/auth/auth-views";
import { Skeleton } from "@/components/ui/skeleton";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("confirmEmail");
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
      <ConfirmEmailView />
    </Suspense>
  );
}
