"use client";

import { Toaster as Sonner } from "sonner";
import { useTheme } from "next-themes";
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide-react";

/** App-wide toast host. Trigger toasts with `toast` from "@/components/ui/toast". */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-right"
      closeButton
      duration={4500}
      visibleToasts={4}
      gap={8}
      offset={24}
      mobileOffset={16}
      icons={{
        success: <CircleCheck className="size-4 text-success" aria-hidden />,
        error: <CircleAlert className="size-4 text-danger" aria-hidden />,
        warning: <TriangleAlert className="size-4 text-warning" aria-hidden />,
        info: <Info className="size-4 text-brand" aria-hidden />,
        loading: <LoaderCircle className="size-4 animate-spin text-brand" aria-hidden />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "glass-strong !text-fg !rounded-md !font-sans !text-body !gap-3 !px-4 !py-3",
          title: "!text-body !font-semibold !text-fg",
          description: "!text-small !text-fg-secondary",
          actionButton:
            "!bg-brand-solid !text-on-brand !rounded-sm !text-small !font-semibold !h-8 !px-3 hover:!bg-brand-solid-hover",
          cancelButton: "!bg-sunken !text-fg !rounded-sm !text-small !font-semibold !h-8 !px-3",
          closeButton: "!bg-raised !text-fg-secondary !border !border-border hover:!bg-hover-raised",
        },
      }}
    />
  );
}
