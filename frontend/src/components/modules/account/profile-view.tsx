"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Pencil, Save, ShieldCheck, UserRound } from "lucide-react";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { ProjectCard } from "@/components/modules/dashboard/project-card";
import { CommunityEntryCard } from "@/components/modules/community/community-view";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SwitchField } from "@/components/ui/switch";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useCurrentUser, useProjects } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { AgeGroup } from "@/lib/store/types";

const AGE_KEYS: Record<AgeGroup, "under13" | "age13to17" | "age18plus"> = { "under-13": "under13", "13-17": "age13to17", "18-plus": "age18plus" };

const SKILL_SUGGESTION_KEYS = ["prototyping", "userResearch", "electronics", "facilitation", "illustration", "writing", "dataLogging"] as const;
const INTEREST_SUGGESTION_KEYS = ["lowTechDesign", "education", "sustainability", "accessibility", "community", "health"] as const;

function makeSchema(messages: { nameMin: string; bioMax: string; skillsMax: string; interestsMax: string }) {
  return z.object({
    name: z.string().trim().min(2, messages.nameMin).max(60),
    bio: z.string().trim().max(240, messages.bioMax),
    location: z.string().trim().max(60),
    skills: z.array(z.string()).max(10, messages.skillsMax),
    interests: z.array(z.string()).max(10, messages.interestsMax),
  });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

export function ProfileView() {
  const t = useTranslations("App.Account.profile");
  const tCommon = useTranslations("Common");
  const user = useCurrentUser();
  const updateDisplayName = useAppStore((s) => s.updateDisplayName);
  const updateLocalProfile = useAppStore((s) => s.updateLocalProfile);
  const [saving, setSaving] = useState(false);
  const projects = useProjects();
  const community = useAppStore((s) => s.community);
  const [editing, setEditing] = useState(false);
  const schema = useMemo(
    () => makeSchema({ nameMin: t("errors.nameMin"), bioMax: t("errors.bioMax"), skillsMax: t("errors.skillsMax"), interestsMax: t("errors.interestsMax") }),
    [t],
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    values: { name: user?.name ?? "", bio: user?.bio ?? "", location: user?.location ?? "", skills: user?.skills ?? [], interests: user?.interests ?? [] },
  });
  if (!user) return null;
  const minor = user.ageGroup !== undefined && user.ageGroup !== "18-plus";
  const myProjects = projects.filter((p) => p.members.some((m) => m.userId === user.id));
  const myPosts = community.filter((c) => c.authorId === user.id && c.status === "published");
  const saved = community.filter((c) => c.status === "published" && c.saves.includes(user.id));

  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    setSaving(true);
    // Display name is stored on the server; bio, location, skills and interests stay on this device only.
    void updateDisplayName(v.name)
      .then(() => {
        updateLocalProfile({ bio: v.bio || undefined, location: v.location || undefined, skills: v.skills, interests: v.interests });
        toast.success(t("form.saved"));
        setEditing(false);
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });

  return (
    <PageContainer className="space-y-8">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<Button variant="secondary" leadingIcon={Pencil} onClick={() => setEditing((v) => !v)} aria-expanded={editing}>{editing ? t("closeEditor") : t("editProfile")}</Button>}
      />

      <Card padding="lg" className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <Avatar name={user.name} tint={user.avatarTint} size="xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-h2 text-fg">{user.name}</h2>
            <Badge tone="brand">{t("localAccount")}</Badge>
            {minor ? <Badge tone="warning" icon={ShieldCheck}>{t("youthAccount")}</Badge> : null}
          </div>
          <p className="text-small text-fg-secondary">@{user.handle}{user.location ? ` · ${user.location}` : ""}</p>
          <p className="max-w-[68ch] text-body text-fg">{user.bio || <span className="text-fg-secondary">{t("noBio")}</span>}</p>
          {user.skills.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-caption font-semibold text-fg-secondary">{t("skillsLabel")}</span>
              {user.skills.map((s) => <Badge key={s} tone="neutral" size="sm">{s}</Badge>)}
            </div>
          ) : null}
          {user.interests.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-caption font-semibold text-fg-secondary">{t("interestsLabel")}</span>
              {user.interests.map((s) => <Badge key={s} tone="outline" size="sm">{s}</Badge>)}
            </div>
          ) : null}
        </div>
      </Card>

      {editing ? (
        <Card padding="lg">
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <h3 className="text-h4 text-fg">{t("editProfile")}</h3>
            <Field label={t("form.name")} required error={form.formState.errors.name?.message}>
              <Input {...form.register("name")} autoComplete="name" />
            </Field>
            <Field label={t("form.bio")} optional error={form.formState.errors.bio?.message} counter={{ value: form.watch("bio")?.length ?? 0, max: 240 }}>
              <Textarea {...form.register("bio")} autoResize minRows={2} maxRows={5} />
            </Field>
            <Field label={t("form.location")} optional error={form.formState.errors.location?.message} description={t("form.locationDescription")}>
              <Input {...form.register("location")} autoComplete="off" className="sm:max-w-72" />
            </Field>
            <Controller control={form.control} name="skills" render={({ field, fieldState }) => (
              <Field label={t("form.skills")} optional error={fieldState.error?.message} description={t("form.skillsDescription")}>
                <TagInput value={field.value} onValueChange={field.onChange} maxTags={10} suggestions={SKILL_SUGGESTION_KEYS.map((k) => t(`form.skillSuggestions.${k}`))} placeholder={t("form.skillsPlaceholder")} aria-label={t("form.skills")} />
              </Field>
            )} />
            <Controller control={form.control} name="interests" render={({ field, fieldState }) => (
              <Field label={t("form.interests")} optional error={fieldState.error?.message}>
                <TagInput value={field.value} onValueChange={field.onChange} maxTags={10} suggestions={INTEREST_SUGGESTION_KEYS.map((k) => t(`form.interestSuggestions.${k}`))} placeholder={t("form.interestsPlaceholder")} aria-label={t("form.interests")} />
              </Field>
            )} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" leadingIcon={Save} loading={saving}>{t("form.save")}</Button>
              <Button variant="ghost" onClick={() => { form.reset(); setEditing(false); }}>{tCommon("cancel")}</Button>
            </div>
          </form>
        </Card>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title={t("privacy.title")} description={t("privacy.description")}>
          <Card padding="md" className="space-y-4">
            {minor ? (
              <Alert tone="info" icon={ShieldCheck} title={t("privacy.youthTitle")}>
                {t("privacy.youthBody")}
              </Alert>
            ) : null}
            <SwitchField
              label={t("privacy.discoverable")}
              description={t("privacy.discoverableDescription")}
              checked={minor ? false : user.discoverable}
              disabled={minor}
              onCheckedChange={(v) => { updateLocalProfile({ discoverable: v }); toast.success(v ? t("privacy.discoverableOn") : t("privacy.discoverableOff")); }}
            />
            <p className="text-caption text-fg-secondary">{t("privacy.ageGroup", { age: user.ageGroup ? t(`age.${AGE_KEYS[user.ageGroup]}`) : t("privacy.ageNotSet") })} {minor ? t("privacy.guardianLabel") : ""}{user.guardianConsent ? t("privacy.guardianRecorded", { name: user.guardianConsent.guardianName }) : minor ? t("privacy.guardianNotRecorded") : ""}</p>
            <Button asChild variant="ghost" size="sm">
              <Link href="/settings?tab=privacy">{t("privacy.settingsLink")} <ArrowRight aria-hidden /></Link>
            </Button>
          </Card>
        </Section>

        <Section title={t("activity.title")} description={t("activity.description")}>
          <Card padding="md" className="grid grid-cols-3 gap-3 text-center">
            <div><p className="text-h2 text-fg tabular">{myProjects.length}</p><p className="text-small text-fg-secondary">{t("activity.projects")}</p></div>
            <div><p className="text-h2 text-fg tabular">{myPosts.length}</p><p className="text-small text-fg-secondary">{t("activity.sharedPosts")}</p></div>
            <div><p className="text-h2 text-fg tabular">{saved.length}</p><p className="text-small text-fg-secondary">{t("activity.saved")}</p></div>
          </Card>
        </Section>
      </div>

      {myProjects.length ? (
        <Section title={t("projects.title")} actions={<Button asChild variant="ghost" size="sm"><Link href="/projects">{t("projects.all")} <ArrowRight aria-hidden /></Link></Button>}>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {myProjects.slice(0, 3).map((p) => <li key={p.id}><ProjectCard project={p} /></li>)}
          </ul>
        </Section>
      ) : null}

      {myPosts.length ? (
        <Section title={t("posts.title")}>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {myPosts.map((e) => <li key={e.id}><CommunityEntryCard entry={e} /></li>)}
          </ul>
        </Section>
      ) : null}

      {!myProjects.length && !myPosts.length ? (
        <Card padding="lg" className="flex items-center gap-3">
          <UserRound className="size-5 text-fg-secondary" aria-hidden />
          <p className="text-small text-fg-secondary">{t("empty")}</p>
        </Card>
      ) : null}
    </PageContainer>
  );
}
