import Link from "next/link";
import { getAuthenticatedUser } from "@/lib/auth/session";

export default async function HomePage() {
  const { user } = await getAuthenticatedUser();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-4xl font-bold tracking-tight">KARSAVENA</h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-400">Every Idea Has a Flow.</p>
      <p className="max-w-xl text-center text-sm text-neutral-500 dark:text-neutral-400">
        AI-Powered Creative Evolution &amp; Innovation Platform. Traceable creative evolution: how an idea
        becomes a concept, a tested evaluation, and a blueprint — with every AI suggestion marked and every
        human decision attributed.
      </p>
      <div className="mt-2 flex gap-3">
        {user ? (
          <Link
            href="/projects"
            className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
          >
            Open my projects
          </Link>
        ) : (
          <>
            <Link
              href="/login"
              className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              Log in
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Create account
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
