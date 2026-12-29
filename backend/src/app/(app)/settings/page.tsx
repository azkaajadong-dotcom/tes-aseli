"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Field, Input } from "@/components/ui";
import { useSession } from "@/components/session-provider";
import { apiFetch, errorMessage } from "@/lib/ui/api";

export default function SettingsPage() {
  const { profile, user, setProfile } = useSession();
  const router = useRouter();
  // Keyed by profile identity so the form fields reset when the profile loads.
  return (
    <ProfileEditor
      key={`${profile?.id ?? "none"}-${profile?.updatedAt ?? ""}`}
      profile={profile}
      userEmail={user?.email ?? null}
      setProfile={setProfile}
      onLoggedOut={() => router.replace("/login")}
    />
  );
}

function ProfileEditor({
  profile,
  userEmail,
  setProfile,
  onLoggedOut,
}: {
  profile: { id: string; displayName: string; avatarUrl: string | null; createdAt: string; updatedAt: string } | null;
  userEmail: string | null;
  setProfile: (profile: { id: string; displayName: string; avatarUrl: string | null; createdAt: string; updatedAt: string }) => void;
  onLoggedOut: () => void;
}) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const body: Record<string, unknown> = {};
      if (displayName.trim() && displayName.trim() !== profile?.displayName) body.displayName = displayName.trim();
      const normalizedAvatar = avatarUrl.trim();
      if (normalizedAvatar !== (profile?.avatarUrl ?? "")) {
        body.avatarUrl = normalizedAvatar === "" ? null : normalizedAvatar;
      }
      if (Object.keys(body).length === 0) {
        setError("Nothing changed.");
        return;
      }
      const result = await apiFetch<{
        id: string;
        displayName: string;
        avatarUrl: string | null;
        createdAt: string;
        updatedAt: string;
      }>("/api/auth/profile", { method: "PATCH", body });
      setProfile(result.data);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await apiFetch<null>("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    onLoggedOut();
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          Signed in as {userEmail ?? "—"}. Your profile is visible to collaborators who share a project with you.
        </p>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="space-y-3 rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-950"
      >
        {error ? <Alert tone="error">{error}</Alert> : null}
        {saved ? <Alert tone="success">Profile saved.</Alert> : null}
        <Field label="Display name" htmlFor="display-name">
          <Input
            id="display-name"
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </Field>
        <Field label="Avatar URL (optional, http/https)" htmlFor="avatar-url">
          <Input
            id="avatar-url"
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://…"
          />
        </Field>
        <div className="flex items-center gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => void handleLogout()}>
            Log out
          </Button>
        </div>
      </form>

      <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">How KARSAVENA treats AI</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>AI output is always labelled as an AI suggestion and starts pending human review.</li>
          <li>Nothing is auto-approved; human decisions and evidence carry the deciding user and time.</li>
          <li>Missing project information is shown as missing — never filled with invented facts.</li>
          <li>History is append-only: analyses, evaluations, reviews, decisions and blueprints are immutable versions.</li>
        </ul>
      </div>
    </div>
  );
}
