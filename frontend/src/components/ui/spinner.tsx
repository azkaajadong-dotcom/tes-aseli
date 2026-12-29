import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SpinnerProps extends React.SVGProps<SVGSVGElement> {
  size?: "xs" | "sm" | "md" | "lg";
  /** When set, the spinner is announced to assistive tech. Otherwise it is decorative. */
  label?: string;
}

const sizes = { xs: "size-3", sm: "size-4", md: "size-5", lg: "size-6" } as const;

export function Spinner({ size = "sm", label, className, ...props }: SpinnerProps) {
  return (
    <LoaderCircle
      className={cn("shrink-0 animate-spin", sizes[size], className)}
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      {...props}
    />
  );
}
