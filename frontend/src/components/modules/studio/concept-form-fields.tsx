"use client";

import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { useFieldArray, type UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Fieldset } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

/* ------------------------------------------------------------------ */
/* Schema                                                              */
/* ------------------------------------------------------------------ */

export const MAX_CONCEPT_ATTRIBUTES = 8;

export interface ConceptFormErrorMessages {
  labelShort: string;
  labelLong: string;
  valueShort: string;
  valueLong: string;
  titleShort: string;
  titleLong: string;
  summaryShort: string;
  summaryLong: string;
  attributesMax: string;
  noteLong: string;
}

export function makeConceptAttributeSchema(m: Pick<ConceptFormErrorMessages, "labelShort" | "labelLong" | "valueShort" | "valueLong">) {
  return z.object({
    label: z.string().trim().min(1, m.labelShort).max(40, m.labelLong),
    value: z.string().trim().min(1, m.valueShort).max(200, m.valueLong),
  });
}

/** Shared by the edit sheet, the first-concept dialog and the manual Combine form. */
export function makeConceptFormSchema(m: ConceptFormErrorMessages) {
  return z.object({
    title: z.string().trim().min(3, m.titleShort).max(120, m.titleLong),
    summary: z.string().trim().min(10, m.summaryShort).max(600, m.summaryLong),
    attributes: z.array(makeConceptAttributeSchema(m)).max(MAX_CONCEPT_ATTRIBUTES, m.attributesMax),
    note: z.string().trim().max(160, m.noteLong),
  });
}

export type ConceptFormValues = z.infer<ReturnType<typeof makeConceptFormSchema>>;

export function emptyConceptValues(): ConceptFormValues {
  return { title: "", summary: "", attributes: [], note: "" };
}

/** Reads the array-level error (e.g. too many attributes) from a React Hook Form error bag. */
export function attributeArrayError(attributesError: unknown): string | undefined {
  if (!attributesError || typeof attributesError !== "object") return undefined;
  const bag = attributesError as { message?: string; root?: { message?: string } };
  return bag.root?.message ?? bag.message;
}

/* ------------------------------------------------------------------ */
/* Fields                                                              */
/* ------------------------------------------------------------------ */

export interface ConceptFormFieldsProps {
  /** The React Hook Form instance that owns the concept form values. */
  form: UseFormReturn<ConceptFormValues>;
  /** Show the optional "Change note" field (edit mode). */
  showNote?: boolean;
  /** Helper copy under the note field. */
  noteDescription?: string;
  /** Placeholder for the title input. */
  titlePlaceholder?: string;
  /** Placeholder for the summary textarea. */
  summaryPlaceholder?: string;
  /** Autofocus the title when the form opens. */
  autoFocusTitle?: boolean;
}

/**
 * Title, summary, repeatable attribute rows and an optional change note —
 * the shared body of every concept form in the studio. Labels, counters and
 * inline errors come from Field; validation runs on touch and on submit.
 */
export function ConceptFormFields({
  form,
  showNote = false,
  noteDescription,
  titlePlaceholder,
  summaryPlaceholder,
  autoFocusTitle = false,
}: ConceptFormFieldsProps) {
  const t = useTranslations("App.Studio.form");
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "attributes" });

  const arrayError = attributeArrayError(errors.attributes);
  const resolvedNoteDescription = noteDescription ?? t("noteDescription");
  const resolvedTitlePlaceholder = titlePlaceholder ?? t("titlePlaceholder");
  const resolvedSummaryPlaceholder = summaryPlaceholder ?? t("summaryPlaceholder");

  return (
    <div className="space-y-5">
      <Field
        label={t("titleLabel")}
        required
        error={errors.title?.message}
        counter={{ value: watch("title")?.length ?? 0, max: 120 }}
      >
        <Input {...register("title")} autoComplete="off" placeholder={resolvedTitlePlaceholder} autoFocus={autoFocusTitle} />
      </Field>

      <Field
        label={t("summaryLabel")}
        required
        description={t("summaryDescription")}
        error={errors.summary?.message}
        counter={{ value: watch("summary")?.length ?? 0, max: 600 }}
      >
        <Textarea {...register("summary")} autoResize minRows={4} placeholder={resolvedSummaryPlaceholder} />
      </Field>

      <Fieldset
        legend={t("attributesLegend")}
        optional
        description={t("attributesDescription")}
        error={arrayError}
      >
        <div className="mt-1 space-y-3">
          {fields.length ? (
            fields.map((field, index) => (
              <div
                key={field.id}
                className="grid gap-2 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)_auto] sm:items-end sm:gap-2"
              >
                <Field
                  label={t("labelLabel")}
                  labelHidden={index > 0}
                  error={errors.attributes?.[index]?.label?.message}
                  className="min-w-0"
                >
                  <Input {...register(`attributes.${index}.label`)} autoComplete="off" placeholder={t("labelPlaceholder")} />
                </Field>
                <Field
                  label={t("valueLabel")}
                  labelHidden={index > 0}
                  error={errors.attributes?.[index]?.value?.message}
                  className="min-w-0"
                >
                  <Input {...register(`attributes.${index}.value`)} autoComplete="off" placeholder={t("valuePlaceholder")} />
                </Field>
                <IconButton
                  label={t("removeAttribute", { n: index + 1 })}
                  icon={X}
                  variant="ghost"
                  size="md"
                  tooltip={false}
                  onClick={() => remove(index)}
                  className="justify-self-end"
                />
              </div>
            ))
          ) : (
            <p className="text-small text-fg-secondary">{t("noAttributes", { max: MAX_CONCEPT_ATTRIBUTES })}</p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leadingIcon={Plus}
            onClick={() => append({ label: "", value: "" })}
            disabled={fields.length >= MAX_CONCEPT_ATTRIBUTES}
          >
            {t("addAttribute")}
          </Button>
          <span className="tabular text-caption text-fg-secondary">
            {fields.length} / {MAX_CONCEPT_ATTRIBUTES}
          </span>
        </div>
      </Fieldset>

      {showNote ? (
        <Field
          label={t("noteLabel")}
          optional
          description={resolvedNoteDescription}
          error={errors.note?.message}
          counter={{ value: watch("note")?.length ?? 0, max: 160 }}
        >
          <Input {...register("note")} autoComplete="off" placeholder={t("notePlaceholder")} />
        </Field>
      ) : null}
    </div>
  );
}
