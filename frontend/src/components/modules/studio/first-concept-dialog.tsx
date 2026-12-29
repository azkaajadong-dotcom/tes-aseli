"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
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
import { toast } from "@/components/ui/toast";
import { useAppStore } from "@/lib/store/store";
import type { ID } from "@/lib/store/types";
import {
  ConceptFormFields,
  emptyConceptValues,
  makeConceptFormSchema,
  type ConceptFormValues,
} from "./concept-form-fields";

export interface FirstConceptDialogProps {
  projectId: ID;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new concept id so the caller can open it. */
  onCreated: (conceptId: ID) => void;
}

/**
 * Manual form for the very first concept in a project (no base concept exists yet,
 * so it calls addConcept directly). Later concepts are created by transforming one.
 */
export function FirstConceptDialog({ projectId, open, onOpenChange, onCreated }: FirstConceptDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <CreateFirstForm projectId={projectId} onDone={() => onOpenChange(false)} onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}

function CreateFirstForm({
  projectId,
  onDone,
  onCreated,
}: {
  projectId: ID;
  onDone: () => void;
  onCreated: (conceptId: ID) => void;
}) {
  const t = useTranslations("App.Studio.firstConcept");
  const tForm = useTranslations("App.Studio.form");
  const tCommon = useTranslations("Common");
  const addConcept = useAppStore((s) => s.addConcept);
  const schema = useMemo(
    () =>
      makeConceptFormSchema({
        labelShort: tForm("errors.labelShort"),
        labelLong: tForm("errors.labelLong"),
        valueShort: tForm("errors.valueShort"),
        valueLong: tForm("errors.valueLong"),
        titleShort: tForm("errors.titleShort"),
        titleLong: tForm("errors.titleLong"),
        summaryShort: tForm("errors.summaryShort"),
        summaryLong: tForm("errors.summaryLong"),
        attributesMax: tForm("errors.attributesMax"),
        noteLong: tForm("errors.noteLong"),
      }),
    [tForm],
  );
  const form = useForm<ConceptFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: emptyConceptValues(),
  });

  const onSubmit = form.handleSubmit((values) => {
    const attributes = values.attributes
      .map((a) => ({ label: a.label.trim(), value: a.value.trim() }))
      .filter((a) => a.label && a.value);
    const lines = attributes.map((a) => `${a.label}: ${a.value}`);
    void addConcept(projectId, {
      title: values.title.trim(),
      summary: values.summary.trim(),
      ...(lines.length ? { differences: lines.join("\n") } : {}),
    })
      .then((id) => {
        const traceId = useAppStore
          .getState()
          .projects.find((p) => p.id === projectId)
          ?.concepts.find((c) => c.id === id)?.traceId;
        toast.success(t("toastCreated", { traceId: traceId ?? t("conceptFallback") }), {
          description: t("toastDesc"),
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
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <DialogBody className="py-4">
        <ConceptFormFields form={form} autoFocusTitle />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          {t("submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
