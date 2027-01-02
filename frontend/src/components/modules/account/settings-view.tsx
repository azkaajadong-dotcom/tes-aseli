"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Download, HardDrive, Save, ShieldCheck, Sparkles, Trash2, UserRound } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SimpleSelect } from "@/components/ui/select";
import { SwitchField } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LocaleSelect } from "@/components/ui/locale-select";
import { ThemeSelect } from "@/components/ui/theme-select";
import { toast } from "@/components/ui/toast";
import { useCurrentUser, usePreferences, useProjects, useSession } from "@/lib/store/hooks";
import { PREFERENCES_STORAGE_KEY, useAppStore } from "@/lib/store/store";
import { DeleteAccountCard } from "./delete-account-card";
import type { AgeGroup, Preferences } from "@/lib/store/types";
import { downloadTextFile, formatDate } from "@/lib/utils";

const TABS = ["appearance", "account", "ai", "notifications", "privacy"] as const;
type Tab = (typeof TABS)[number];

function makeAccountSchema(messages: { nameMin: string; emailInvalid: string }) {
  return z.object({
    name: z.string().trim().min(2, messages.nameMin).max(60),
    email: z.string().trim().max(120).refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), messages.emailInvalid),
    ageGroup: z.enum(["under-13", "13-17", "18-plus"]),
  });
}
type AccountValues = z.infer<ReturnType<typeof makeAccountSchema>>;

function AccountForm() {
  const t = useTranslations("App.Account.settings");
  const user = useCurrentUser();
  const updateDisplayName = useAppStore((s) => s.updateDisplayName);
  const setAgeGroup = useAppStore((s) => s.setAgeGroup);
  const [saving, setSaving] = useState(false);
  const schema = useMemo(() => makeAccountSchema({ nameMin: t("errors.nameMin"), emailInvalid: t("errors.emailInvalid") }), [t]);
  const recordedAge = user?.ageGroup ?? null;
  const form = useForm<AccountValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    values: { name: user?.name ?? "", email: user?.email ?? "", ageGroup: recordedAge ?? "18-plus" },
  });
  const age = form.watch("ageGroup");
  const minor = age !== "18-plus";
  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    setSaving(true);
    // The display name is stored on the server. The age group can only be
    // recorded ONCE (accounts created before age was persisted): once recorded
    // it is read-only and the server refuses any change, so a minor cannot
    // self-promote to "18-plus".
    const ageToRecord = recordedAge === null ? (v.ageGroup as AgeGroup) : null;
    void updateDisplayName(v.name)
      .then(async () => {
        // Recording the age group is separate: if the server cannot store it
        // yet (e.g. the age columns are not available), the name change still
        // succeeded and is reported as such, with a clear warning.
        if (ageToRecord) {
          try {
            await setAgeGroup(ageToRecord);
          } catch (ageError: unknown) {
            toast.warning(t("form.ageNotSaved"), {
              description: ageError instanceof Error ? ageError.message : String(ageError),
            });
          }
        }
        toast.success(t("form.saved"));
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("form.name")} required error={form.formState.errors.name?.message}>
          <Input {...form.register("name")} autoComplete="name" />
        </Field>
        <Field label={t("form.email")} optional description={t("form.emailDescription")} error={form.formState.errors.email?.message}>
          <Input {...form.register("email")} type="email" autoComplete="off" readOnly aria-readonly />
        </Field>
      </div>
      {recordedAge === null ? (
        <Controller control={form.control} name="ageGroup" render={({ field }) => (
          <Field label={t("form.ageGroup")} required description={t("form.ageGroupDescription")}>
            <SimpleSelect
              value={field.value}
              onValueChange={field.onChange}
              aria-label={t("form.ageGroup")}
              options={[
                { value: "under-13", label: t("age.under13") },
                { value: "13-17", label: t("age.age13to17") },
                { value: "18-plus", label: t("age.age18plus") },
              ]}
              className="sm:max-w-72"
            />
          </Field>
        )} />
      ) : (
        <Field label={t("form.ageGroup")} description={t("form.ageGroupRecordedDescription")}>
          <p className="text-body text-fg" data-testid="age-group-recorded">
            {t(`age.${recordedAge === "under-13" ? "under13" : recordedAge === "13-17" ? "age13to17" : "age18plus"}`)}
          </p>
        </Field>
      )}
      {minor ? (
        <Alert tone="info" icon={ShieldCheck} title={t("youth.title")}>
          {t("youth.body")}
        </Alert>
      ) : null}
      <Button type="submit" leadingIcon={Save} loading={saving}>{t("form.save")}</Button>
    </form>
  );
}

