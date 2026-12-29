"use client";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useShell } from "./shell-context";
import { SidebarContent } from "./sidebar";

/** Below lg the sidebar becomes a left sheet opened from the topbar. */
export function MobileNav() {
  const { mobileNavOpen, setMobileNavOpen } = useShell();
  return (
    <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
      <SheetContent side="left" size="sm" aria-describedby={undefined} className="glass-strong p-0">
        <VisuallyHidden>
          <SheetTitle>Navigation</SheetTitle>
        </VisuallyHidden>
        <SidebarContent onNavigate={() => setMobileNavOpen(false)} surface="raised" />
      </SheetContent>
    </Sheet>
  );
}
