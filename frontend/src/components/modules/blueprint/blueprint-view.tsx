"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  CircleCheck,
  CircleDashed,
  Download,
  Eye,
  FileText,
  History,
  Pencil,
  Printer,
  Sparkles,
} from "lucide-react";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { useWorkspaceProject } from "@/components/layout/project-workspace";
import { DemoAINote } from "@/components/domain/ai-proposal";
import { RelativeTime } from "@/components/domain/relative-time";
import { TraceText } from "@/components/domain/trace-id";
import { VersionHistory, type VersionItem } from "@/components/domain/version-history";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { BLUEPRINT_SECTIONS } from "@/lib/store/core";
import { useCan, useSession, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { BlueprintSection, Project } from "@/lib/store/types";
import type { BlueprintDto } from "@/lib/api/types";
import { blueprintSectionsFromDto } from "@/lib/api/adapters";
import { downloadTextFile, formatDate, slugify } from "@/lib/utils";
import { buildBlueprintJson, buildBlueprintMarkdown, LIVE_SECTIONS } from "./blueprint-data";
import { LiveDataBlock } from "./live-data";

const EMPTY_BLUEPRINTS: BlueprintDto[] = [];
type Mode = "preview";

const MISSING_LABEL: Record<string, string> = {
  original_idea: "Original idea",
  idea_version_history: "Idea version history",
  problem_definition: "Problem definition",
  idea_dna: "Idea DNA",
  reference_sources: "Reference sources",
  extracted_elements: "Extracted elements",
  selected_concept: "Selected concept",
  alternative_concepts: "Alternative concepts",
  key_decisions: "Key decisions",
  evaluation_results: "Evaluation results",
  supporting_evidence: "Supporting evidence",
  assumptions: "Assumptions",
  unresolved_questions: "Unresolved questions",
  creative_lineage: "Creative lineage",
  human_evaluation_results: "Human evaluation results",
  verified_evidence: "Verified evidence",
};

function statusIcon(s: BlueprintSection) {
  if (s.status === "reviewed") return <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />;
  if (s.status === "draft") return <Pencil className="size-3.5 shrink-0 text-fg-secondary" aria-hidden />;
  return <CircleDashed className="size-4 shrink-0 text-fg-muted" aria-hidden />;
}

/* ------------------------------------------------------------------ */
/* Preview                                                             */
/* ------------------------------------------------------------------ */

function BlueprintPreview({
  project,
  sections,
  title,
  version,
  users,
  meId,
}: {
  project: Project;
  sections: BlueprintSection[];
  title: string;
  version: { version: number; label: string; createdAt: string } | null;
  users: ReturnType<typeof useUsers>;
  meId: string | undefined;
}) {
  const t = useTranslations("App.Blueprint.bp");
  const tSection = useTranslations("MetaLabels.blueprintSection");
  const reviewed = sections.filter((s) => s.status === "reviewed").length;
  return (
    <article className="mx-auto max-w-[76ch] rounded-lg border border-border bg-surface p-6 shadow-xs sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="border-b border-border pb-6">
        <p className="text-caption font-semibold tracking-wide text-fg-secondary uppercase">{t("eyebrow")}</p>
        <h2 className="mt-2 text-h1 text-fg">{title}</h2>
        <p className="mt-2 text-body text-fg-secondary">{project.summary}</p>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-small">
          <div className="flex gap-1.5"><dt className="text-fg-secondary">{t("preview.project")}</dt><dd className="font-medium text-fg">{project.title}</dd></div>
          <div className="flex gap-1.5"><dt className="text-fg-secondary">{t("preview.version")}</dt><dd className="font-medium text-fg tabular">{version ? `v${version.version} — ${version.label}` : "—"}</dd></div>
          <div className="flex gap-1.5"><dt className="text-fg-secondary">{t("preview.sectionsReviewed")}</dt><dd className="font-medium text-fg tabular">{t("preview.reviewedOf", { reviewed, total: sections.length })}</dd></div>
        </dl>
      </header>

      <nav aria-label={t("preview.contents")} className="border-b border-border py-5">
        <h3 className="text-h4 text-fg">{t("preview.contents")}</h3>
        <ol className="mt-2 grid gap-1 text-small sm:grid-cols-2">
          {sections.map((s, i) => (
            <li key={s.key}>
              <span className="text-fg-secondary tabular">{i + 1}.</span> <span className="text-fg">{tSection(s.key)}</span>
            </li>
          ))}
        </ol>
      </nav>

      <div className="divide-y divide-border">
        {sections.map((s) => (
          <section key={s.key} id={`bp-section-${s.key}`} className="py-6 scroll-mt-24">
            <h3 className="text-h3 text-fg">{tSection(s.key)}</h3>
            {s.content.trim() ? (
              <div className="mt-2 whitespace-pre-line text-body text-fg">
                <TraceText text={s.content} projectId={project.id} />
              </div>
            ) : (
              <p className="mt-2 text-small text-fg-secondary italic">{t("preview.notWritten")}</p>
            )}
            {LIVE_SECTIONS.has(s.key) ? (
              <LiveDataBlock sectionKey={s.key} project={project} users={users} meId={meId} className="mt-4 print:break-inside-avoid" />
            ) : null}
          </section>
        ))}
      </div>

      <footer className="border-t border-border pt-5 text-caption text-fg-secondary">
        <p>{t("preview.footer")}</p>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function BlueprintView() {
  const project = useWorkspaceProject();
  const router = useRouter();
  const searchParams = useSearchParams();
  const users = useUsers();
  const session = useSession();
  const canEdit = useCan(project.id, "edit-blueprint");
  const canExport = useCan(project.id, "export");
  const blueprintDtos = useAppStore((s) => s.details[project.id]?.blueprintDtos ?? EMPTY_BLUEPRINTS);
  const t = useTranslations("App.Blueprint.bp");
  const tSection = useTranslations("MetaLabels.blueprintSection");

  const latest = blueprintDtos.at(-1) ?? null;
  const latestSections = latest ? blueprintSectionsFromDto(latest) : [];
  const latestId = latest?.id;
  const versionItems: VersionItem[] = [...blueprintDtos]
    .sort((a, b) => b.version - a.version)
    .map((v) => ({
      id: v.id,
      version: v.version,
      label: `${v.title}${v.generationType === "ai" ? ` · ${t("ai")}` : ""}`,
      at: v.createdAt,
      byUserId: v.createdBy ?? undefined,
      current: v.id === latestId,
    }));

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportStamp, setExportStamp] = useState<string | null>(null);

  const viewing = viewingId ? blueprintDtos.find((b) => b.id === viewingId) ?? null : null;

  const setPreviewMode = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("mode", "preview");
    const qs = params.toString();
    router.replace(`/projects/${project.id}/blueprint?${qs}`, { scroll: false });
  };

  if (!latest) {
    return (
      <PageContainer className="space-y-6">
        <PageHeader as="h2" title={t("eyebrow")} description={t("pageDescription")} />
        <Alert tone="info" title={t("noVersionsTitle")}>
          {t("noVersionsBody")}
        </Alert>
        {canEdit ? (
          <div>
            <Button leadingIcon={Sparkles} onClick={() => setGenerateOpen(true)}>{t("button")}</Button>
          </div>
        ) : null}
        <GenerateDialog projectId={project.id} open={generateOpen} onOpenChange={setGenerateOpen} onGenerated={(id) => announceGenerated(project.id, id, t)} />
      </PageContainer>
    );
  }

  const displaySections = viewing ? blueprintSectionsFromDto(viewing) : latestSections;
  const displayTitle = viewing ? viewing.title : latest.title;
  const displayVersion = viewing
    ? { version: viewing.version, label: `${viewing.title}${viewing.generationType === "ai" ? ` · ${t("ai")}` : ""}`, createdAt: viewing.createdAt }
    : { version: latest.version, label: `${latest.title}${latest.generationType === "ai" ? ` · ${t("ai")}` : ""}`, createdAt: latest.createdAt };
  const displayMissing = (viewing ?? latest).content.snapshot.missing ?? [];
  const filled = displaySections.filter((s) => s.content.trim()).length;
  const reviewed = displaySections.filter((s) => s.status === "reviewed").length;
  const displayDto = viewing ?? latest;

  const outline = (
    <nav aria-label={t("sectionsAria")} className="space-y-1">
      {displaySections.map((s, i) => (
        <button
          key={s.key}
          type="button"
          onClick={() => {
            setOutlineOpen(false);
            setPreviewMode();
            requestAnimationFrame(() => document.getElementById(`bp-section-${s.key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }}
          className="flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-small hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring"
        >
          {statusIcon(s)}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-fg">
              <span className="text-fg-secondary tabular">{i + 1}.</span> {tSection(s.key)}
            </span>
            <span className="block text-caption text-fg-secondary">
              {s.status === "reviewed" ? t("status.reviewed") : s.status === "draft" ? t("status.draft") : t("status.empty")}
            </span>
          </span>
        </button>
      ))}
    </nav>
  );

  return (
    <PageContainer className="space-y-6 print:p-0">
      <div className="print:hidden">
        <PageHeader
          as="h2"
          title={t("eyebrow")}
          description={t("pageDescription")}
          actions={
            <>
              <SegmentedControl
                aria-label={t("modeAria")}
                value="preview"
                onValueChange={() => setPreviewMode()}
                options={[{ value: "preview", label: t("modePreview"), icon: Eye }]}
                size="sm"
              />
              <Button variant="secondary" size="sm" leadingIcon={History} onClick={() => setVersionsOpen(true)}>
                {t("versionsButton")} <span className="tabular">({blueprintDtos.length})</span>
              </Button>
              <Button variant="secondary" size="sm" leadingIcon={Sparkles} onClick={() => setGenerateOpen(true)} disabled={!canEdit}>
                {t("button")}
              </Button>
              <Button size="sm" leadingIcon={Download} onClick={() => { setExportStamp(new Date().toISOString()); setExportOpen(true); }} disabled={!canExport}>
                {t("export")}
              </Button>
            </>
          }
        />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-surface px-4 py-3 text-small">
          <span className="flex min-w-0 items-center gap-2">
            <FileText className="size-4 shrink-0 text-fg-secondary" aria-hidden />
            <span className="truncate font-semibold text-fg">{displayTitle}</span>
          </span>
          <span className="text-fg-secondary tabular sm:ml-auto">
            {t("summary.line", { filled, total: displaySections.length, reviewed })}
          </span>
        </div>

        <Alert className="mt-4" tone="info" title={t("immutableTitle")}>
          {t("immutableBody")}
        </Alert>

        {viewing ? (
          <Alert
            className="mt-4"
            tone="warning"
            title={t("viewingVersion", { version: viewing.version })}
            action={<Button size="sm" variant="secondary" onClick={() => setViewingId(null)}>{t("backToLatest")}</Button>}
          >
            {t("readOnlyNote")}
          </Alert>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)] print:block">
        <aside className="hidden lg:block print:hidden" aria-label={t("outlineAria")}>
          <div className="sticky top-[84px] max-h-[calc(100dvh-104px)] overflow-y-auto rounded-lg border border-border bg-surface p-2">
            <p className="px-2 pt-1 pb-2 text-caption font-semibold text-fg-secondary">{t("outlineTitle")}</p>
            {outline}
            {displayMissing.length ? (
              <div className="mt-3 border-t border-border px-2 pt-3">
                <p className="text-caption font-semibold text-fg-secondary">{t("missingTitle")}</p>
                <ul className="mt-1 space-y-0.5 text-caption text-fg-secondary">
                  {displayMissing.map((m) => (
                    <li key={m}>{MISSING_LABEL[m] ?? m}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </aside>

        <div className="min-w-0">
          <div className="mb-4 lg:hidden print:hidden">
            <Button variant="secondary" size="sm" leadingIcon={FileText} onClick={() => setOutlineOpen(true)}>
              {t("sectionsButton", { filled, total: displaySections.length })}
            </Button>
          </div>

          {displayMissing.length ? (
            <Alert className="mb-4 print:hidden" tone="info" title={t("missingTitle")}>
              {t("missingNote")}
              <span className="mt-1 block text-caption">{t("missingLabel", { list: displayMissing.map((m) => MISSING_LABEL[m] ?? m).join(", ") })}</span>
            </Alert>
          ) : null}

          {displaySections.length ? (
            <BlueprintPreview project={project} sections={displaySections} title={displayTitle} version={displayVersion} users={users} meId={session?.userId} />
          ) : (
            <Alert tone="info" title={t("noVersionsTitle")}>{t("noVersionsBody")}</Alert>
          )}
        </div>
      </div>

      {/* Mobile outline sheet */}
      <Sheet open={outlineOpen} onOpenChange={setOutlineOpen}>
        <SheetContent side="left" size="sm">
          <SheetHeader>
            <SheetTitle>{t("sectionsSheetTitle")}</SheetTitle>
            <SheetDescription>{t("sectionsSheetDescription", { filled, total: displaySections.length })}</SheetDescription>
          </SheetHeader>
          <SheetBody>{outline}</SheetBody>
        </SheetContent>
      </Sheet>

      {/* Version history */}
      <Sheet open={versionsOpen} onOpenChange={setVersionsOpen}>
        <SheetContent side="right" size="md">
          <SheetHeader>
            <SheetTitle>{t("versionsDialog.sheetTitle")}</SheetTitle>
            <SheetDescription>{t("versionsDialog.sheetDescription")}</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-4">
            <VersionHistory
              items={versionItems}
              selectedId={viewingId ?? latest.id}
              onSelect={(item) => {
                setViewingId(item.current ? null : item.id);
                setVersionsOpen(false);
              }}
              readOnly
              emptyTitle={t("versionsDialog.emptyTitle")}
              emptyDescription={t("versionsDialog.emptyDescription")}
            />
            <div className="rounded-md border border-border bg-surface p-3 text-small">
              <p className="font-semibold text-fg">{t("snapshotTitle")}</p>
              <dl className="mt-1.5 space-y-1 text-caption text-fg-secondary">
                <div className="flex gap-2"><dt>{t("generatedAt")}:</dt><dd><RelativeTime date={displayVersion.createdAt} /></dd></div>
                <div className="flex gap-2"><dt>{t("generationType")}:</dt><dd>{displayDto.generationType === "ai" ? t("ai") : t("manual")}</dd></div>
                <div className="flex gap-2"><dt>{t("sourceRefs")}:</dt><dd>{t("sourceRefsNote", { count: displayDto.content.snapshot.sourceRefs.length })}</dd></div>
              </dl>
            </div>
            {displayDto.content.narrative ? (
              <div className="rounded-md border border-dashed border-border-ai bg-brand-subtle p-3 text-small">
                <p className="font-semibold text-fg">{t("narrativeTitle")}</p>
                <p className="mt-1 text-caption text-fg-secondary">{t("narrativeNote")}</p>
              </div>
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>

      <GenerateDialog projectId={project.id} open={generateOpen} onOpenChange={setGenerateOpen} onGenerated={(id) => announceGenerated(project.id, id, t)} />

      <ExportDialog
        project={project}
        open={exportOpen}
        onOpenChange={setExportOpen}
        stamp={exportStamp}
        onExported={() => undefined}
        users={users}
        meId={session?.userId}
      />
    </PageContainer>
  );
}

function announceGenerated(projectId: string, blueprintId: string, t: ReturnType<typeof useTranslations<"App.Blueprint.bp">>) {
  const created = useAppStore.getState().details[projectId]?.blueprintDtos.find((b) => b.id === blueprintId);
  if (created?.generationType === "ai") toast.success(t("toastCreatedNarrative", { version: created.version }));
  else toast.success(t("toastCreated", { version: created?.version ?? "" }));
}

/* ------------------------------------------------------------------ */
/* Generate dialog                                                     */
/* ------------------------------------------------------------------ */

function GenerateDialog({ projectId, open, onOpenChange, onGenerated }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void; onGenerated: (id: string) => void }) {
  const t = useTranslations("App.Blueprint.bp");
  const tCommon = useTranslations("Common");
  const generateBlueprint = useAppStore((s) => s.generateBlueprint);
  const [title, setTitle] = useState("");
  const [narrative, setNarrative] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    void generateBlueprint(projectId, {
      ...(title.trim() ? { title: title.trim() } : {}),
      includeNarrative: narrative,
    })
      .then((id) => {
        onOpenChange(false);
        setTitle("");
        setNarrative(false);
        onGenerated(id);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {error ? <Alert tone="danger" title={t("failedTitle")}>{error}</Alert> : null}
            <Field label={t("titleLabel")} optional>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={t("titlePlaceholder")} />
            </Field>
            <CheckboxField checked={narrative} onCheckedChange={(c) => setNarrative(c === true)} label={t("narrative")} description={t("narrativeDescription")} />
            {narrative ? <DemoAINote /> : null}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>{tCommon("cancel")}</Button>
            <Button type="submit" loading={busy}>{t("submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Export dialog                                                       */
/* ------------------------------------------------------------------ */

type ExportFormat = "md" | "json" | "print";

function ExportDialog({ project, open, onOpenChange, onExported, users, meId, stamp: stampProp }: { project: Project; open: boolean; onOpenChange: (o: boolean) => void; onExported: (format: string) => void; users: ReturnType<typeof useUsers>; meId: string | undefined; stamp: string | null }) {
  const t = useTranslations("App.Blueprint.bp.exportDialog");
  const tCommon = useTranslations("Common");
  const [format, setFormat] = useState<ExportFormat>("md");
  const [includeLiveData, setIncludeLiveData] = useState(true);
  const [includeProvenance, setIncludeProvenance] = useState(true);
  const options = { includeLiveData, includeProvenance, includeSampleNotice: project.isSample };

  // The timestamp is captured when the Export button is clicked (never during render).
  const stamp = stampProp ?? project.updatedAt;
  const md = useMemo(() => buildBlueprintMarkdown(project, users, meId, options, formatDate(stamp)), [project, users, meId, includeLiveData, includeProvenance, stamp]);
  const json = useMemo(() => buildBlueprintJson(project, users, meId, options, stamp), [project, users, meId, includeLiveData, includeProvenance, stamp]);
  const base = slugify(project.blueprint.title || project.title);

  // The preview must match the selected format: JSON shows real JSON text
  // (what the downloaded file contains), Markdown shows the Markdown source.
  const previewText = format === "json" ? json : md;
  const previewLines = format === "json" ? 40 : 14;

  const doExport = () => {
    if (format === "md") {
      downloadTextFile(`${base}.md`, md, "text/markdown;charset=utf-8");
      onExported("Markdown");
      toast.success(t("mdExported"), { description: t("downloaded", { file: `${base}.md` }) });
    } else if (format === "json") {
      // Validate the JSON parses before offering the file (guards against a
      // malformed export ever being downloaded).
      try {
        JSON.parse(json);
      } catch {
        toast.error(t("jsonExported"), { description: t("downloaded", { file: `${base}.json` }) });
        return;
      }
      downloadTextFile(`${base}.json`, json, "application/json;charset=utf-8");
      onExported("JSON");
      toast.success(t("jsonExported"), { description: t("downloaded", { file: `${base}.json` }) });
    } else {
      onExported("Print / PDF");
      window.print();
      toast.info(t("printOpened"), { description: t("printOpenedDesc") });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5 pb-2">
          <div>
            <p className="mb-1.5 text-small font-semibold text-fg">{t("format")}</p>
            <RadioCardGroup value={format} onValueChange={(v) => setFormat(v as ExportFormat)} className="grid gap-2 sm:grid-cols-3">
              <RadioCard value="md" title={t("mdTitle")} description={t("mdDescription")} icon={FileText} />
              <RadioCard value="json" title={t("jsonTitle")} description={t("jsonDescription")} icon={Download} />
              <RadioCard value="print" title={t("printTitle")} description={t("printDescription")} icon={Printer} />
            </RadioCardGroup>
          </div>
          <div className="space-y-1">
            <CheckboxField checked={includeLiveData} onCheckedChange={(c) => setIncludeLiveData(c === true)} label={t("includeLiveData")} description={t("includeLiveDataDesc")} />
            <CheckboxField checked={includeProvenance} onCheckedChange={(c) => setIncludeProvenance(c === true)} label={t("includeProvenance")} description={t("includeProvenanceDesc")} />
          </div>
          {format !== "print" ? (
            <div>
              <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("preview")}</p>
              <pre
                data-testid="blueprint-export-preview"
                data-preview-format={format}
                className="max-h-48 overflow-auto rounded-md border border-border bg-sunken p-3 font-mono text-caption whitespace-pre-wrap text-fg"
              >
                {previewText.split("\n").slice(0, previewLines).join("\n")}
                {previewText.split("\n").length > previewLines ? "\n…" : ""}
              </pre>
            </div>
          ) : (
            <Alert tone="info" title={t("printingTitle")}>
              {t("printingBody")}
            </Alert>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>{tCommon("cancel")}</Button>
          <Button leadingIcon={format === "print" ? Printer : Download} onClick={doExport}>
            {format === "print" ? t("printButton") : format === "md" ? t("downloadMd") : t("downloadJson")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { BLUEPRINT_SECTIONS };
