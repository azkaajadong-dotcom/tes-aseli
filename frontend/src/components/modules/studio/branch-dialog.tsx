"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { GitBranch } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useAppStore } from "@/lib/store/store";
import type { Concept, ID } from "@/lib/store/types";

function makeBranchSchema(messages: { short: string; long: string; format: string }) {
  return z.object({
    branch: z
      .string()
      .trim()
      .min(2, messages.short)
      .max(32, messages.long)
      .regex(/^[A-Za-z0-9][A-Za-z0-9 -]*$/, messages.format),
  });
}

type BranchFormValues = z.infer<ReturnType<typeof makeBranchSchema>>;

export interface BranchDialogProps {
  projectId: ID;
  concept: Concept;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the id of the new branch copy so the caller can select it. */
  onCreated: (conceptId: ID) => void;
}

/**
 * Creates a branch copy of a concept via branchConcept. The original stays untouched;
 * the copy starts at v1 on the new branch and is selected after creation.
 */
export function BranchDialog({ projectId, concept, open, onOpenChange, onCreated }: BranchDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <BranchForm
          key={concept.id}
          projectId={projectId}
          concept={concept}
          onDone={() => onOpenChange(false)}
          onCreated={onCreated}
        />
      </DialogContent>
    </Dialog>
  );
}

function BranchForm({
  projectId,
  concept,
  onDone,
  onCreated,
}: {
  projectId: ID;
  concept: Concept;
  onDone: () => void;
  onCreated: (conceptId: ID) => void;
}) {
  const t = useTranslations("App.Studio.branch");
  const tCommon = useTranslations("Common");
  const branchConcept = useAppStore((s) => s.branchConcept);
  const schema = useMemo(
    () => makeBranchSchema({ short: t("errors.short"), long: t("errors.long"), format: t("errors.format") }),
    [t],
  );
  const form = useForm<BranchFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { branch: "" },
  });
  const { register } = form;
  const value = form.watch("branch") ?? "";
  const trimmed = value.trim();
  const previewTitle = t("titlePreview", { title: concept.title, name: trimmed || t("nameFallback") });

  const onSubmit = form.handleSubmit((values) => {
    const branch = values.branch.trim();
    void branchConcept(projectId, concept.id, branch)
      .then((id) => {
        const traceId = useAppStore
          .getState()
          .projects.find((p) => p.id === projectId)
          ?.concepts.find((c) => c.id === id)?.traceId;
        toast.success(t("toastBranched", { traceId: traceId ?? t("conceptFallback"), branch }), {
          description: t("toastDesc", { traceId: concept.traceId }),
        });
        onDone();
        onCreated(id);
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description", { traceId: concept.traceId })}</DialogDescription>
      </DialogHeader>
      <DialogBody className="space-y-4 py-4">
        <Field
          label={t("nameLabel")}
          required
          error={form.formState.errors.branch?.message}
          description={t("nameDescription")}
          counter={{ value: value.length, max: 32 }}
        >
          <Input {...register("branch")} autoComplete="off" placeholder={t("placeholder")} autoFocus />
        </Field>

        <div className="rounded-md border border-border bg-sunken p-3">
          <p className="text-caption font-semibold text-fg-secondary">{t("newConcept")}</p>
          <p className="mt-1 break-words text-small font-medium text-fg">{previewTitle}</p>
          <p className="mt-1 text-caption text-fg-secondary">
            {t("previewNote", { branch: trimmed || "…" })}
          </p>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" leadingIcon={GitBranch} loading={form.formState.isSubmitting}>
          {t("submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
