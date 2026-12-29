"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store/store";
import { useHydrated } from "@/lib/store/hooks";
import { ApiError } from "@/lib/api/client";
import { authApi, ideasApi, projectsApi } from "@/lib/api/endpoints";

/**
 * Development/test helper (never linked from the product UI).
 *
 * Signs in (or registers) a dedicated backend test account through the BFF and
 * creates a starter project with an initial idea when the account has none.
 * Everything is real data stored in the backend (Supabase) — the old local-only
 * sample workspace is not used in the connected app.
 *
 * The "Preparing…" status text is what e2e/helpers.ts waits on — keep it identical in English.
 */

const TEST_EMAIL = "e2e@karsavena.test";
const TEST_PASSWORD = "e2e-password-123";
const TEST_NAME = "Test Maker";

export function SeedView() {
  const t = useTranslations("Seed");
  const router = useRouter();
  const hydrated = useHydrated();
  const bootstrapped = useAppStore((s) => s.bootstrapped);
  const session = useAppStore((s) => s.session);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Preparing…");
  const ran = useRef(false);

  useEffect(() => {
    if (!hydrated || !bootstrapped || ran.current) return;
    ran.current = true;
    void (async () => {
      try {
        // 1. Sign in with the dedicated test account, or register it once.
        if (!session) {
          try {
            await authApi.login({ email: TEST_EMAIL, password: TEST_PASSWORD });
          } catch (error) {
            if (!(error instanceof ApiError) || (error.status !== 401 && error.status !== 429)) throw error;
            await authApi.register({ email: TEST_EMAIL, password: TEST_PASSWORD, displayName: TEST_NAME });
            await authApi.login({ email: TEST_EMAIL, password: TEST_PASSWORD });
          }
          await useAppStore.getState().bootstrap();
        }

        // 2. Make sure the account has at least one starter project.
        const list = await projectsApi.list({ pageSize: 10, sort: "updated_at", order: "desc" });
        if (list.data.length === 0) {
          const created = await projectsApi.create({
            name: "Solar Dryer",
            description: "A low-cost solar dryer for home-based snack makers.",
          });
          await ideasApi.create(created.data.id, {
            title: "Solar Dryer",
            rawIdea: "A solar dryer that keeps snacks dry during the rainy season without electricity.",
            problemDescription: "Home-based snack makers lose stock to mould during the rainy season.",
            targetUsers: "Home-based snack makers in villages",
          });
        }
        await useAppStore.getState().loadProjects();
        setStatus(t("ready"));
        setReady(true);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Failed to prepare the test workspace");
      }
    })();
  }, [hydrated, bootstrapped, session, t]);

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-h2">{t("title")}</h1>
      <p className="mt-2 text-fg-secondary" data-testid="seed-status">
        {ready ? t("ready") : status}
      </p>
      <Link className="mt-4 inline-block text-brand underline" href="/dashboard">
        {t("goToDashboard")}
      </Link>
    </main>
  );
}
