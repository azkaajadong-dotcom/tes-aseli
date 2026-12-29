import { useTranslations } from "next-intl";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export interface ErrorStateProps {
  /** Heading. Default "Something went wrong". */
  title?: string;
  /** Plain-language explanation of what happened and how to recover. */
  description?: React.ReactNode;
  /** Shows a retry button when provided. */
  onRetry?: () => void;
  /** Label for the retry button. Default "Try again". */
  retryLabel?: string;
  /** Raw error text, shown inside a collapsed native "Technical details" disclosure. */
  details?: string;
  /** Extra action rendered next to the retry button, e.g. a link back. */
  action?: React.ReactNode;
  className?: string;
}

/** Error panel (role="alert") with recovery actions and optional technical details. */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel,
  details,
  action,
  className,
}: ErrorStateProps) {
  const t = useTranslations("Ui");
  const heading = title ?? t("somethingWrong");
  const retry = retryLabel ?? t("tryAgain");
  return (
    <div role="alert" className={cn("flex w-full flex-col items-center gap-3 p-6 text-center", className)}>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-md border border-danger-border bg-danger-soft text-danger"
      >
        <TriangleAlert className="size-5" />
      </span>
      <div className="flex flex-col items-center gap-1.5">
        <p className="text-h4 text-fg">{heading}</p>
        {description ? <div className="max-w-[46ch] text-body text-fg-secondary">{description}</div> : null}
      </div>
      {onRetry || action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button variant="secondary" leadingIcon={RefreshCw} onClick={onRetry}>
              {retry}
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
      {details ? (
        <details className="mt-1 w-full max-w-[46ch] text-left">
          <summary className="inline-flex cursor-pointer items-center rounded-xs text-small font-medium text-fg-secondary transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Technical details
          </summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-sunken p-3 font-mono text-caption text-fg-secondary">
            {details}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