export function SettingsView() {
  const t = useTranslations("App.Account.settings");
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const user = useCurrentUser();
  const session = useSession();
  const projects = useProjects({ includeArchived: true });
  const prefs = usePreferences();
  const setPreference = useAppStore((s) => s.setPreference);
  const clearLocalData = useAppStore((s) => s.clearLocalData);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const tabParam = searchParams.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(tabParam && TABS.includes(tabParam) ? tabParam : "appearance");

  const setTabUrl = (t: string) => {
    setTab(t as Tab);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", t);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  const exportData = () => {
    // Only device-local preferences and the board layout are stored on this device.
    const state = useAppStore.getState();
    const snapshot = { exportedAt: new Date().toISOString(), app: "KARSAVENA", preferences: state.preferences, boardLayout: state.boardLayout };
    downloadTextFile(`karsavena-local-preferences-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot, null, 2), "application/json;charset=utf-8");
    toast.success(t("privacy.exportToast"), { description: t("privacy.exportToastDescription") });
  };

  const notifRows: { key: keyof Preferences["notifications"]; label: string; description: string }[] = [
    { key: "comments", label: t("notifications.rows.comments.label"), description: t("notifications.rows.comments.description") },
    { key: "decisions", label: t("notifications.rows.decisions.label"), description: t("notifications.rows.decisions.description") },
    { key: "invitations", label: t("notifications.rows.invitations.label"), description: t("notifications.rows.invitations.description") },
    { key: "community", label: t("notifications.rows.community.label"), description: t("notifications.rows.community.description") },
    { key: "productUpdates", label: t("notifications.rows.productUpdates.label"), description: t("notifications.rows.productUpdates.description") },
  ];

  return (
    <PageContainer width="narrow">
      <PageHeader title={t("title")} description={t("description")} />

      <Tabs value={tab} onValueChange={setTabUrl}>
        <TabsList>
          <TabsTrigger value="appearance">{t("tabs.appearance")}</TabsTrigger>
          <TabsTrigger value="account">{t("tabs.account")}</TabsTrigger>
          <TabsTrigger value="ai">{t("tabs.ai")}</TabsTrigger>
          <TabsTrigger value="notifications">{t("tabs.notifications")}</TabsTrigger>
          <TabsTrigger value="privacy">{t("tabs.privacy")}</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="pt-6 space-y-6">
          <Card padding="lg" className="space-y-4">
            <div>
              <h2 className="text-h4 text-fg">{t("appearance.languageTitle")}</h2>
              <p className="mt-1 text-small text-fg-secondary">{t("appearance.languageDescription")}</p>
            </div>
            <LocaleSelect />
          </Card>
          <Card padding="lg" className="space-y-5">
            <div>
              <h2 className="text-h4 text-fg">{t("appearance.themeTitle")}</h2>
              <p className="mt-1 text-small text-fg-secondary">{t("appearance.themeDescription")}</p>
            </div>
            <ThemeSelect showResolved />
            <div className="rounded-md border border-border bg-sunken p-4">
              <p className="text-small font-semibold text-fg">{t("appearance.colorNoteTitle")}</p>
              <p className="mt-1 text-small text-fg-secondary">{t("appearance.colorNoteBody")}</p>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="account" className="pt-6 space-y-6">
          <Card padding="lg" className="space-y-5">
            <div className="flex items-center gap-2">
              <UserRound className="size-4 text-brand" aria-hidden />
              <h2 className="text-h4 text-fg">{t("account.title")}</h2>
            </div>
            <Alert tone="info" title={t("account.alertTitle")}>
              {t("account.alertBody")}
            </Alert>
            <AccountForm />
          </Card>
          <Card padding="lg" className="space-y-3">
            <h2 className="text-h4 text-fg">{t("account.sessionTitle")}</h2>
            <p className="text-small text-fg-secondary">{t("account.signedInAs", { name: user?.name ?? "—" })}{session ? t("account.signedInSince", { date: formatDate(session.signedInAt, locale) }) : ""}.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setConfirmSignOut(true)}>{t("account.signOut")}</Button>
            </div>
          </Card>
          <Card padding="lg" className="space-y-3">
            <DeleteAccountCard />
          </Card>
        </TabsContent>

        <TabsContent value="ai" className="pt-6">
          <Card padding="lg" className="space-y-5">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-brand" aria-hidden />
              <h2 className="text-h4 text-fg">{t("ai.title")}</h2>
            </div>
            <SwitchField
              label={t("ai.assistantLabel")}
              description={t("ai.assistantDescription")}
              checked={prefs.aiAssistantEnabled}
              onCheckedChange={(v) => { setPreference("aiAssistantEnabled", v); toast.success(v ? t("ai.turnedOn") : t("ai.turnedOff")); }}
            />
            <div className="rounded-md border border-dashed border-border-ai bg-brand-subtle p-4 text-small text-fg">
              <p className="font-semibold">{t("ai.whichTitle")}</p>
              <p className="mt-1 text-fg-secondary">
                {t("ai.demoBefore")}<strong className="text-fg">{t("ai.demoStrong")}</strong>{t("ai.demoAfter")}
              </p>
              <p className="mt-2 text-caption text-fg-secondary">{t("ai.hostedNote")}</p>
            </div>
            <div className="rounded-md border border-border p-4">
              <p className="text-small font-semibold text-fg">{t("ai.canTitle")}</p>
              <ul className="mt-2 grid gap-1.5 text-small text-fg-secondary sm:grid-cols-2">
                <li>{t("ai.canDo.analyze")}</li>
                <li>{t("ai.canDo.directions")}</li>
                <li>{t("ai.canDo.propose")}</li>
                <li>{t("ai.canDo.draft")}</li>
                <li>{t("ai.cannotDo.browse")}</li>
                <li>{t("ai.cannotDo.decide")}</li>
                <li>{t("ai.cannotDo.scores")}</li>
                <li>{t("ai.cannotDo.change")}</li>
              </ul>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="pt-6">
          <Card padding="lg" className="divide-y divide-border">
            <div className="pb-4">
              <h2 className="text-h4 text-fg">{t("notifications.title")}</h2>
              <p className="mt-1 text-small text-fg-secondary">{t("notifications.description")}</p>
            </div>
            <div className="py-4">
              <Alert tone="info" title={t("notifications.unavailableTitle")}>
                {t("notifications.unavailableBody")}
              </Alert>
            </div>
            {notifRows.map((r) => (
              <div key={r.key} className="py-4">
                <SwitchField label={r.label} description={r.description} checked={prefs.notifications[r.key]} disabled onCheckedChange={() => undefined} />
              </div>
            ))}
          </Card>
        </TabsContent>

        <TabsContent value="privacy" className="pt-6 space-y-6">
          <Card padding="lg" className="space-y-4">
            <div className="flex items-center gap-2">
              <HardDrive className="size-4 text-brand" aria-hidden />
              <h2 className="text-h4 text-fg">{t("privacy.title")}</h2>
            </div>
            <p className="text-small text-fg-secondary">
              {t("privacy.dataBefore", { count: projects.length })}{projects.length === 1 ? t("privacy.projectOne") : t("privacy.projectMany")}{t("privacy.dataMid")}<code className="rounded-xs bg-sunken px-1 font-mono text-caption">localStorage</code> (<code className="rounded-xs bg-sunken px-1 font-mono text-caption">{PREFERENCES_STORAGE_KEY}</code>){t("privacy.dataAfter")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" leadingIcon={Download} onClick={exportData}>{t("privacy.exportButton")}</Button>
            </div>
          </Card>
          <Card padding="lg" className="space-y-4">
            <h2 className="text-h4 text-fg">{t("privacy.deleteTitle")}</h2>
            <p className="text-small text-fg-secondary">{t("privacy.deleteDescription")}</p>
            <div>
              <Button variant="destructive" leadingIcon={Trash2} onClick={() => setConfirmDelete(true)}>{t("privacy.deleteButton")}</Button>
            </div>
          </Card>
          <Card padding="lg" className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-brand" aria-hidden />
              <h2 className="text-h4 text-fg">{t("privacy.commitmentsTitle")}</h2>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-small text-fg-secondary">
              <li>{t("privacy.commitmentMin")}</li>
              <li>{t("privacy.commitmentAge")}</li>
              <li>{t("privacy.commitmentConsent")}</li>
              <li>{t("privacy.commitmentAi")}</li>
              <li>{t("privacy.seeBefore")}<a href="/privacy" className="font-medium text-brand underline underline-offset-4">{t("privacy.policyLink")}</a>{t("privacy.seeAnd")}<a href="/terms" className="font-medium text-brand underline underline-offset-4">{t("privacy.termsLink")}</a>{t("privacy.seeAfter")}</li>
            </ul>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={confirmSignOut}
        onOpenChange={setConfirmSignOut}
        title={t("confirmSignOut.title")}
        description={t("confirmSignOut.description")}
        confirmLabel={t("account.signOut")}
        onConfirm={() => { useAppStore.getState().signOut(); router.push("/sign-in"); }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        tone="destructive"
        title={t("confirmDelete.title")}
        description={t("confirmDelete.description")}
        confirmLabel={t("confirmDelete.confirm")}
        onConfirm={() => {
          // "Clear device data" signs out first (revokes the session and clears
          // the auth cookies), then removes every device-local key the app
          // writes (preferences, board layout, theme) and resets in-memory state.
          void useAppStore
            .getState()
            .signOut()
            .catch(() => undefined)
            .then(() => {
              clearLocalData();
              try {
                window.localStorage.removeItem(PREFERENCES_STORAGE_KEY);
                window.localStorage.removeItem("karsavena:board-layout");
                window.localStorage.removeItem("karsavena-theme");
              } catch {
                /* storage unavailable */
              }
              toast.success(t("confirmDelete.deletedToast"));
              router.push("/");
            });
        }}
      />
    </PageContainer>
  );
}
