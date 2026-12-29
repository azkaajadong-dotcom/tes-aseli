"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { AlertDialog as AlertDialogPrimitive } from "radix-ui";
import { Button } from "./button";
import { dialogContentVariants, dialogOverlayVariants } from "./dialog";

export interface ConfirmDialogProps {
  /** Controlled open state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Short question or action name, e.g. "Delete this decision?". */
  title: string;
  description?: React.ReactNode;
  /** Label of the confirming button — name the action ("Delete decision", not "OK"). */
  confirmLabel: string;
  /** Label of the cancel button. Default "Cancel". */
  cancelLabel?: string;
  /** "destructive" renders the confirm button in the danger style. Default "default". */
  tone?: "default" | "destructive";
  /**
   * Runs when the user confirms. Return a promise to show a loading state on the
   * confirm button: the dialog closes when it resolves and stays open if it rejects.
   */
  onConfirm: () => void | Promise<void>;
  /** Disables the confirm button (e.g. until a required confirmation input is valid). */
  confirmDisabled?: boolean;
  /** Extra content between the description and the actions, e.g. a "type the project name" input. */
  children?: React.ReactNode;
}

/**
 * Alert dialog for confirmations that need protected focus. Same visual shell as
 * Dialog (size sm). Cancel receives initial focus (Radix AlertDialog default),
 * Esc is ignored while a promise is pending, and clicking the overlay never closes it.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = "default",
  onConfirm,
  confirmDisabled = false,
  children,
}: ConfirmDialogProps) {
  const t = useTranslations("Ui");
  const [pending, setPending] = React.useState(false);

  async function handleConfirm() {
    if (pending) return;
    setPending(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (error) {
      // Keep the dialog open so the person can retry; the caller owns the error feedback.
      console.error("ConfirmDialog: onConfirm failed", error);
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={dialogOverlayVariants()} />
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <AlertDialogPrimitive.Content
            className={dialogContentVariants({ size: "sm" })}
            onEscapeKeyDown={(event) => {
              // Esc must not dismiss the dialog while the confirmed action is still running.
              if (pending) event.preventDefault();
            }}
          >
            <div className="flex flex-col gap-1 px-6 pt-6 pb-2">
              <AlertDialogPrimitive.Title className="text-h3 text-fg">{title}</AlertDialogPrimitive.Title>
              {description != null ? (
                <AlertDialogPrimitive.Description className="text-body text-fg-secondary">
                  {description}
                </AlertDialogPrimitive.Description>
              ) : null}
            </div>
            {children != null ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-2">{children}</div>
            ) : null}
            <div className="flex flex-col-reverse gap-2 px-6 pt-4 pb-6 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
              <AlertDialogPrimitive.Cancel asChild>
                <Button variant="secondary" disabled={pending}>
                  {cancelLabel ?? t("cancel")}
                </Button>
              </AlertDialogPrimitive.Cancel>
              <Button
                variant={tone === "destructive" ? "destructive" : "primary"}
                loading={pending}
                disabled={confirmDisabled}
                onClick={handleConfirm}
              >
                {confirmLabel}
              </Button>
            </div>
          </AlertDialogPrimitive.Content>
        </div>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}
