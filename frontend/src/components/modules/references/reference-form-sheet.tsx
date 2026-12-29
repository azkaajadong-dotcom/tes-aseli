"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Sparkles } from "lucide-react";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Field, Fieldset } from "@/components/ui/field";
import { FileUpload, type UploadedFile } from "@/components/ui/file-upload";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ai } from "@/lib/ai";
import { PERMISSION_STATUS, REFERENCE_CATEGORY } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { useAppStore } from "@/lib/store/store";
import type { ID, PermissionStatus, Reference, ReferenceCategory } from "@/lib/store/types";

const CATEGORY_KEYS = Object.keys(REFERENCE_CATEGORY) as ReferenceCategory[];
const PERMISSION_KEYS = Object.keys(PERMISSION_STATUS) as PermissionStatus[];

function makeSchema(messages: {
  url: string;
  titleMin: string;
  titleMax: string;
  descriptionMin: string;
  descriptionMax: string;
  domainMax: string;
  tagsMax: string;
}) {
  const urlSchema = z
    .string()
    .trim()
    .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), messages.url);

  return z.object({
    title: z.string().trim().min(3, messages.titleMin).max(120, messages.titleMax),
    description: z.string().trim().min(10, messages.descriptionMin).max(800, messages.descriptionMax),
    category: z.enum(["product", "research", "nature", "art-design", "process", "service", "technology", "culture", "other"]),
    domain: z.string().trim().max(60, messages.domainMax),
    tags: z.array(z.string()).max(8, messages.tagsMax),
    sourceName: z.string().trim().max(120),
    sourceUrl: urlSchema,
    sourceAuthor: z.string().trim().max(120),
    sourcePublished: z.string().trim().max(40),
    licenseLabel: z.string().trim().max(80),
    viewing: z.enum(["unknown", "allowed", "conditional", "not-allowed"]),
    reuse: z.enum(["unknown", "allowed", "conditional", "not-allowed"]),
    attribution: z.boolean(),
    licenseNotes: z.string().trim().max(400),
    notes: z.string().trim().max(600),
  });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

function defaultsFrom(reference: Reference | null, presetTitle: string, presetDescription: string): Values {
  return {
    title: reference?.title ?? presetTitle,
    description: reference?.description ?? presetDescription,
    category: reference?.category ?? "other",
    domain: reference?.domain ?? "",
    tags: reference?.tags ?? [],
    sourceName: reference?.source.name ?? "",
    sourceUrl: reference?.source.url ?? "",
    sourceAuthor: reference?.source.author ?? "",
    sourcePublished: reference?.source.publishedAt ?? "",
    licenseLabel: reference?.license.label ?? "",
    viewing: reference?.license.viewing ?? "unknown",
    reuse: reference?.license.reuse ?? "unknown",
    attribution: reference?.license.attributionRequired ?? false,
    licenseNotes: reference?.license.notes ?? "",
    notes: reference?.notes ?? "",
  };
}

export interface ReferenceFormSheetProps {
  projectId: ID;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit an existing reference; omit to add a new one. */
  reference?: Reference | null;
  /** Prefill when keeping an AI research lead (the lead id records its provenance). */
  preset?: { title: string; description: string; category?: ReferenceCategory; domain?: string; tags?: string[]; origin?: "human" | "ai"; sourceSuggestionId?: string };
  onSaved?: (id: ID) => void;
}

/**
 * Add or edit a reference. Source and license are recorded exactly as the person states them;
 * unknown permissions stay "Unknown" — nothing is guessed. The AI category suggestion must be applied.
 */
