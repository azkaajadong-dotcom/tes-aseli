import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { RequireAuth, SessionProvider } from "@/components/session-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <RequireAuth>
        <AppShell>{children}</AppShell>
      </RequireAuth>
    </SessionProvider>
  );
}
