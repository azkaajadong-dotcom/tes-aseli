"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Activity, Eye, Mail, ShieldCheck, UserPlus, UsersRound, X } from "lucide-react";
import { PageContainer, PageHeader, Section } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { ActivityTimeline } from "@/components/domain/activity-timeline";
import { ContributionMap } from "@/components/modules/lineage/lineage-views";
import { RelativeTime } from "@/components/domain/relative-time";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ASSIGNABLE_ROLES, CAPABILITY_LABELS, ROLE_CAPABILITIES, ROLE_INFO, assignableRolesFor, type Capability } from "@/lib/store/permissions";
import { useCan, useProjectRole, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { ID, Member, Project, Role, UserProfile } from "@/lib/store/types";
import { cn } from "@/lib/utils";

function makeInviteSchema(messages: { userId: string }) {
  return z.object({
    userId: z.string().trim().min(8, messages.userId).max(64),
    role: z.enum(["admin", "editor", "viewer"]),
  });
}
type InviteValues = z.infer<ReturnType<typeof makeInviteSchema>>;

/**
 * The backend adds an existing account (by user id) — there is no email
 * invitation flow. The role options are limited to roles below the caller's own.
 */
function InviteDialog({ project, open, onOpenChange }: { project: Project; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("App.Blueprint.team.invite");
  const tRole = useTranslations("MetaLabels.role");
  const tCommon = useTranslations("Common");
  const addMember = useAppStore((s) => s.addMember);
  const { role: myRole } = useProjectRole(project.id);
  const roles = assignableRolesFor(myRole);
  const schema = useMemo(() => makeInviteSchema({ userId: t("errors.emailInvalid") }), [t]);
  const form = useForm<InviteValues>({ resolver: zodResolver(schema), mode: "onTouched", defaultValues: { userId: "", role: roles[0] ?? "viewer" } });
  const role = form.watch("role");
  const [saving, setSaving] = useState(false);
  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    setSaving(true);
    void addMember(project.id, v.userId.trim(), v.role)
      .then(() => {
        toast.success(t("recordedToast", { email: v.userId.trim() }), { description: t("recordedToastDesc") });
        form.reset();
        onOpenChange(false);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        form.setError("userId", { message });
      })
      .finally(() => setSaving(false));
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>
              <strong className="text-fg">{t("localPreviewStrong")}</strong>{t("localPreviewRest")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Alert tone="info" icon={Mail} title={t("localPreviewStrong")}>
              {t("localPreviewRest")}
            </Alert>
            <Field label={t("emailLabel")} required error={form.formState.errors.userId?.message} description={t("emailPlaceholder")}>
              <Input {...form.register("userId")} autoComplete="off" placeholder="00000000-0000-0000-0000-000000000000" />
            </Field>
            <Controller control={form.control} name="role" render={({ field }) => (
              <Field label={t("roleLabel")} required description={tRole(`${role}.description`)}>
                <SimpleSelect value={field.value} onValueChange={field.onChange} aria-label={t("roleLabel")} options={roles.map((r) => ({ value: r, label: tRole(`${r}.label`), description: tRole(`${r}.description`) }))} />
              </Field>
            )} />
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{tCommon("cancel")}</Button>
            <Button type="submit" leadingIcon={UserPlus} loading={saving} disabled={roles.length === 0}>{t("submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PermissionsMatrix({ role }: { role: Role }) {
  const t = useTranslations("App.Blueprint.team.matrix");
  const tRole = useTranslations("MetaLabels.role");
  const tCap = useTranslations("MetaLabels.capability");
  const caps = Object.keys(CAPABILITY_LABELS) as Capability[];
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[640px] border-collapse text-small">
        <caption className="sr-only">{t("caption")}</caption>
        <thead>
          <tr className="bg-sunken">
            <th scope="col" className="px-4 py-2.5 text-left font-semibold text-fg-secondary">{t("capability")}</th>
            {(Object.keys(ROLE_INFO) as Role[]).map((r) => (
              <th key={r} scope="col" className={cn("px-3 py-2.5 text-center font-semibold", r === role ? "text-brand" : "text-fg-secondary")}>
                {tRole(`${r}.label`)}{r === role ? <span className="block text-caption font-normal">{t("you")}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {caps.map((c) => (
            <tr key={c} className="border-t border-border">
              <th scope="row" className="px-4 py-2 text-left font-medium text-fg">{tCap(c)}</th>
              {(Object.keys(ROLE_INFO) as Role[]).map((r) => {
                const allowed = ROLE_CAPABILITIES[r].includes(c);
                return (
                  <td key={r} className="px-3 py-2 text-center">
                    <span className={allowed ? "text-success" : "text-fg-secondary"}>
                      {allowed ? "✓" : "—"}
                      <span className="sr-only">{allowed ? t("allowed") : t("notAllowed")}</span>
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TeamView() {
  const project = useWorkspaceProject();
  const searchParams = useSearchParams();
  const users = useUsers();
  const session = useSession();
  const { role, previewing } = useProjectRole(project.id);
  const t = useTranslations("App.Blueprint.team");
  const tRole = useTranslations("MetaLabels.role");
  const canInvite = useCan(project.id, "invite");
  const canManageRoles = useCan(project.id, "manage-roles");
  const updateMemberRole = useAppStore((s) => s.updateMemberRole);
  const removeMember = useAppStore((s) => s.removeMember);
  const setViewAsRole = useAppStore((s) => s.setViewAsRole);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [previewRole, setPreviewRole] = useState<Role | "actual">(role ?? "actual");
  const tabParam = searchParams.get("tab");
  const [tab, setTab] = useState(tabParam === "activity" || tabParam === "permissions" || tabParam === "contributions" ? tabParam : "people");

  const me = session?.userId;
  const assignable = assignableRolesFor(role);
  const memberUser = (id: ID): UserProfile | undefined => users[id];

  const applyPreview = (value: string) => {
    const v = value as Role | "actual";
    setPreviewRole(v);
    if (v === "actual" || previewing) {
      setViewAsRole(null);
      toast.success(t("rolePreview.exited"));
    } else {
      setViewAsRole({ projectId: project.id, role: v });
      toast.info(t("rolePreview.previewingAs", { role: tRole(`${v}.label`) }), { description: t("rolePreview.previewingAsDesc") });
    }
  };

  const myRoleLabel = tRole(`${project.members.find((m) => m.userId === me)?.role ?? "viewer"}.label`);

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        as="h2"
        title={t("title")}
        description={t("description")}
        actions={canInvite ? <Button leadingIcon={UserPlus} size="sm" onClick={() => setInviteOpen(true)}>{t("inviteAction")}</Button> : undefined}
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="people" icon={UsersRound} count={project.members.length}>{t("tabs.people")}</TabsTrigger>
          <TabsTrigger value="permissions" icon={ShieldCheck}>{t("tabs.permissions")}</TabsTrigger>
          <TabsTrigger value="activity" icon={Activity}>{t("tabs.activity")}</TabsTrigger>
          <TabsTrigger value="contributions" icon={UsersRound}>{t("tabs.contributions")}</TabsTrigger>
        </TabsList>

        <TabsContent value="people" className="pt-5">
          <div className="space-y-6">
            <Section title={t("members.title")} description={t("members.description")}>
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
                {project.members.map((m) => {
                  const u = memberUser(m.userId);
                  const isMe = m.userId === me;
                  const memberName = u?.name ?? t("members.member");
                  return (
                    <li key={m.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <Avatar name={memberName} tint={u?.avatarTint} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-body font-semibold text-fg">
                          {memberName} {isMe ? <Badge tone="brand" size="sm">{t("members.you")}</Badge> : null}
                          {u?.isSample ? <Badge tone="outline" size="sm">{t("members.sample")}</Badge> : null}
                        </p>
                        <p className="text-caption text-fg-secondary">@{u?.handle ?? t("members.memberLower")}{t("members.joined")}<RelativeTime date={m.joinedAt} /></p>
                      </div>
                      {m.role === "owner" ? (
                        <Badge tone="neutral" icon={ShieldCheck}>{tRole("owner.label")}</Badge>
                      ) : (
                        <SimpleSelect
                          aria-label={t("members.roleFor", { name: u?.name ?? t("members.memberLower") })}
                          size="sm"
                          value={m.role}
                          disabled={!canManageRoles}
                          onValueChange={(v) => { void updateMemberRole(project.id, m.userId, v as Exclude<Role, "owner">).then(() => toast.success(t("members.roleChanged", { name: memberName, role: tRole(`${v as Role}.label`) }))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}
                          options={(assignable.length ? assignable : ASSIGNABLE_ROLES).map((r) => ({ value: r, label: tRole(`${r}.label`), description: tRole(`${r}.description`) }))}
                          className="w-40"
                        />
                      )}
                      {m.role !== "owner" && canManageRoles && !isMe ? (
                        <Button size="sm" variant="ghost" leadingIcon={X} onClick={() => setRemoving(m)} aria-label={t("members.removeAria", { name: u?.name ?? t("members.memberLower") })}>
                          {t("members.remove")}
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </Section>

          </div>
        </TabsContent>

        <TabsContent value="permissions" className="pt-5">
          <div className="space-y-6">
            <Section title={t("permissions.previewTitle")} description={t("permissions.previewDescription")}>
              <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4">
                <div className="min-w-56">
                  <label htmlFor="preview-role" className="mb-1.5 block text-small font-semibold text-fg">{t("permissions.viewAs")}</label>
                  <SimpleSelect
                    id="preview-role"
                    value={previewing ? (role ?? "actual") : "actual"}
                    onValueChange={applyPreview}
                    options={[{ value: "actual", label: t("permissions.actualRole", { role: myRoleLabel }) }, ...assignable.map((r) => ({ value: r, label: tRole(`${r}.label`), description: tRole(`${r}.description`) }))]}
                    className="w-72"
                  />
                </div>
                <p className="flex items-center gap-1.5 text-small text-fg-secondary">
                  <Eye className="size-4" aria-hidden />
                  {t("permissions.bannerNote")}
                </p>
              </div>
            </Section>
            <Section title={t("permissions.rolesTitle")} description={t("permissions.rolesDescription")}>
              <PermissionsMatrix role={role ?? "viewer"} />
              <p className="text-caption text-fg-secondary">{t("permissions.rolesFooter")}</p>
            </Section>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="pt-5">
          <Section title={t("activity.title")} description={t("activity.description", { count: project.activity.length })}>
            <div className="rounded-lg border border-border bg-surface p-4 sm:p-5">
              <ActivityTimeline events={project.activity} projectId={project.id} />
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="contributions" className="pt-5">
          <ContributionMap project={project} />
        </TabsContent>
      </Tabs>

      <InviteDialog project={project} open={inviteOpen} onOpenChange={setInviteOpen} />
      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(o) => !o && setRemoving(null)}
        tone="destructive"
        title={t("removeConfirm.title", { name: memberUser(removing?.userId ?? "")?.name ?? t("removeConfirm.thisMember") })}
        description={t("removeConfirm.description")}
        confirmLabel={t("removeConfirm.confirm")}
        onConfirm={() => { if (removing) { void removeMember(project.id, removing.userId).then(() => toast.success(t("removeConfirm.removedToast"))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); } setRemoving(null); }}
      />
    </PageContainer>
  );
}

