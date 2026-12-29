import { Suspense } from "react";
import { SignInView } from "@/components/modules/auth/auth-views";
import { Skeleton } from "@/components/ui/skeleton";
import { localizedMetadata } from "@/i18n/metadata";

export function generateMetadata() {
  return localizedMetadata("signIn");
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
      <SignInView />
    </Suspense>
  );
}
