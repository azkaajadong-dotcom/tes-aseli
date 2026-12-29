"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, CircleHelp, Keyboard, Mail, Workflow } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { Kbd } from "@/components/ui/kbd";
import { useShell } from "./shell-context";

export function HelpMenu() {
  const router = useRouter();
  const t = useTranslations("App.Shell.help");
  const tCommon = useTranslations("App.Shell.common");
  const { setShortcutsOpen } = useShell();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t("label")} icon={CircleHelp} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem icon={Workflow} onSelect={() => router.push("/how-it-works")}>
          {t("howItWorks")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={BookOpen} onSelect={() => router.push("/faq")}>
          {t("faq")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={Keyboard} onSelect={() => setShortcutsOpen(true)}>
          {tCommon("keyboardShortcuts")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={Mail} onSelect={() => router.push("/contact")}>
          {t("contact")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SHORTCUTS: [string[], string][] = [
  [["Ctrl", "K"], "openSearch"],
  [["/"], "openSearchNotTyping"],
  [["Esc"], "close"],
  [["Tab"], "move"],
  [["Enter"], "send"],
  [["Shift", "Enter"], "newline"],
];

export function ShortcutsDialog() {
  const t = useTranslations("App.Shell.shortcuts");
  const tCommon = useTranslations("App.Shell.common");
  const { shortcutsOpen, setShortcutsOpen } = useShell();
  return (
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{tCommon("keyboardShortcuts")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="pb-6">
          <dl className="divide-y divide-border">
            {SHORTCUTS.map(([keys, labelKey]) => (
              <div key={labelKey} className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-small text-fg">{t(labelKey)}</dt>
                <dd className="flex shrink-0 gap-1">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
