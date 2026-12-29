"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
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
import { Field, Fieldset } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useMetaText } from "@/i18n/meta";
import { DECISION_OUTCOME } from "@/lib/meta";
import { useProject } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { DecisionOutcome, EntityRef, ID } from "@/lib/store/types";
import { TraceId } from "./trace-id";

const OUTCOMES: DecisionOutcome[] = ["selected", "approved", "parked", "rejected", "changed-direction"];

function makeSchema(messages: { titleShort: string; titleLong: string; rationaleShort: string; rationaleLong: string }) {
  return z.object({
    title: z.string().trim().min(3, messages.titleShort).max(140, messages.titleLong),
    outcome: z.enum(["selected", "approved", "parked", "rejected", "changed-direction"]),
    rationale: z.string().trim().min(12, messages.rationaleShort).max(1200, messages.rationaleLong),
  });
}

type FormValues = z.infer<ReturnType<typeof makeSchema>>;

export interface RecordDecisionDialogProps {
  projectId: ID;
  subject: EntityRef & { label: string; traceId?: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultOutcome?: DecisionOutcome;
  /** Pre-checked alternatives (e.g. the other concepts in a comparison). */
  onRecorded?: (decision: { id: ID; traceId: string }) => void;
}

/** Records a human decision with a rationale. Decisions are never made by the AI. */
export function RecordDecisionDialog({
  projectId,
  subject,
  open,
  onOpenChange,
  defaultOutcome = "selected",
  onRecorded,
}: RecordDecisionDialogProps) {
  const router = useRouter();
  const t = useTranslations("App.Domain.decision");
  const tCommon = useTranslations("Common");
  const mt = useMetaText();
  const project = useProject(projectId);
  const recordDecision = useAppStore((s) => s.recordDecision);
  const schema = useMemo(
    () =>
      makeSchema({
        titleShort: t("errors.titleShort"),
        titleLong: t("errors.titleLong"),
        rationaleShort: t("errors.rationaleShort"),
        rationaleLong: t("errors.rationaleLong"),
      }),
    [t],
  );
  const outcomeLabel = (o: DecisionOutcome) => mt.label("decisionOutcome", o, DECISION_OUTCOME[o].label);

  const subjectName = subject.traceId ? `${subject.traceId} ${subject.label}` : subject.label;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    values: {
      title: `${outcomeLabel(defaultOutcome)}: ${subject.label}`,
      outcome: defaultOutcome,
      rationale: "",
    },
  });
  const [saving, setSaving] = useState(false);

  if (!project) return null;

  const onSubmit = form.handleSubmit((values) => {
    if (saving) return;
    setSaving(true);
    void recordDecision(projectId, {
      title: values.title,
      rationale: values.rationale,
      outcome: values.outcome,
      subject: { type: subject.type, id: subject.id },
    })
      .then(({ id }) => {
        const traceId = useAppStore.getState().projects.find((p) => p.id === projectId)?.decisions.find((d) => d.id === id)?.traceId ?? t("fallbackTraceId");
        toast.success(t("toastRecorded", { traceId }), {
          description: values.title,
          action: { label: t("viewInLineage"), onClick: () => router.push(`/projects/${projectId}/lineage?node=${traceId}`) },
        });
        onRecorded?.({ id, traceId });
        onOpenChange(false);
        form.reset();
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>
              {t("descBefore")}
              <span className="font-semibold text-fg">{subjectName}</span>
              {t("descAfter")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <Controller
              control={form.control}
              name="outcome"
              render={({ field }) => (
                <Fieldset legend={t("outcomeLegend")} required>
                  <RadioCardGroup
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      const label = outcomeLabel(v as DecisionOutcome);
                      if (!form.formState.dirtyFields.title) form.setValue("title", `${label}: ${subject.label}`);
                    }}
                    className="grid gap-2 sm:grid-cols-2"
                  >
                    {OUTCOMES.map((o) => (
                      <RadioCard key={o} value={o} title={outcomeLabel(o)} icon={DECISION_OUTCOME[o].icon} />
                    ))}
                  </RadioCardGroup>
                </Fieldset>
              )}
            />
            <Field label={t("titleLabel")} required error={form.formState.errors.title?.message}>
              <Input {...form.register("title")} autoComplete="off" />
            </Field>
            <Field
              label={t("whyLabel")}
              required
              description={t("whyDescription")}
              error={form.formState.errors.rationale?.message}
              counter={{ value: form.watch("rationale")?.length ?? 0, max: 1200 }}
            >
              <Textarea {...form.register("rationale")} autoResize minRows={4} />
            </Field>

          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" loading={saving}>
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
