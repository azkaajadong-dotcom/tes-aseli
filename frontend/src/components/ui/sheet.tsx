"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";
import { dialogOverlayVariants } from "./dialog";

/** Root, trigger and close aliases over Radix Dialog (sheets are modal dialogs that slide in). */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export type SheetSide = "right" | "left" | "bottom";
export type SheetSize = "sm" | "md" | "lg" | "full";

/** Tells SheetHeader which edge the sheet is docked to and whether the close button is rendered. */
const SheetChromeContext = React.createContext<{ side: SheetSide; hideClose: boolean }>({
  side: "right",
  hideClose: false,
});

const sidePanelSizes: Record<SheetSize, string> = {
  sm: "max-w-[320px]",
  md: "max-w-[400px]",
  lg: "max-w-[480px]",
  full: "max-w-none",
};

const sidePanelEdges: Record<Exclude<SheetSide, "bottom">, string> = {
  right:
    "inset-y-0 right-0 border-l border-border data-[state=open]:animate-sheet-in-right data-[state=closed]:animate-sheet-out-right",
  left: "inset-y-0 left-0 border-r border-border data-[state=open]:animate-sheet-in-left data-[state=closed]:animate-sheet-out-left",
};

const bottomPanelClasses =
  "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl border-t border-border data-[state=open]:animate-sheet-in-bottom data-[state=closed]:animate-sheet-out-bottom";

export interface SheetContentProps
  extends Omit<React.ComponentProps<typeof DialogPrimitive.Content>, "className"> {
  /** Edge the sheet slides in from. Default "right". */
  side?: SheetSide;
  /** Width of left/right sheets: sm 320px · md 400px (default) · lg 480px · full. Ignored for bottom sheets. */
  size?: SheetSize;
  /** Hide the top-right close button. Esc and overlay clicks still close the sheet. */
  hideClose?: boolean;
  className?: string;
}

/**
 * Portalled edge sheet. Compose children from SheetHeader / SheetTitle /
 * SheetDescription / SheetBody / SheetFooter. Always render a SheetTitle; pass
 * `aria-describedby={undefined}` when you omit SheetDescription.
 */
export function SheetContent({
  side = "right",
  size = "md",
  hideClose = false,
  className,
  children,
  ...props
}: SheetContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={dialogOverlayVariants()} />
      <DialogPrimitive.Content
        className={cn(
          "glass-strong fixed z-50 flex flex-col text-fg focus-visible:outline-none",
          "pb-[env(safe-area-inset-bottom)]",
          side === "bottom"
            ? bottomPanelClasses
            : cn("h-dvh w-full", sidePanelEdges[side], sidePanelSizes[size]),
          className,
        )}
        {...props}
      >
        <SheetChromeContext.Provider value={{ side, hideClose }}>
          {side === "bottom" ? (
            <div aria-hidden="true" className="flex shrink-0 justify-center pt-2">
              <span className="block h-1 w-10 rounded-full bg-border-control" />
            </div>
          ) : null}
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
        </SheetChromeContext.Provider>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export type SheetHeaderProps = React.ComponentProps<"div">;

/** Title block at the top of a sheet. Reserves room for the close button unless hideClose is set. */
export function SheetHeader({ className, ...props }: SheetHeaderProps) {
  const { side, hideClose } = React.useContext(SheetChromeContext);
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col gap-1 px-5 pb-3",
        side === "bottom" ? "pt-3" : "pt-5",
        hideClose ? "pr-5" : "pr-16",
        className,
      )}
      {...props}
    />
  );
}

export type SheetTitleProps = React.ComponentProps<typeof DialogPrimitive.Title>;

/** Sheet heading (h2 from Radix, styled text-h3). Required for accessibility. */
export function SheetTitle({ className, ...props }: SheetTitleProps) {
  return <DialogPrimitive.Title className={cn("text-h3 text-fg", className)} {...props} />;
}

export type SheetDescriptionProps = React.ComponentProps<typeof DialogPrimitive.Description>;

/** Supporting sentence under the title. */
export function SheetDescription({ className, ...props }: SheetDescriptionProps) {
  return <DialogPrimitive.Description className={cn("text-body text-fg-secondary", className)} {...props} />;
}

export type SheetBodyProps = React.ComponentProps<"div">;

/** Scrollable main area between header and footer. */
export function SheetBody({ className, ...props }: SheetBodyProps) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4", className)} {...props} />;
}

export type SheetFooterProps = React.ComponentProps<"div">;

/** Footer action row separated by a top border. */
export function SheetFooter({ className, ...props }: SheetFooterProps) {
  return <div className={cn("flex shrink-0 gap-2 border-t border-border px-5 py-4", className)} {...props} />;
}
