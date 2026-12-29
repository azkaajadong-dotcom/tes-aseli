"use client";

import { ThemeProvider } from "next-themes";
import { LucideProvider } from "lucide-react";
import { Tooltip } from "radix-ui";
import { Toaster } from "@/components/ui/toaster";
import { AiLocaleSync } from "@/components/layout/ai-locale-sync";
import { StoreHydrator } from "@/lib/store/hydrator";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="karsavena-theme"
    >
      <LucideProvider strokeWidth={1.75}>
        <Tooltip.Provider delayDuration={250} skipDelayDuration={120}>
          <StoreHydrator />
          <AiLocaleSync />
          {children}
          <Toaster />
        </Tooltip.Provider>
      </LucideProvider>
    </ThemeProvider>
  );
}
