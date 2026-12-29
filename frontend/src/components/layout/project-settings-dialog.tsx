"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Fieldset } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useAppStore } from "@/lib/store/store";
import type { Project, TintName } from "@/lib/store/types";
import { cn } from "@/lib/utils";
import { ProjectMark } from "./project-mark";

export const TINT_OPTIONS: TintName[] = ["sky", "lavender", "mint", "peach", "pink"];

function makeSchema(messages: { nameMin: string; nameMax: string; summaryMax: string }) {
  return z.object({
    title: z.string().trim().min(2, messages.nameMin).max(80, messages.nameMax),
    summary: z.string().trim().max(240, messages.summaryMax),
    tint: z.enum(["sky", "lavender", "mint", "peach", "pink"]),
    visibility: z.enum(["private", "team", "community"]),
  });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

export function ProjectSettingsDialog({ project, open, onOpenChange }: { project: Project; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("App.Shell.projectSettings");
  const tCancel = useTranslations("Common");
  const updateProject = useAppStore((s) => s.updateProject);
  const schema = useMemo(
    () => makeSchema({ nameMin: t("errors.nameMin"), nameMax: t("errors.nameMax"), summaryMax: t("errors.summaryMax") }),
    [t],
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    values: { title: project.title, summary: project.summary, tint: project.tint, visibility: project.visibility === "community" ? "community" : project.visibility },
  });
  const title = form.watch("title");

  const onSubmit = form.handleSubmit((values) => {
    updateProject(project.id, values);
    toast.success(t("saved"));
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{t("editDetails")}</DialogTitle>
            <DialogDescription>{t("editDescription")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <Field label={t("nameLabel")} required error={form.formState.errors.title?.message}>
              <Input {...form.register("title")} autoComplete="off" />
            </Field>
            <Field label={t("summaryLabel")} optional error={form.formState.errors.summary?.message} counter={{ value: form.watch("summary").length, max: 240 }}>
              <Textarea {...form.register("summary")} autoResize minRows={2} />
            </Field>
            <Controller
              control={form.control}
              name="tint"
              render={({ field }) => (
                <Fieldset legend={t("colorLegend")} description={t("colorDescription")}>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("colorLegend")}>
                    {TINT_OPTIONS.map((tint) => (
                      <button
                        key={tint}
                        type="button"
                        role="radio"
                        aria-checked={field.value === tint}
                        aria-label={t(`tints.${tint}`)}
                        onClick={() => field.onChange(tint)}
                        className={cn(
                          "rounded-sm p-1 ring-offset-2 ring-offset-raised transition-shadow",
                          field.value === tint ? "ring-2 ring-brand" : "hover:ring-1 hover:ring-border-control",
                        )}
                      >
                        <ProjectMark title={title || project.title} tint={tint} />
                      </button>
                    ))}
                  </div>
                </Fieldset>
              )}
            />
            <Controller
              control={form.control}
              name="visibility"
              render={({ field }) => (
                <Fieldset legend={t("visibilityLegend")}>
                  <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-2">
                    <RadioCard value="private" title={t("visibilityPrivate")} description={t("visibilityPrivateDesc")} />
                    <RadioCard value="team" title={t("visibilityTeam")} description={t("visibilityTeamDesc")} />
                  </RadioCardGroup>
                  {project.visibility === "community" ? (
                    <p className="text-caption text-fg-secondary">{t("communityNote")}</p>
                  ) : null}
                </Fieldset>
              )}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {tCancel("cancel")}
            </Button>
            <Button type="submit">{t("saveChanges")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
