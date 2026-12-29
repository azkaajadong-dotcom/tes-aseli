"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useAppStore } from "@/lib/store/store";
import type { Concept, ID } from "@/lib/store/types";
import { ConceptFormFields, makeConceptFormSchema, type ConceptFormValues } from "./concept-form-fields";

export interface ConceptEditSheetProps {
  projectId: ID;
  /** Concept being edited. The form only mounts while the sheet is open. */
  concept: Concept | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Edit a concept in a side sheet: title, summary, attribute rows and a change note.
 * Saving bumps the version and keeps the previous one in history; saving an AI
 * suggestion also accepts it (handled by the store's updateConcept action).
 */
export function ConceptEditSheet({ projectId, concept, open, onOpenChange }: ConceptEditSheetProps) {
  return (
    <Sheet open={open && Boolean(concept)} onOpenChange={onOpenChange}>
      {concept ? (
        <SheetContent side="right" size="lg">
          <EditConceptForm
            key={concept.id}
            projectId={projectId}
            concept={concept}
            onDone={() => onOpenChange(false)}
          />
        </SheetContent>
      ) : null}
    </Sheet>
  );
}

function EditConceptForm({
  projectId,
  concept,
  onDone,
}: {
  projectId: ID;
  concept: Concept;
  onDone: () => void;
}) {
  const t = useTranslations("App.Studio.editSheet");
  const tForm = useTranslations("App.Studio.form");
  const tCommon = useTranslations("Common");
  const updateConcept = useAppStore((s) => s.updateConcept);
  const proposed = concept.origin === "ai" && concept.review.status === "proposed";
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
    defaultValues: {
      title: concept.title,
      summary: concept.summary,
      attributes: concept.attributes.map((a) => ({ label: a.label, value: a.value })),
      note: "",
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    const attrs = values.attributes
      .map((a) => ({ label: a.label.trim(), value: a.value.trim() }))
      .filter((a) => a.label && a.value);
    const byLabel = (label: string) => attrs.find((a) => a.label.toLowerCase() === label)?.value.trim() || null;
    // Backend concept columns: title, description, differences, benefits, limitations, nextSteps.
    // Known attribute labels map onto their columns; any other attribute rows are folded into differences.
    const extras = attrs.filter((a) => !["differences", "benefits", "limitations", "next steps"].includes(a.label.toLowerCase()));
    const differences = [byLabel("differences"), ...extras.map((a) => `${a.label}: ${a.value}`)].filter(Boolean).join("\n") || null;
    void updateConcept(projectId, concept.id, {
      title: values.title.trim(),
      summary: values.summary.trim(),
      differences,
      benefits: byLabel("benefits"),
      limitations: byLabel("limitations"),
      nextSteps: byLabel("next steps"),
    })
      .then(() => {
        toast.success(t("toastSaved", { traceId: concept.traceId, version: concept.version + 1 }), {
          description: proposed ? t("toastAcceptedDesc") : t("toastSavedDesc", { version: concept.version }),
        });
        onDone();
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>{t("title", { traceId: concept.traceId })}</SheetTitle>
        <SheetDescription>
          {proposed
            ? t("descProposed")
            : t("desc", { next: concept.version + 1, current: concept.version })}
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <ConceptFormFields form={form} showNote />
      </SheetBody>
      <SheetFooter className="justify-end">
        <Button variant="secondary" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          {t("save")}
        </Button>
      </SheetFooter>
    </form>
  );
}
