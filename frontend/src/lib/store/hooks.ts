"use client";

import { useShallow } from "zustand/react/shallow";
import { can, type Capability } from "./permissions";
import { useAppStore } from "./store";
import type { ID, Project, Role } from "./types";

/**
 * Read hooks. Mutations: select the action directly, e.g.
 *   const addReference = useAppStore((s) => s.addReference);
 * Actions are stable references and never cause re-renders.
 */

/** True once the session bootstrap (GET /api/auth/me) finished. */
export function useBootstrapped() {
  return useAppStore((s) => s.bootstrapped);
}

/** Backwards-compatible alias: ready = session bootstrap finished. */
export function useHydrated() {
  return useAppStore((s) => s.bootstrapped);
}

export function useSession() {
  return useAppStore((s) => s.session);
}

export function useCurrentUser() {
  return useAppStore((s) => s.currentUser);
}

export function useUser(userId: ID | undefined) {
  return useAppStore((s) => (userId ? s.users[userId] : undefined));
}

export function useUsers() {
  return useAppStore((s) => s.users);
}

export function useProjects(options: { includeArchived?: boolean } = {}) {
  const { includeArchived = false } = options;
  return useAppStore(useShallow((s) => s.projects.filter((p) => includeArchived || !p.archived)));
}

export function useProject(projectId: ID | undefined): Project | undefined {
  return useAppStore((s) => (projectId ? s.projects.find((p) => p.id === projectId) : undefined));
}

export function useProjectDetails(projectId: ID | undefined) {
  return useAppStore((s) => (projectId ? s.details[projectId] : undefined));
}

export function useActiveProject(): Project | undefined {
  return useAppStore((s) => s.projects.find((p) => p.id === s.activeProjectId) ?? s.projects.find((p) => !p.archived));
}

/** The current user's role in a project, honoring the "view as role" permission preview. */
export function useProjectRole(projectId: ID | undefined): { role: Role | null; previewing: boolean } {
  return useAppStore(
    useShallow((s) => {
      const project = projectId ? s.projects.find((p) => p.id === projectId) : undefined;
      const actual = project?.members.find((m) => m.userId === s.session?.userId)?.role ?? (projectId ? s.roles[projectId] : null) ?? null;
      if (s.viewAsRole && s.viewAsRole.projectId === projectId && actual) {
        return { role: s.viewAsRole.role, previewing: true };
      }
      return { role: actual, previewing: false };
    }),
  );
}

export function useCan(projectId: ID | undefined, capability: Capability) {
  const { role } = useProjectRole(projectId);
  return can(role, capability);
}

export function useUnreadNotificationCount() {
  return useAppStore((s) => s.notifications.filter((n) => !n.read).length);
}

export function usePreferences() {
  return useAppStore((s) => s.preferences);
}

/** Loading state for a project aggregate. */
export function useProjectLoading(projectId: ID | undefined) {
  return useAppStore((s) => Boolean(projectId && s.loadingProjectId === projectId));
}

/** Error message from the last aggregate load (if any). */
export function useProjectError(projectId: ID | undefined) {
  return useAppStore((s) => (projectId ? s.projectError : null));
}

/** The authenticated user's role as a plain string (convenience). */
export function useRole(projectId: ID | undefined): Role | null {
  return useProjectRole(projectId).role;
}
