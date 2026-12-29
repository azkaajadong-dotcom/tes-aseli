"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Keyboard, LogOut, Settings, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeMenuRadioGroup } from "@/components/ui/theme-select";
import { useCurrentUser } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { useShell } from "./shell-context";

export function UserMenu() {
  const router = useRouter();
  const t = useTranslations("App.Shell.userMenu");
  const tCommon = useTranslations("App.Shell.common");
  const user = useCurrentUser();
  const signOut = useAppStore((s) => s.signOut);
  const { setShortcutsOpen } = useShell();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="grid size-10 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:size-11">
        <Avatar name={user.name} tint={user.avatarTint} size="md" aria-hidden />
        <span className="sr-only">{t("accountFor", { name: user.name })}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="px-2 pt-2 pb-1">
          <p className="truncate text-body font-semibold text-fg">{user.name}</p>
          <p className="truncate text-caption text-fg-secondary">{user.email ?? t("localAccount")}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={UserRound} onSelect={() => router.push("/profile")}>
          {tCommon("profile")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={Settings} onSelect={() => router.push("/settings")}>
          {tCommon("settings")}
        </DropdownMenuItem>
        <DropdownMenuItem icon={Keyboard} onSelect={() => setShortcutsOpen(true)}>
          {tCommon("keyboardShortcuts")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{tCommon("theme")}</DropdownMenuLabel>
        <ThemeMenuRadioGroup />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          icon={LogOut}
          onSelect={() => {
            void signOut().finally(() => router.push("/sign-in"));
          }}
        >
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
