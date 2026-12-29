"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, File, FileImage, FileText, Info, Upload, X } from "lucide-react";
import { cn, plural } from "@/lib/utils";
import { Button } from "./button";
import { IconButton } from "./icon-button";

/** A file accepted into the list. Files are kept in memory only; nothing is uploaded. */
export interface UploadedFile {
  id: string;
  name: string;
  size: number;
  type: string;
}

interface FileError {
  id: string;
  message: string;
}

export interface FileUploadProps extends Omit<React.ComponentProps<"div">, "children" | "onDrop"> {
  /** Files already added. */
  files: UploadedFile[];
  /** Called with the next list whenever files are added or removed. */
  onFilesChange: (files: UploadedFile[]) => void;
  /** Accepted MIME types (e.g. "image/png", "image/*") or extensions (e.g. ".pdf"). */
  accept: string[];
  /** Maximum size per file, in megabytes. */
  maxSizeMB: number;
  /** Maximum number of files in total; omit for no limit. */
  maxFiles?: number;
  disabled?: boolean;
  /** Heading inside the dropzone. Default "Upload files". */
  label?: string;
  /** Helper text under the heading. */
  description?: string;
  className?: string;
}

const MB = 1024 * 1024;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|heic|heif|bmp)$/i;
const TEXT_EXT = /\.(pdf|txt|md|markdown|csv|json|rtf|docx?|xlsx?|pptx?|xml|ya?ml|log)$/i;

const MIME_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WebP",
  "image/gif": "GIF",
  "image/svg+xml": "SVG",
  "text/plain": "TXT",
  "text/csv": "CSV",
  "text/markdown": "MD",
  "application/json": "JSON",
  "application/zip": "ZIP",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
};

