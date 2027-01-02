"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  Check,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { CategoryBadge, hasSource } from "@/components/domain/reference-card";
import { ProvenanceBadge, provenanceOf } from "@/components/domain/provenance-badge";
import { TraceId } from "@/components/domain/trace-id";
import { UserChip } from "@/components/domain/user-chip";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ELEMENT_KIND, PERMISSION_STATUS } from "@/lib/meta";
import { useMetaText } from "@/i18n/meta";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { ElementKind, ExtractedElement, ID, Reference } from "@/lib/store/types";
import { cn, formatDate } from "@/lib/utils";
import { safeHttpUrl } from "@/lib/url";

const KIND_OPTIONS = (Object.keys(ELEMENT_KIND) as ElementKind[]).map((k) => ({
  value: k,
  label: "",
  icon: ELEMENT_KIND[k].icon,
}));

function hostOf(url: string | undefined) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function SourceBlock({ reference }: { reference: Reference }) {
  const t = useTranslations("App.References.preview.source");
  const tRoot = useTranslations("App.References.preview");
  const locale = useLocale();
  const s = reference.source;
  const rows: [string, string | undefined][] = [
    [t("publication"), s.name],
    [t("author"), s.author],
    [t("published"), s.publishedAt],
    [t("accessed"), s.accessedAt ? formatDate(s.accessedAt, locale) : undefined],
  ];
  const host = hostOf(s.url);
  return (
    <section aria-labelledby="source-title" className="space-y-2">
      <h4 id="source-title" className="text-h4 text-fg">{t("title")}</h4>
      {!hasSource(s) ? (
        <Alert tone="warning" icon={FileText} title={t("notProvidedTitle")}>
          {t("notProvidedBody")}
        </Alert>
      ) : (
        <dl className="rounded-md border border-border bg-surface p-3 text-small">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-1">
              <dt className="text-fg-secondary">{label}</dt>
              <dd className={cn("min-w-0 truncate text-right", value ? "text-fg" : "text-fg-secondary")}>{value || tRoot("notProvided")}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 border-t border-border pt-2 pb-1">
            <dt className="text-fg-secondary">{t("url")}</dt>
            <dd className="min-w-0 text-right">
              {safeHttpUrl(s.url) ? (
                <a href={safeHttpUrl(s.url)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-medium text-brand underline-offset-4 hover:underline">
                  {host}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                  <span className="sr-only">{t("opensNewTab")}</span>
                </a>
              ) : (
                <span className="text-fg-secondary">{tRoot("notProvided")}</span>
              )}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}

function LicenseBlock({ projectId, reference }: { projectId: ID; reference: Reference }) {
  const t = useTranslations("App.References.preview.license");
  const tRoot = useTranslations("App.References.preview");
  const mt = useMetaText();
  const l = reference.license;
  const view = PERMISSION_STATUS[l.viewing];
  const reuse = PERMISSION_STATUS[l.reuse];
  return (
    <section aria-labelledby="license-title" className="space-y-2">
      <h4 id="license-title" className="text-h4 text-fg">{t("title")}</h4>
      <p className="text-small text-fg-secondary">
        {t("intro")}
      </p>
      <Alert tone="info" icon={FileText} title={t("notStoredTitle")}>
        {t("notStoredBody")}
      </Alert>
      <div className="space-y-2 rounded-md border border-border bg-surface p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-small text-fg-secondary">{t("asStated")}</span>
          <span className="text-small font-medium text-fg">{l.label || tRoot("notProvided")}</span>
        </div>
        <div className="grid gap-2 border-t border-border pt-2 sm:grid-cols-2">
          <div>
            <p className="text-caption font-semibold text-fg-secondary">{t("viewing")}</p>
            <Badge tone={view.tone} icon={view.icon} className="mt-1">{mt.label("permissionStatus", l.viewing, view.label)}</Badge>
            <p className="mt-1 text-caption text-fg-secondary">{mt.description("permissionStatus", l.viewing, view.description)}</p>
          </div>
          <div>
            <p className="text-caption font-semibold text-fg-secondary">{t("reuse")}</p>
            <Badge tone={reuse.tone} icon={reuse.icon} className="mt-1">{mt.label("permissionStatus", l.reuse, reuse.label)}</Badge>
            <p className="mt-1 text-caption text-fg-secondary">{mt.description("permissionStatus", l.reuse, reuse.description)}</p>
          </div>
        </div>
        {l.attributionRequired ? (
          <p className="border-t border-border pt-2 text-small text-fg">{t("attributionNote")}</p>
        ) : null}
        {l.notes ? (
          <p className="border-t border-border pt-2 text-small text-fg">
            <span className="text-fg-secondary">{t("notesPrefix")}</span>
            {l.notes}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function ElementRow({ projectId, element, canEdit }: { projectId: ID; element: ExtractedElement; canEdit: boolean }) {
  const t = useTranslations("App.References.preview.element");
  const tToasts = useTranslations("App.References.toasts");
  const tPeople = useTranslations("App.Domain.people");
  const mt = useMetaText();
  const users = useUsers();
  const me = useSession();
  const reviewElement = useAppStore((s) => s.reviewElement);
  const updateElement = useAppStore((s) => s.updateElement);
  const removeElement = useAppStore((s) => s.removeElement);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(element.name);
  const [kind, setKind] = useState<ElementKind>(element.kind);
  const [description, setDescription] = useState(element.description);
  const [removing, setRemoving] = useState(false);
  const [approving, setApproving] = useState<"approved" | "rejected" | null>(null);
  const [approvalRationale, setApprovalRationale] = useState("");
  const submitReview = (decision: "approved" | "rejected") => {
    if (approvalRationale.trim().length < 3) {
      toast.error(t("rationaleRequired"));
      return;
    }
    if (approving) return;
    setApproving(decision);
    void reviewElement(projectId, element.id, decision, approvalRationale.trim())
      .then(() => {
        toast.success(decision === "approved" ? tToasts("accepted", { traceId: element.traceId }) : tToasts("dismissed", { traceId: element.traceId }));
        setApprovalRationale("");
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)))
      .finally(() => setApproving(null));
    setApprovalRationale("");
  };
  const meta = ELEMENT_KIND[element.kind];
  const reviewer = element.review.reviewedBy ? users[element.review.reviewedBy] : undefined;

  if (element.review.status === "proposed") {
    return (
      <li>
        <AIProposal
          basis={t("basis")}
          readOnly={!canEdit}
          headerExtra={<TraceId id={element.traceId} projectId={projectId} />}
          onAccept={() => submitReview("approved")}
          onDismiss={() => submitReview("rejected")}
          onEdit={() => setEditing(true)}
        >
          <p className="flex flex-wrap items-center gap-2 text-small">
            <Badge tone={meta.tone} size="sm" icon={meta.icon}>{mt.label("elementKind", element.kind, meta.label)}</Badge>
            <span className="font-semibold text-fg">{element.name}</span>
          </p>
          <p className="mt-1 text-small text-fg-secondary">{element.description}</p>
          {canEdit ? (
            <div className="mt-2">
              <Field label={t("rationaleLabel")} required>
                <Textarea value={approvalRationale} onChange={(e) => setApprovalRationale(e.target.value)} autoResize minRows={1} placeholder={t("rationalePlaceholder")} />
              </Field>
            </div>
          ) : null}
          {editing ? (
            <ElementEditForm
              projectId={projectId}
              element={element}
              values={{ name, kind, description }}
              setValues={{ setName, setKind, setDescription }}
              onCancel={() => setEditing(false)}
              onSave={() => { void updateElement(projectId, element.id, { name: name.trim(), kind, description: description.trim() }).then(() => submitReview("approved")).then(() => setEditing(false)).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}
            />
          ) : null}
        </AIProposal>
      </li>
    );
  }

  if (element.review.status === "dismissed") {
    return (
      <li className="flex items-start gap-2 rounded-md border border-border bg-sunken px-3 py-2 text-small text-fg-secondary">
        <span className="min-w-0 flex-1">
          <TraceId id={element.traceId} projectId={projectId} /> <span className="line-through">{element.name}</span>{t("dismissedSuffix")}
        </span>
        {canEdit ? (
          <Button size="sm" variant="ghost" loading={approving === "approved"} onClick={() => submitReview("approved")}>
            {t("restore")}
          </Button>
        ) : null}
      </li>
    );
  }

  return (
    <li className="rounded-md border border-border bg-surface px-3 py-2.5">
      {editing ? (
        <ElementEditForm
          projectId={projectId}
          element={element}
          values={{ name, kind, description }}
          setValues={{ setName, setKind, setDescription }}
          onCancel={() => setEditing(false)}
          onSave={() => { void updateElement(projectId, element.id, { name: name.trim(), kind, description: description.trim() }).then(() => { setEditing(false); toast.success(tToasts("updated", { traceId: element.traceId })); }).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); }}
        />
      ) : (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <TraceId id={element.traceId} projectId={projectId} />
              <Badge tone={meta.tone} size="sm" icon={meta.icon}>{mt.label("elementKind", element.kind, meta.label)}</Badge>
              <ProvenanceBadge kind={provenanceOf(element.origin, element.review)} by={reviewer && element.origin === "ai" ? (reviewer.id === me?.userId ? tPeople("youLower") : reviewer.name) : undefined} />
            </div>
            <p className="mt-1 text-small font-semibold text-fg">{element.name}</p>
            <p className="mt-0.5 text-small text-fg-secondary">{element.description}</p>
          </div>
          {canEdit ? (
            <div className="flex shrink-0 gap-0.5">
              <IconButton label={t("editAria", { traceId: element.traceId })} icon={Pencil} size="sm" onClick={() => setEditing(true)} />
              <IconButton label={t("removeAria", { traceId: element.traceId })} icon={Trash2} size="sm" onClick={() => setRemoving(true)} />
            </div>
          ) : null}
        </div>
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        tone="destructive"
        title={t("removeTitle", { traceId: element.traceId })}
        description={t("removeBody")}
        confirmLabel={t("removeConfirm")}
        onConfirm={() => { void removeElement(projectId, element.id).then(() => toast.success(tToasts("removed", { traceId: element.traceId }))).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error))); setRemoving(false); }}
      />
    </li>
  );
}

function ElementEditForm({
  values,
  setValues,
  onCancel,
  onSave,
}: {
  projectId: ID;
  element: ExtractedElement;
  values: { name: string; kind: ElementKind; description: string };
  setValues: { setName: (v: string) => void; setKind: (v: ElementKind) => void; setDescription: (v: string) => void };
  onCancel: () => void;
  onSave: () => void;
}) {
  const t = useTranslations("App.References.preview.element");
  const tCommon = useTranslations("Common");
  const mt = useMetaText();
  const kindOptions = KIND_OPTIONS.map((o) => ({ ...o, label: mt.label("elementKind", o.value, ELEMENT_KIND[o.value].label) }));
  const valid = values.name.trim().length >= 2 && values.description.trim().length >= 5;
  return (
    <div className="mt-2 space-y-3">
      <Field label={t("nameLabel")} required error={values.name.trim().length > 0 && values.name.trim().length < 2 ? t("nameError") : undefined}>
        <Input value={values.name} onChange={(e) => setValues.setName(e.target.value)} autoComplete="off" />
      </Field>
      <Field label={t("kindLabel")} required>
        <SimpleSelect value={values.kind} onValueChange={(v) => setValues.setKind(v as ElementKind)} options={kindOptions} aria-label={t("kindAria")} />
      </Field>
      <Field label={t("descriptionLabel")} required description={t("descriptionHelp")} error={values.description.trim().length > 0 && values.description.trim().length < 5 ? t("descriptionError") : undefined}>
        <Textarea value={values.description} onChange={(e) => setValues.setDescription(e.target.value)} autoResize minRows={2} maxRows={5} />
      </Field>
      <div className="flex gap-2">
        <Button size="sm" disabled={!valid} onClick={onSave}>
          {t("save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {tCommon("cancel")}
        </Button>
      </div>
    </div>
  );
}

function ElementsBlock({ projectId, reference, elements }: { projectId: ID; reference: Reference; elements: ExtractedElement[]; }) {
  const t = useTranslations("App.References.preview.elements");
  const tElement = useTranslations("App.References.preview.element");
  const tPreview = useTranslations("App.References.preview");
  const tCommon = useTranslations("Common");
  const tUi = useTranslations("Ui");
  const mt = useMetaText();
  const kindOptions = KIND_OPTIONS.map((o) => ({ ...o, label: mt.label("elementKind", o.value, ELEMENT_KIND[o.value].label) }));
  const canEdit = useCan(projectId, "manage-references");
  const addElement = useAppStore((s) => s.addElement);
  const extractElements = useAppStore((s) => s.extractElements);
  const [referenceText, setReferenceText] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ElementKind>("mechanism");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showDismissed, setShowDismissed] = useState(false);

  const extract = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      // The backend grounds extraction in the supplied text (or the stored summary when long enough).
      const text = referenceText.trim();
      await extractElements(projectId, reference.id, text.length >= 20 ? { referenceText: text } : {});
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const active = elements.filter((e) => e.review.status !== "dismissed" || showDismissed);
  const dismissedCount = elements.filter((e) => e.review.status === "dismissed").length;
  const acceptedCount = elements.filter((e) => e.review.status === "accepted").length;

  return (
    <section aria-labelledby="elements-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h4 id="elements-title" className="text-h4 text-fg">{t("title")}</h4>
          <p className="text-small text-fg-secondary">
            {t("intro", { count: acceptedCount })}
          </p>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="soft" leadingIcon={Sparkles} loading={busy} loadingLabel={t("extractLoading")} onClick={extract}>
              {t("extract")}
            </Button>
            <Button size="sm" variant="secondary" leadingIcon={Plus} onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
              {t("addManually")}
            </Button>
          </div>
        ) : null}
      </div>
      {canEdit ? (
        <>
          <Field label={t("referenceTextLabel")} optional description={t("referenceTextDescription")}>
            <Textarea value={referenceText} onChange={(e) => setReferenceText(e.target.value)} autoResize minRows={2} maxRows={6} placeholder={t("referenceTextPlaceholder")} />
          </Field>
          <DemoAINote />
        </>
      ) : null}

      {failed ? (
        <Alert tone="danger" title={t("failedTitle")} action={<Button size="sm" variant="secondary" onClick={extract}>{tUi("tryAgain")}</Button>}>
          {t("failedBody")}
        </Alert>
      ) : null}

      {adding ? (
        <div className="space-y-3 rounded-md border border-border bg-sunken p-3">
          <Field label={tElement("nameLabel")} required>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" placeholder={t("namePlaceholder")} />
          </Field>
          <Field label={tElement("kindLabel")} required>
            <SimpleSelect value={kind} onValueChange={(v) => setKind(v as ElementKind)} options={kindOptions} aria-label={tElement("kindAria")} />
          </Field>
          <Field label={tElement("descriptionLabel")} required description={tElement("descriptionHelp")}>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} autoResize minRows={2} maxRows={4} />
          </Field>
          <div className="flex gap-2">
            <Button
              size="sm"
              leadingIcon={Plus}
              disabled={name.trim().length < 2 || description.trim().length < 5}
              onClick={() => {
                void addElement(projectId, { referenceId: reference.id, name: name.trim(), kind, description: description.trim() })
                  .then(() => {
                    toast.success(t("addedToast"), { description: t("addedDesc") });
                    setName(""); setDescription(""); setAdding(false);
                  })
                  .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
              }}
            >
              {t("addElement")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {tCommon("cancel")}
            </Button>
          </div>
        </div>
      ) : null}

      {busy ? (
        <div className="space-y-2" role="status" aria-live="polite">
          <p className="text-small text-fg-secondary">{t("reading")}</p>
          <Skeleton className="h-16 w-full rounded-md" />
          <Skeleton className="h-16 w-full rounded-md" />
        </div>
      ) : null}

      {active.length ? (
        <ul className="space-y-2">
          {active.map((e) => (
            <ElementRow key={e.id} projectId={projectId} element={e} canEdit={canEdit} />
          ))}
        </ul>
      ) : !busy ? (
        <EmptyState
          size="sm"
          align="start"
          icon={Sparkles}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
          action={canEdit ? <Button size="sm" variant="soft" leadingIcon={Sparkles} onClick={extract}>{tPreview("elements.extract")}</Button> : undefined}
        />
      ) : null}
      {dismissedCount ? (
        <Button size="sm" variant="ghost" aria-pressed={showDismissed} onClick={() => setShowDismissed((v) => !v)}>
          {showDismissed ? t("hideDismissed") : t("showDismissed", { count: dismissedCount })}
        </Button>
      ) : null}
    </section>
  );
}

export interface ReferencePreviewProps {
  projectId: ID;
  reference: Reference;
  onClose: () => void;
  onEdit: () => void;
}

/** Full details for one reference, used in the desktop side panel and the mobile sheet. */
export function ReferencePreview({ projectId, reference: r, onClose, onEdit }: ReferencePreviewProps) {
  const t = useTranslations("App.References.preview");
  const tToasts = useTranslations("App.References.toasts");
  const tUi = useTranslations("Ui");
  const tPeople = useTranslations("App.Domain.people");
  const project = useAppStore((s) => s.projects.find((p) => p.id === projectId));
  const users = useUsers();
  const me = useSession();
  const canManage = useCan(projectId, "manage-references");
  const removeReference = useAppStore((s) => s.removeReference);
  const [removing, setRemoving] = useState(false);
  const elements = project?.elements.filter((e) => e.referenceId === r.id) ?? [];
  const reviewer = r.review.reviewedBy ? users[r.review.reviewedBy] : undefined;
  const provenance = provenanceOf(r.origin, r.review);

  return (
    <div className="flex h-full min-h-0 flex-col bg-raised">
      <header className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <TraceId id={r.traceId} projectId={projectId} />
            <CategoryBadge category={r.category} />
            <ProvenanceBadge kind={provenance} by={provenance === "ai-accepted" && reviewer ? (reviewer.id === me?.userId ? tPeople("youLower") : reviewer.name) : undefined} />
          </div>
          <h3 className="mt-2 text-h3 text-fg">{r.title}</h3>
          <p className="text-caption text-fg-secondary">{r.domain}</p>
        </div>
        <IconButton label={t("closeAria")} icon={X} size="sm" onClick={onClose} tooltip={false} />
      </header>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-4">
        {r.review.status === "proposed" ? (
          <Alert tone="info" icon={Sparkles} title={t("ai.title")}>
            {t("ai.body")}
          </Alert>
        ) : null}
        <p className="text-body text-fg">{r.description}</p>
        {r.tags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {r.tags.map((tag) => (
              <Badge key={tag} tone="outline" size="sm">#{tag}</Badge>
            ))}
          </div>
        ) : null}

        {r.review.status === "proposed" && canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              leadingIcon={Check}
              onClick={() => {
                void useAppStore.getState().decideReference(projectId, r.id, "approve").then(() => toast.success(tToasts("kept", { traceId: r.traceId }), { description: tToasts("keptDesc") })).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
              }}
            >
              {t("ai.keep")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={X}
              onClick={() => {
                void useAppStore.getState().decideReference(projectId, r.id, "reject").then(() => toast.success(tToasts("dismissed", { traceId: r.traceId }), { description: tToasts("dismissedDesc") })).catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
              }}
            >
              {tUi("dismiss")}
            </Button>
          </div>
        ) : null}

        <SourceBlock reference={r} />
        <LicenseBlock projectId={projectId} reference={r} />

        {r.notes ? (
          <section aria-labelledby="notes-title" className="space-y-1">
            <h4 id="notes-title" className="text-h4 text-fg">{t("notesTitle")}</h4>
            <p className="whitespace-pre-line text-small text-fg">{r.notes}</p>
          </section>
        ) : null}

        <ElementsBlock projectId={projectId} reference={r} elements={elements} />

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {canManage ? (
            <>
              <Button size="sm" variant="secondary" leadingIcon={Pencil} onClick={onEdit}>
                {t("editReference")}
              </Button>
              <Button size="sm" variant="ghost" leadingIcon={Trash2} className="text-danger hover:text-danger" onClick={() => setRemoving(true)}>
                {t("remove")}
              </Button>
            </>
          ) : null}
          <Button asChild size="sm" variant="ghost" className="ml-auto">
            <Link href={`/projects/${projectId}/references/board?ref=${r.id}`}>{t("showOnBoard")}</Link>
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        tone="destructive"
        title={t("removeTitle", { traceId: r.traceId })}
        description={t("removeBody")}
        confirmLabel={t("removeConfirm")}
        onConfirm={() => {
          void removeReference(projectId, r.id)
            .then(() => {
              toast.success(tToasts("removed", { traceId: r.traceId }));
              setRemoving(false);
              onClose();
            })
            .catch((error: unknown) => {
              toast.error(error instanceof Error ? error.message : String(error));
              setRemoving(false);
            });
        }}
      />
    </div>
  );
}
