"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";

/** Root, trigger and close aliases over Radix Dialog. */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** Scrim behind dialogs, confirm dialogs and sheets. */
export const dialogOverlayVariants = cva(
  "fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
);

/**
 * Panel shell shared by Dialog and ConfirmDialog.
 * Never center this with translate utilities: the enter/exit keyframes animate
 * `transform`, so centering happens through the fixed grid wrapper in DialogContent.
 */
export const dialogContentVariants = cva(
  [
    "relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden",
    "glass-strong rounded-2xl text-fg",
    "data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out",
  ],
  {
    variants: {
      size: {
        sm: "max-w-[420px]",
        md: "max-w-[560px]",
        lg: "max-w-[720px]",
        xl: "max-w-[960px]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

/** Lets DialogHeader drop its right clearance when the close button is hidden. */
const DialogChromeContext = React.createContext<{ hideClose: boolean }>({ hideClose: false });

export interface DialogContentProps
  extends Omit<React.ComponentProps<typeof DialogPrimitive.Content>, "className"> {
  /** Max width: sm 420px · md 560px (default) · lg 720px · xl 960px. */
  size?: VariantProps<typeof dialogContentVariants>["size"];
  /** Hide the top-right close button. Esc and overlay clicks still close the dialog. */
  hideClose?: boolean;
  className?: string;
}

/**
 * Portalled modal dialog. Compose children from DialogHeader / DialogTitle /
 * DialogDescription / DialogBody / DialogFooter. Always render a DialogTitle;
 * pass `aria-describedby={undefined}` when you omit DialogDescription.
 */
export function DialogContent({ size = "md", hideClose = false, className, children, ...props }: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={dialogOverlayVariants()} />
      <div className="fixed inset-0 z-50 grid place-items-center p-4">
        <DialogPrimitive.Content className={cn(dialogContentVariants({ size }), className)} {...props}>
          <DialogChromeContext.Provider value={{ hideClose }}>
            {children}
            {hideClose ? null : (
              <DialogPrimitive.Close asChild>
                <IconButton
                  label="Close"
                  icon={X}
                  tooltip={false}
                  size="sm"
                  variant="ghost"
                  className="absolute top-4 right-4 pointer-coarse:top-3 pointer-coarse:right-3"
                />
              </DialogPrimitive.Close>
            )}
          </DialogChromeContext.Provider>
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Portal>
  );
}

export type DialogHeaderProps = React.ComponentProps<"div">;

/** Title block at the top of a dialog. Reserves room for the close button unless hideClose is set. */
export function DialogHeader({ className, ...props }: DialogHeaderProps) {
  const { hideClose } = React.useContext(DialogChromeContext);
  return <div className={cn("px-6 pt-6 pb-2", hideClose ? "pr-6" : "pr-16", className)} {...props} />;
}

export type DialogTitleProps = React.ComponentProps<typeof DialogPrimitive.Title>;

/** Dialog heading (h2 from Radix, styled text-h3). Required for accessibility. */
export function DialogTitle({ className, ...props }: DialogTitleProps) {
  return <DialogPrimitive.Title className={cn("text-h3 text-fg", className)} {...props} />;
}

export type DialogDescriptionProps = React.ComponentProps<typeof DialogPrimitive.Description>;

/** Supporting sentence under the title. */
export function DialogDescription({ className, ...props }: DialogDescriptionProps) {
  return <DialogPrimitive.Description className={cn("mt-1 text-body text-fg-secondary", className)} {...props} />;
}

export type DialogBodyProps = React.ComponentProps<"div">;

/** Scrollable content area between header and footer. */
export function DialogBody({ className, ...props }: DialogBodyProps) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-2", className)} {...props} />;
}

export type DialogFooterProps = React.ComponentProps<"div">;

/** Action row. Stacks reversed with full-width buttons below sm, right-aligned in a row above. */
export function DialogFooter({ className, ...props }: DialogFooterProps) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 pt-4 pb-6 sm:flex-row sm:justify-end",
        "[&>*]:w-full sm:[&>*]:w-auto",
        className,
      )}
      {...props}
    />
  );
}
