import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SeedView } from "./seed-view";

export const metadata: Metadata = { title: "Test seed", robots: { index: false } };

/**
 * Test helper — disabled unless `KARSAVENA_ENABLE_DEV_SEED=1` is set on the
 * server. It signs in (or registers) a known test account, so it must never be
 * reachable on a production deployment by default.
 */
export default function Page() {
  if (process.env.KARSAVENA_ENABLE_DEV_SEED !== "1") notFound();
  return <SeedView />;
}