export function ReferenceFormSheet({ projectId, open, onOpenChange, reference = null, preset, onSaved }: ReferenceFormSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="lg" className="p-0">
        {open ? (
          <ReferenceForm
            key={reference?.id ?? preset?.title ?? "new"}
            projectId={projectId}
            reference={reference}
            preset={preset}
            onDone={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ReferenceForm({
  projectId,
  reference,
  preset,
  onDone,
  onSaved,
}: {
  projectId: ID;
  reference: Reference | null;
  preset?: ReferenceFormSheetProps["preset"];
  onDone: () => void;
  onSaved?: (id: ID) => void;
}) {
  const t = useTranslations("App.References.form");
  const tToasts = useTranslations("App.References.toasts");
  const tCommon = useTranslations("Common");
  const mt = useMetaText();
  const categoryOptions = CATEGORY_KEYS.map((c) => ({ value: c, label: mt.label("referenceCategory", c, REFERENCE_CATEGORY[c].label), icon: REFERENCE_CATEGORY[c].icon }));
  const permissionOptions = PERMISSION_KEYS.map((p) => ({
    value: p,
    label: mt.label("permissionStatus", p, PERMISSION_STATUS[p].label),
    description: mt.description("permissionStatus", p, PERMISSION_STATUS[p].description),
  }));
  const tagSuggestions = [t("tagSuggestions.lowTech"), t("tagSuggestions.biomimicry"), t("tagSuggestions.modular"), t("tagSuggestions.evaporativeCooling"), t("tagSuggestions.insulation")];
  const schema = useMemo(
    () =>
      makeSchema({
        url: t("errors.url"),
        titleMin: t("errors.titleMin"),
        titleMax: t("errors.titleMax"),
        descriptionMin: t("errors.descriptionMin"),
        descriptionMax: t("errors.descriptionMax"),
        domainMax: t("errors.domainMax"),
        tagsMax: t("errors.tagsMax"),
      }),
    [t],
  );
  const addReference = useAppStore((s) => s.addReference);
  const updateReference = useAppStore((s) => s.updateReference);
  const [saving, setSaving] = useState(false);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [suggestion, setSuggestion] = useState<{ category: ReferenceCategory; domain: string; tags: string[] } | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [classifyFailed, setClassifyFailed] = useState(false);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      ...defaultsFrom(reference, preset?.title ?? "", preset?.description ?? ""),
      ...(preset?.category ? { category: preset.category } : {}),
      ...(preset?.domain ? { domain: preset.domain } : {}),
      ...(preset?.tags ? { tags: preset.tags } : {}),
    },
  });

  // Clear the AI suggestion when the title/description changes meaningfully.
  const title = form.watch("title");
  const description = form.watch("description");
  useEffect(() => {
    setSuggestion(null);
  }, [title, description]);

  const suggestCategory = async () => {
    if (classifying) return;
    setClassifying(true);
    setClassifyFailed(false);
    try {
      const result = await ai.classifyReference({ title, description });
      setSuggestion(result);
    } catch {
      setClassifyFailed(true);
    } finally {
      setClassifying(false);
    }
  };

  const onSubmit = form.handleSubmit((v) => {
    if (saving) return;
    // A reference must carry at least one real source identifier (backend rule).
    if (!v.sourceName.trim() && !v.sourceUrl.trim() && !v.sourceAuthor.trim()) {
      form.setError("sourceName", { message: t("errors.sourceRequired") });
      return;
    }
    const payload = {
      title: v.title,
      description: v.description,
      category: v.category,
      domain: v.domain || t("domainUnspecified"),
      tags: v.tags,
      source: {
        name: v.sourceName || undefined,
        url: v.sourceUrl || undefined,
        author: v.sourceAuthor || undefined,
        publishedAt: v.sourcePublished || undefined,
      },
      license: {
        label: v.licenseLabel || undefined,
        viewing: v.viewing,
        reuse: v.reuse,
        attributionRequired: v.attribution || undefined,
        notes: v.licenseNotes || undefined,
      },
      notes: v.notes || undefined,
    };
    setSaving(true);
    const action = reference
      ? updateReference(projectId, reference.id, payload).then(() => {
          toast.success(tToasts("updated", { traceId: reference.traceId }));
          onSaved?.(reference.id);
        })
      : addReference(projectId, { ...payload, ...(preset?.sourceSuggestionId ? { sourceSuggestionId: preset.sourceSuggestionId } : {}) }).then((id) => {
          const trace = useAppStore.getState().projects.find((p) => p.id === projectId)?.references.find((r) => r.id === id)?.traceId;
          toast.success(t("addedToast", { traceId: trace ?? "" }), { description: t("addedDesc") });
          onSaved?.(id);
        });
    void action
      .then(() => onDone())
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setSaving(false));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
      <SheetHeader>
        <SheetTitle>{reference ? t("editTitle", { traceId: reference.traceId }) : preset?.origin === "ai" ? t("keepAiTitle") : t("addTitle")}</SheetTitle>
        <SheetDescription>
          {reference
            ? t("editDescription")
            : t("addDescription")}
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="space-y-6">
        {preset?.origin === "ai" ? (
          <Alert tone="info" icon={Sparkles} title={t("aiAlertTitle")}>
            {t("aiAlertBody")}
          </Alert>
        ) : null}

        <div className="space-y-4">
          <Field label={t("titleLabel")} required error={form.formState.errors.title?.message} counter={{ value: title.length, max: 120 }}>
            <Input {...form.register("title")} autoComplete="off" autoFocus={!reference} />
          </Field>
          <Field
            label={t("descriptionLabel")}
            required
            description={t("descriptionHelp")}
            error={form.formState.errors.description?.message}
            counter={{ value: description.length, max: 800 }}
          >
            <Textarea {...form.register("description")} autoResize minRows={3} maxRows={8} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="category"
              render={({ field }) => (
                <Field label={t("categoryLabel")} required>
                  <SimpleSelect value={field.value} onValueChange={field.onChange} options={categoryOptions} aria-label={t("categoryLabel")} />
                </Field>
              )}
            />
            <Field label={t("domainLabel")} optional description={t("domainHelp")} error={form.formState.errors.domain?.message}>
              <Input {...form.register("domain")} autoComplete="off" />
            </Field>
          </div>
          <div className="rounded-md border border-dashed border-border-ai bg-brand-subtle p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-small font-semibold text-fg">{t("suggestTitle")}</p>
              <Button size="sm" variant="soft" leadingIcon={Sparkles} loading={classifying} loadingLabel={t("classifying")} disabled={title.trim().length < 3 || description.trim().length < 10} onClick={suggestCategory}>
                {t("suggest")}
              </Button>
            </div>
            <DemoAINote className="mt-1" />
            {classifyFailed ? (
              <p className="mt-2 text-small text-danger" role="alert">
                {t("classifyFailed")}
              </p>
            ) : null}
            {suggestion ? (
              <AIProposal
                className="mt-3 bg-raised"
                basis={t("suggestionBasis")}
                onAccept={() => {
                  form.setValue("category", suggestion.category, { shouldDirty: true, shouldValidate: true });
                  if (!form.getValues("domain") && suggestion.domain) form.setValue("domain", suggestion.domain, { shouldDirty: true });
                  form.setValue("tags", [...new Set([...form.getValues("tags"), ...suggestion.tags])].slice(0, 8), { shouldDirty: true });
                  setSuggestion(null);
                  toast.success(t("suggestionApplied"));
                }}
                onDismiss={() => setSuggestion(null)}
                acceptLabel={t("apply")}
              >
                <p className="text-small text-fg">
                  <span className="font-semibold">{mt.label("referenceCategory", suggestion.category, REFERENCE_CATEGORY[suggestion.category].label)}</span>
                  {suggestion.domain ? ` · ${suggestion.domain}` : ""}
                  {suggestion.tags.length ? ` · #${suggestion.tags.join(" #")}` : ""}
                </p>
              </AIProposal>
            ) : null}
          </div>
          <Controller
            control={form.control}
            name="tags"
            render={({ field, fieldState }) => (
              <Field label={t("tagsLabel")} optional error={fieldState.error?.message} description={t("tagsHelp")}>
                <TagInput value={field.value} onValueChange={field.onChange} maxTags={8} suggestions={tagSuggestions} placeholder={t("tagPlaceholder")} aria-label={t("tagsLabel")} />
              </Field>
            )}
          />
        </div>

        <Fieldset legend={t("sourceLegend")} description={t("sourceDesc")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("sourceNameLabel")} optional error={form.formState.errors.sourceName?.message}>
              <Input {...form.register("sourceName")} autoComplete="off" placeholder={t("sourceNamePlaceholder")} />
            </Field>
            <Field label={t("sourceAuthorLabel")} optional error={form.formState.errors.sourceAuthor?.message}>
              <Input {...form.register("sourceAuthor")} autoComplete="off" />
            </Field>
          </div>
          <Field label={t("urlLabel")} optional error={form.formState.errors.sourceUrl?.message} description={t("urlHelp")}>
            <Input {...form.register("sourceUrl")} type="url" inputMode="url" autoComplete="off" placeholder="https://…" />
          </Field>
          <Field label={t("publishedLabel")} optional error={form.formState.errors.sourcePublished?.message} description={t("publishedHelp")}>
            <Input {...form.register("sourcePublished")} autoComplete="off" placeholder={t("publishedPlaceholder")} className="sm:max-w-48" />
          </Field>
        </Fieldset>

        <Fieldset
          legend={t("licenseLegend")}
          description={t("licenseDesc")}
        >
          <Field label={t("licenseLabel")} optional error={form.formState.errors.licenseLabel?.message} description={t("licenseHelp")}>
            <Input {...form.register("licenseLabel")} autoComplete="off" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="viewing"
              render={({ field }) => (
                <Field label={t("viewingLabel")} description={t("viewingHelp")}>
                  <SimpleSelect value={field.value} onValueChange={field.onChange} options={permissionOptions} aria-label={t("viewingLabel")} />
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="reuse"
              render={({ field }) => (
                <Field label={t("reuseLabel")} description={t("reuseHelp")}>
                  <SimpleSelect value={field.value} onValueChange={field.onChange} options={permissionOptions} aria-label={t("reuseLabel")} />
                </Field>
              )}
            />
          </div>
          <Controller
            control={form.control}
            name="attribution"
            render={({ field }) => (
              <CheckboxField
                checked={field.value}
                onCheckedChange={(c) => field.onChange(c === true)}
                label={t("attributionLabel")}
                description={t("attributionHelp")}
              />
            )}
          />
          <Field label={t("licenseNotesLabel")} optional error={form.formState.errors.licenseNotes?.message}>
            <Textarea {...form.register("licenseNotes")} autoResize minRows={2} maxRows={4} placeholder={t("licenseNotesPlaceholder")} />
          </Field>
        </Fieldset>

        <Field label={t("notesLabel")} optional error={form.formState.errors.notes?.message} counter={{ value: (form.watch("notes") ?? "").length, max: 600 }}>
          <Textarea {...form.register("notes")} autoResize minRows={2} maxRows={5} placeholder={t("notesPlaceholder")} />
        </Field>

        <Fieldset legend={t("attachmentsLegend")} optional description={t("attachmentsDesc")}>
          <FileUpload
            files={files}
            onFilesChange={setFiles}
            accept={[".png", ".jpg", ".jpeg", ".webp", ".pdf"]}
            maxSizeMB={10}
            maxFiles={5}
            label={t("attachLabel")}
            description={t("attachDesc")}
          />
        </Fieldset>
      </SheetBody>
      <SheetFooter>
        <Button variant="secondary" onClick={onDone}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" loading={form.formState.isSubmitting}>
          {reference ? t("saveChanges") : t("addReference")}
        </Button>
      </SheetFooter>
    </form>
  );
}
