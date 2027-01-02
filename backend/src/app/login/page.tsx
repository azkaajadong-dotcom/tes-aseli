"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, Field, Input } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/ui/api";
import { useSession } from "@/components/session-provider";
import { safeNextPath } from "@/lib/auth/safe-next";

type Mode = "login" | "register";


function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh, user } = useSession();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Only same-origin relative paths ("/projects/...") are accepted so a crafted
  // ?next= cannot redirect to another origin: protocol-relative ("//host"),
  // backslash ("/\\host"), control characters and absolute URLs fall back to
  // /projects. Auth routes are rejected to avoid a redirect loop.
  const next = safeNextPath(searchParams.get("next"));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "login") {
        await apiFetch<{ user: unknown }>("/api/auth/login", {
          method: "POST",
          body: { email, password },
        });
        await refresh();
        router.replace(next);
      } else {
        const result = await apiFetch<{
          requiresEmailConfirmation: boolean;
          sessionEstablished: boolean;
        }>("/api/auth/register", {
          method: "POST",
          body: { email, password, ...(displayName.trim() ? { displayName: displayName.trim() } : {}) },
        });
        if (result.data.sessionEstablished) {
          await refresh();
          router.replace(next);
        } else {
          setNotice("Check your email to confirm your account, then log in.");
          setMode("login");
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-sm space-y-5 rounded-lg border border-neutral-200 bg-white p-6 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">KARSAVENA</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Every Idea Has a Flow.</p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={mode === "login" ? "primary" : "secondary"}
            onClick={() => setMode("login")}
          >
            Log in
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "register" ? "primary" : "secondary"}
            onClick={() => setMode("register")}
          >
            Create account
          </Button>
        </div>
        {error ? <Alert tone="error">{error}</Alert> : null}
        {notice ? <Alert tone="info">{notice}</Alert> : null}
        {user && !error ? <Alert tone="success">You are logged in — you can continue to your projects.</Alert> : null}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === "register" ? (
            <Field label="Display name" htmlFor="displayName">
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={100}
                autoComplete="name"
              />
            </Field>
          ) : null}
          <Field label="Email" htmlFor="email">
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </Field>
          <Field label="Password" htmlFor="password" hint={mode === "register" ? "At least 8 characters." : undefined}>
            <Input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </Field>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
          </Button>
        </form>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center p-6 text-sm text-neutral-500">
          Loading…
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
