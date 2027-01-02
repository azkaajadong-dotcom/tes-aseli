"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { ApiError, errorMessage } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import type { AccountDeletionImpactDto } from "@/lib/api/types";
import { useAppStore } from "@/lib/store/store";

/**
 * Settings > Account > Delete account.
 *
 * Two-step, irreversible flow:
 *  1. "Delete account" loads the impact (owned projects are deleted with the
 *     account; collaborative projects stay and the user is removed) and shows
 *     it with a password re-authentication field (plus a required checkbox
 *     acknowledging owned projects are deleted, when there are any).
 *  2. Confirming calls POST /api/auth/delete-account. On success the local
 *     session is cleared and the person lands on the home page.
 *
 * The password is always re-checked server-side; nothing is deleted on a
 * failed attempt and the dialog stays open with the error.
 */
export function DeleteAccountCard() {
  const t = useTranslations("App.Account.settings.deleteAccount");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [impact, setImpact] = useState<AccountDeletionImpactDto | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [password, setPassword] = useState("");
  const [acknowledge, setAcknowledge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the deletion impact when the person opens the confirm panel (an
  // event handler, not an effect, so no state is set synchronously in render).
  const openPanel = () => {
    setOpen(true);
    setLoadingImpact(true);
    setError(null);
    authApi
      .deletionImpact()
      .then((res) => setImpact(res.data))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setLoadingImpact(false));
  };

  const ownedCount = impact?.ownedCount ?? 0;
  const needsAck = ownedCount > 0;
  const canSubmit = password.length > 0 && (!needsAck || acknowledge) && !busy && !loadingImpact;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.deleteAccount({ password, ...(needsAck ? { confirmOwnedProjects: true } : {}) });
      // The account is gone: reset the store through signOut (clears the
      // session first, so any in-flight request that answers 401 does not
      // redirect to /sign-in), then leave the signed-in area. The backend
      // logout is idempotent and the cookies are already invalid.
      await useAppStore
        .getState()
        .signOut()
        .catch(() => undefined);
      useAppStore.setState((s) => {
        s.projects = [];
        s.details = {};
        s.discoveryViews = {};
      });
      toast.success(t("deletedToast"));
      router.replace("/");
    } catch (e: unknown) {
      if (e instanceof ApiError && e.status === 401) setError(t("wrongPassword"));
      else if (e instanceof ApiError && e.status === 409) setError(t("confirmRequired"));
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-h4 text-fg">{t("title")}</h2>
      <p className="text-small text-fg-secondary">{t("description")}</p>
      {!open ? (
        <Button variant="destructive" size="sm" data-testid="open-delete-account" onClick={openPanel}>
          {t("open")}
        </Button>
      ) : (
        <div className="space-y-4 rounded-md border border-danger-border bg-danger-soft p-4">
          {loadingImpact ? <p className="text-small text-fg-secondary">{t("loading")}</p> : null}
          {impact ? (
            <div className="space-y-2 text-small">
              <p className="font-semibold text-fg">
                {t("impactOwned", { count: ownedCount })}
              </p>
              {impact.ownedProjects.length ? (
                <ul className="list-disc pl-5 text-fg-secondary">
                  {impact.ownedProjects.map((p) => (
                    <li key={p.id}>{p.name}</li>
                  ))}
                </ul>
              ) : null}
              <p className="font-semibold text-fg">
                {t("impactCollaborative", { count: impact.collaborativeCount })}
              </p>
              {impact.collaborativeProjects.length ? (
                <ul className="list-disc pl-5 text-fg-secondary">
                  {impact.collaborativeProjects.map((p) => (
                    <li key={p.id}>{p.name}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <Alert tone="warning" icon={AlertTriangle} title={t("warningTitle")}>
            {t("warningBody")}
          </Alert>
          {error ? <Alert tone="danger" title={t("failedTitle")}>{error}</Alert> : null}
          <Field label={t("passwordLabel")} required>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="delete-account-password"
            />
          </Field>
          {needsAck ? (
            <label className="flex items-start gap-2 text-small text-fg">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={acknowledge}
                onChange={(e) => setAcknowledge(e.target.checked)}
                data-testid="delete-account-ack"
              />
              <span>{t("acknowledge", { count: ownedCount })}</span>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              loading={busy}
              disabled={!canSubmit}
              onClick={() => void submit()}
              data-testid="confirm-delete-account"
            >
              {t("confirm")}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => { setOpen(false); setPassword(""); setAcknowledge(false); setError(null); }}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
