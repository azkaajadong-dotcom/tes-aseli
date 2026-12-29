import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";

export type AlertTone = "info" | "success" | "warning" | "danger" | "neutral";

const toneStyles: Record<AlertTone, { container: string; icon: string; defaultIcon: LucideIcon }> = {
  info: { container: "border-info-border bg-info-soft", icon: "text-info", defaultIcon: Info },
  success: { container: "border-success-border bg-success-soft", icon: "text-success", defaultIcon: CircleCheck },
  warning: { container: "border-warning-border bg-warning-soft", icon: "text-warning", defaultIcon: TriangleAlert },
  danger: { container: "border-danger-border bg-danger-soft", icon: "text-danger", defaultIcon: CircleAlert },
  neutral: { container: "border-border bg-sunken", icon: "text-fg-secondary", defaultIcon: Info },
};

export interface AlertProps {
  /** Semantic tone. danger and warning announce as role="alert"; the others as role="status". */
  tone: AlertTone;
  /** Short heading line. */
  title?: React.ReactNode;
  /** Supporting copy. */
  children?: React.ReactNode;
  /** Leading icon. Defaults to the tone's icon (Info, CircleCheck, TriangleAlert, CircleAlert, Info). */
  icon?: LucideIcon;
  /** Actions rendered under the copy, e.g. a Button or link. */
  action?: React.ReactNode;
  /** Shows a dismiss icon button (label "Dismiss") when provided. */
  onDismiss?: () => void;
  className?: string;
}

/**
 * Inline, persistent message: full 1px border, soft tint, leading status icon and
 * text-fg copy (never gray on tinted backgrounds, never a colored side bar).
 */
export function Alert({ tone, title, children, icon, action, onDismiss, className }: AlertProps) {
  const t = useTranslations("Ui");
  const styles = toneStyles[tone];
  const Icon = icon ?? styles.defaultIcon;
  const role = tone === "danger" || tone === "warning" ? "alert" : "status";

  return (
    <div role={role} className={cn("flex items-start gap-3 rounded-md border p-4", styles.container, className)}>
      <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", styles.icon)} />
      <div className="flex min-w-0 flex-1 flex-col">
        {title ? <p className="text-body font-semibold text-fg">{title}</p> : null}
        {children ? <div className={cn("text-small text-fg", title && "mt-1")}>{children}</div> : null}
        {action ? <div className="mt-3 flex flex-wrap items-center gap-2">{action}</div> : null}
      </div>
      {onDismiss ? (
        <IconButton
          label={t("dismiss")}
          icon={X}
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="-mr-2 -mt-1.5 shrink-0"
        />
      ) : null}
    </div>
  );
}