/** Human-readable size in KB or MB (e.g. "482 KB", "1.8 MB"). */
export function formatFileSize(bytes: number) {
  if (bytes >= MB) {
    const value = bytes / MB;
    return `${value >= 10 ? Math.round(value) : value.toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function matchesAccept(file: { name: string; type: string }, accept: string[]) {
  if (accept.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept.some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

function acceptLabel(rule: string) {
  const lower = rule.trim().toLowerCase();
  if (lower.startsWith(".")) return lower.slice(1).toUpperCase();
  if (lower === "image/*") return "Images";
  if (lower === "text/*") return "Text files";
  if (lower === "video/*") return "Videos";
  if (lower === "audio/*") return "Audio";
  return MIME_LABELS[lower] ?? lower;
}

function fileIconKind(file: { name: string; type: string }) {
  const type = file.type.toLowerCase();
  if (type.startsWith("image/") || IMAGE_EXT.test(file.name)) return "image" as const;
  if (
    type.startsWith("text/") ||
    type === "application/pdf" ||
    type === "application/json" ||
    type.includes("word") ||
    type.includes("spreadsheet") ||
    type.includes("presentation") ||
    TEXT_EXT.test(file.name)
  ) {
    return "text" as const;
  }
  return "file" as const;
}

/** Ids are only ever created inside event handlers (never during render). */
function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Local-only file picker: drag and drop or "Choose files". Validates type, size
 * and count, lists per-file errors inline, and never uploads anything.
 * Ids for new files are generated in the change/drop handlers.
 */
export function FileUpload({
  files,
  onFilesChange,
  accept,
  maxSizeMB,
  maxFiles,
  disabled = false,
  label,
  description,
  id,
  className,
  ...props
}: FileUploadProps) {
  const t = useTranslations("Ui");
  const heading = label ?? t("uploadFiles");
  const inputRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState<FileError[]>([]);

  // Field injects these via cloneElement, but role="group" does not allow them; the
  // dropzone communicates validity through its errors and the surrounding Fieldset.
  const divProps = { ...props };
  delete divProps["aria-invalid"];
  delete divProps["aria-required"];

  const multiple = maxFiles === undefined || maxFiles > 1;
  const acceptedList = accept.map(acceptLabel).join(", ");
  const constraints = [
    acceptedList || null,
    `Up to ${maxSizeMB} MB each`,
    maxFiles !== undefined ? `Up to ${plural(maxFiles, "file")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleFiles = (incoming: File[]) => {
    if (disabled || incoming.length === 0) return;

    const nextErrors: FileError[] = [];
    const nextFiles: UploadedFile[] = [];
    const maxBytes = maxSizeMB * MB;
    let remaining = maxFiles === undefined ? Number.POSITIVE_INFINITY : Math.max(0, maxFiles - files.length);

    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        nextErrors.push({
          id: makeId(),
          message: acceptedList
            ? `${file.name} isn't an accepted file type. Accepted: ${acceptedList}.`
            : `${file.name} isn't an accepted file type.`,
        });
        continue;
      }
      if (file.size > maxBytes) {
        nextErrors.push({
          id: makeId(),
          message: `${file.name} is ${formatFileSize(file.size)}, larger than the ${maxSizeMB} MB limit.`,
        });
        continue;
      }
      if (remaining <= 0) {
        nextErrors.push({
          id: makeId(),
          message: `${file.name} wasn't added. You can add up to ${plural(maxFiles ?? 0, "file")}.`,
        });
        continue;
      }
      remaining -= 1;
      nextFiles.push({ id: makeId(), name: file.name, size: file.size, type: file.type });
    }

    setErrors(nextErrors);
    if (nextFiles.length > 0) onFilesChange([...files, ...nextFiles]);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    handleFiles(selected);
    // Reset so choosing the same file again still fires a change event.
    event.target.value = "";
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    handleFiles(dropped);
  };

  const removeFile = (file: UploadedFile) => {
    onFilesChange(files.filter((item) => item.id !== file.id));
    setErrors([]);
  };

  const dragActive = isDragging && !disabled;

  return (
    <div id={id} role="group" aria-labelledby={headingId} className={cn("flex w-full flex-col gap-3", className)} {...divProps}>
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "rounded-md border border-dashed p-6 text-center transition-colors duration-150 ease-out",
          disabled
            ? "border-border bg-sunken"
            : dragActive
              ? "border-brand bg-brand-subtle"
              : "border-border-control bg-surface",
        )}
      >
        <div className="flex flex-col items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "flex size-10 items-center justify-center rounded-md border border-border transition-colors duration-150",
              disabled ? "bg-sunken text-fg-muted" : dragActive ? "bg-surface text-brand" : "bg-brand-subtle text-brand",
            )}
          >
            <Upload className="size-5" />
          </span>
          <p id={headingId} className={cn("text-body font-semibold", disabled ? "text-fg-muted" : "text-fg")}>
            {heading}
          </p>
          {description ? (
            <p className={cn("max-w-[46ch] text-small", disabled ? "text-fg-muted" : "text-fg-secondary")}>
              {description}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <span className={cn("text-body", disabled ? "text-fg-muted" : "text-fg-secondary")}>{t("dragFiles")}</span>
            <Button variant="secondary" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
              Choose files
            </Button>
          </div>
          <p className={cn("text-caption", disabled ? "text-fg-muted" : "text-fg-secondary")}>{constraints}</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          accept={accept.length > 0 ? accept.join(",") : undefined}
          multiple={multiple}
          disabled={disabled}
          onChange={handleInputChange}
        />
      </div>

      <div aria-live="polite" className={errors.length > 0 ? "flex flex-col" : "sr-only"}>
        {errors.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {errors.map((error) => (
              <li key={error.id} className="flex items-start gap-1.5 text-small text-danger">
                <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span>{error.message}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {files.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label={t("addedFiles")}>
          {files.map((file) => {
            const kind = fileIconKind(file);
            const FileIcon = kind === "image" ? FileImage : kind === "text" ? FileText : File;
            return (
              <li key={file.id} className="flex items-center gap-3 rounded-sm border border-border bg-surface py-2 pl-3 pr-1">
                <span
                  aria-hidden
                  className="flex size-8 shrink-0 items-center justify-center rounded-xs bg-sunken text-fg-secondary"
                >
                  <FileIcon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-medium text-fg" title={file.name}>
                    {file.name}
                  </span>
                  <span className="tabular text-caption text-fg-secondary">{formatFileSize(file.size)}</span>
                </span>
                <IconButton
                  label={`Remove ${file.name}`}
                  icon={X}
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => removeFile(file)}
                />
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className="flex items-start gap-1.5 text-caption text-fg-secondary">
        <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>{t("filesStayLocal")}</span>
      </p>
    </div>
  );
}
