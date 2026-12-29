"use client";

import { useTranslations } from "next-intl";
import { Label as LabelPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export interface LabelProps extends React.ComponentProps<typeof LabelPrimitive.Root> {
  /** Appends a quiet "Required" note after the label text (not just an asterisk). */
  required?: boolean;
  /** Appends an "Optional" note after the label text. */
  optional?: boolean;
}

/** Form label wired to a control through `htmlFor`. */
export function Label({ className, required = false, optional = false, children, ...props }: LabelProps) {
  const t = useTranslations("Common");
  return (
    <LabelPrimitive.Root className={cn("text-small font-semibold text-fg", className)} {...props}>
      {children}
      {required ? <span className="ml-1 text-caption font-normal text-fg-secondary"> {t("required")}</span> : null}
      {optional ? <span className="ml-1 text-caption font-normal text-fg-secondary"> {t("optional")}</span> : null}
    </LabelPrimitive.Root>
  );
}
