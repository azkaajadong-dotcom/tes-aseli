/**
 * KARSAVENA application store (server-backed).
 *
 * The backend API is the source of truth. This Zustand store keeps an
 * in-memory cache of server data for the existing UI components and performs
 * every mutation through the typed API endpoints, then refreshes the affected
 * aggregate. It is NOT persisted to localStorage — a reload fetches fresh data
 * from the backend (through the BFF `/api/backend/*` proxy).
 *
 * Only non-sensitive UI preferences are stored on the device (see
 * `src/components/providers.tsx` → PreferencesSync).
 */
"use client";

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  DEFAULT_PREFERENCES,
  newId,
  nowIso,
  tintFor,
} from "./core";
import {
  analysesApi,
  assumptionsApi,
  assistantApi,
  authApi,
  blueprintsApi,
  commentsApi,
  conceptsApi,
  criteriaApi,
  evaluationsApi,
  evidenceApi,
  ideasApi,
  elementsApi,
  lineageApi,
  projectsApi,
  referencesApi,
} from "@/lib/api/endpoints";
import {
  activityFromDto,
  conceptFromDto,
  decisionFromDto,
  decisionOutcomeToBackend,
  elementFromDto,
  elementTypeFromKind,
  evidenceFromDto,
  evaluationTypeFromCategory,
  dataClassificationFromBasis,
  referenceCreateBody,
  referenceFromDto,
  sourceTypeFromCategory,
  toIsoDateOrNull,
  toOrigin,
} from "@/lib/api/adapters";
import { currentUserFromMe, fetchProjectAggregate, type ProjectDetails } from "@/lib/api/services";
import { errorMessage } from "@/lib/api/client";
import { createSampleCommunity, createSampleCommunityUsers } from "./seed";
import type {
  ActivitySummaryDto,
  AnalysisReviewDto,
  AnyAnalysisRunDto,
  AssumptionDto,
  AssistantQueryDto,
  BlueprintDto,
  CommentDto,
  ConceptDto,
  ContributorSummaryDto,
  DecisionDto,
  EvaluationCriterionDto,
  EvaluationDto,
  EvidenceRecordDto,
  ExtractedElementDto,
  IdeaDto,
  ProjectMemberDto,
  ProjectRole,
  ProjectWithRoleDto,
  ReferenceDto,
  ReferenceSuggestionDto,
} from "@/lib/api/types";
import type {
  AppNotification,
  BlueprintSectionKey,
  CommunityEntry,
  Concept,
  DecisionOutcome,
  EntityRef,
  EntityType,
  EvidenceBasis,
  EvaluationCategory,
  ID,
  IdeaFields,
  Preferences,
  Project,
  Role,
  Session,
  UserProfile,
} from "./types";
import type { Capability } from "./permissions";
import type { LineageEdge, LineageNode } from "./derive";

/** Frontend evidence form input (translated to backend columns in the store). */
export interface EvidenceInput {
  basis: EvidenceBasis;
  title: string;
  summary: string;
  quote?: string;
  metric?: { name: string; value: number; unit?: string; sampleSize?: number };
  stance: "supports" | "challenges" | "neutral";
  testId?: string;
  conceptIds?: ID[];
  sourceNote?: string;
}

export const STORAGE_KEY = "karsavena:v1";
/** UI preferences only (never business data). Old business data under `karsavena:v1` is left untouched. */
export const PREFERENCES_STORAGE_KEY = "karsavena:ui-prefs";
/** Device-local reference board layout (presentational only). */
export const BOARD_STORAGE_KEY = "karsavena:board-layout";

export interface AppState {
  /* session */
  session: Session | null;
  bootstrapped: boolean;
  currentUser: UserProfile | null;
  users: Record<ID, UserProfile>;

  /* server cache */
  projects: Project[];
  details: Record<ID, ProjectDetails>;
  roles: Record<ID, Role>;
  lineage: Record<ID, { nodes: LineageNode[]; edges: LineageEdge[]; truncated: boolean } | null>;
  contributors: Record<ID, ContributorSummaryDto[]>;
  activitySummaries: Record<ID, ActivitySummaryDto>;
  activeProjectId: ID | null;
  loadingProjectId: ID | null;
  projectError: string | null;
  /** Last mutation error per project (cleared on next success). */
  lastError: string | null;

  /* local UI state */
  preferences: Preferences;
  viewAsRole: { projectId: ID; role: Role } | null;
  /** Local demo community data (not connected to the server). */
  community: CommunityEntry[];
  notifications: AppNotification[];
  /** Device-local reference board layout: projectId → referenceId → position. */
  boardLayout: Record<ID, Record<ID, { x: number; y: number; cluster?: string }>>;

  /* actions */
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ requiresEmailConfirmation: boolean; sessionEstablished: boolean }>;
  signOut: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  /** Update device-only profile fields (age group, guardian consent, bio, skills, interests, discoverable) — never sent to the server. */
  updateLocalProfile: (patch: Partial<Pick<UserProfile, "ageGroup" | "guardianConsent" | "bio" | "location" | "skills" | "interests" | "discoverable">>) => void;

  loadProjects: () => Promise<void>;
  loadProject: (projectId: ID) => Promise<void>;
  refreshProject: (projectId: ID) => Promise<void>;
  createProject: (input: { title: string; summary: string; idea?: Partial<IdeaFields> }) => Promise<ID>;
  updateProject: (projectId: ID, patch: { title?: string; summary?: string }) => Promise<void>;
  setProjectArchived: (projectId: ID, archived: boolean) => Promise<void>;
  deleteProject: (projectId: ID) => Promise<void>;
  setActiveProject: (projectId: ID | null) => void;

  /* idea */
  saveIdea: (projectId: ID, fields: IdeaFields) => Promise<number>;
  runIdeaAnalysis: (projectId: ID, kind: "analysis" | "problem" | "dna") => Promise<void>;
  reviewAnalysis: (projectId: ID, analysisId: ID, decision: "accepted" | "rejected" | "revision_requested", rationale: string) => Promise<void>;
  applyInsightToIdea: (projectId: ID, field: "rawIdea" | "problem" | "targetUsers", text: string) => Promise<void>;

  /* references & elements */
  addReference: (projectId: ID, input: Parameters<typeof referenceCreateBody>[0] & { sourceSuggestionId?: string | null }) => Promise<ID>;
  updateReference: (projectId: ID, referenceId: ID, input: Parameters<typeof referenceCreateBody>[0]) => Promise<void>;
  decideReference: (projectId: ID, referenceId: ID, decision: "approve" | "reject") => Promise<void>;
  removeReference: (projectId: ID, referenceId: ID) => Promise<void>;
  discoverReferences: (projectId: ID, body: { ideaId?: string; searchKeywords?: string[]; industry?: string; desiredReferenceType?: string; instructions?: string; count?: number }) => Promise<void>;
  extractElements: (projectId: ID, referenceId: ID, body: { referenceText?: string; ideaId?: string }) => Promise<void>;
  addElement: (projectId: ID, input: { referenceId: ID; name: string; kind: Parameters<typeof elementTypeFromKind>[0]; description: string; rationale?: string }) => Promise<ID>;
  updateElement: (projectId: ID, elementId: ID, patch: { name?: string; kind?: Parameters<typeof elementTypeFromKind>[0]; description?: string }) => Promise<void>;
  reviewElement: (projectId: ID, elementId: ID, decision: "approved" | "rejected", rationale: string) => Promise<void>;
  removeElement: (projectId: ID, elementId: ID) => Promise<void>;
  proposeElementTransformation: (projectId: ID, elementId: ID, body: { ideaId?: string; instructions?: string }) => Promise<void>;

  /* studio */
  addConcept: (projectId: ID, input: { title: string; summary: string; differences?: string; benefits?: string; limitations?: string; nextSteps?: string; parentConceptId?: ID | null; status?: "draft" | "active" }) => Promise<ID>;
  updateConcept: (projectId: ID, conceptId: ID, patch: { title?: string; summary?: string; differences?: string | null; benefits?: string | null; limitations?: string | null; nextSteps?: string | null; status?: "draft" | "active" | "archived" }) => Promise<void>;
  reviewConcept: (projectId: ID, conceptId: ID, decision: "approved" | "rejected", rationale: string) => Promise<void>;
  branchConcept: (projectId: ID, conceptId: ID, branch: string) => Promise<ID>;
  generateConcepts: (projectId: ID, body: { instructions?: string; count?: number; elementIds?: string[]; dnaAnalysisId?: string; problemAnalysisId?: string }) => Promise<{ runId: string; conceptIds: ID[] }>;
  recordDecision: (projectId: ID, input: { title: string; rationale: string; outcome: DecisionOutcome; subject: EntityRef }) => Promise<{ id: ID }>;
  selectConcept: (projectId: ID, conceptId: ID, reason: string) => Promise<{ id: ID }>;

  /* evaluation, evidence, assumptions */
  addEvaluation: (projectId: ID, input: { conceptId?: ID; category: EvaluationCategory; assessment?: string; notes: string; basis: EvidenceBasis | "reasoning"; classification?: "user_provided" | "assumption"; title?: string }) => Promise<ID>;
  addEvidence: (projectId: ID, input: EvidenceInput) => Promise<ID>;
  updateEvidence: (projectId: ID, evidenceId: ID, patch: Partial<EvidenceInput>) => Promise<void>;
  decideEvidence: (projectId: ID, evidenceId: ID, decision: "verify" | "dispute" | "reset", note?: string) => Promise<void>;
  removeEvidence: (projectId: ID, evidenceId: ID) => Promise<void>;
  addAssumption: (projectId: ID, input: { statement: string; conceptId?: ID }) => Promise<ID>;
  validateAssumption: (projectId: ID, assumptionId: ID, status: AssumptionDto["status"], rationale?: string, evidenceId?: string | null) => Promise<void>;
  removeAssumption: (projectId: ID, assumptionId: ID) => Promise<void>;
  addCriterion: (projectId: ID, input: { name: string; description?: string; evaluationType?: EvaluationCriterionDto["evaluationType"] }) => Promise<ID>;
  removeCriterion: (projectId: ID, criterionId: ID) => Promise<void>;
  suggestEvaluations: (projectId: ID, conceptId: ID, instructions?: string) => Promise<void>;

  /* blueprint */
  generateBlueprint: (projectId: ID, body: { title?: string; ideaId?: string; conceptId?: string; includeNarrative?: boolean; sourceBlueprintId?: string }) => Promise<ID>;

  /* collaboration */
  addMember: (projectId: ID, userId: ID, role: Exclude<ProjectRole, "owner">) => Promise<void>;
  updateMemberRole: (projectId: ID, userId: ID, role: Exclude<ProjectRole, "owner">) => Promise<void>;
  removeMember: (projectId: ID, userId: ID) => Promise<void>;
  addComment: (projectId: ID, entity: EntityRef & { traceId?: string; label?: string }, body: string) => Promise<ID>;
  updateComment: (projectId: ID, commentId: ID, body: string) => Promise<void>;
  deleteComment: (projectId: ID, commentId: ID) => Promise<void>;
  askAssistant: (projectId: ID, question: string, ideaId?: string) => Promise<AssistantQueryDto>;

  /* lineage */
  loadLineage: (projectId: ID) => Promise<void>;

  /* local UI */
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  setNotificationPreference: (key: keyof Preferences["notifications"], value: boolean) => void;
  setViewAsRole: (value: { projectId: ID; role: Role } | null) => void;
  setBoardPosition: (projectId: ID, referenceId: ID, position: { x: number; y: number; cluster?: string } | undefined) => void;
  loadLocalPreferences: (prefs: Partial<Preferences>, boardLayout?: AppState["boardLayout"]) => void;
  clearLocalData: () => void;
  markNotificationRead: (notificationId: ID) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;

  /* Local demo community (NOT connected to the server — sample data only) */
  shareToCommunity: (projectId: ID, input: { summary: string; tags: string[]; lookingFor: CommunityEntry["lookingFor"] }) => ID;
  unshareEntry: (entryId: ID) => void;
  toggleSaveEntry: (entryId: ID) => void;
  addCommunityFeedback: (entryId: ID, input: { type: CommunityEntry["feedback"][number]["type"]; body: string }) => ID;
  toggleFeedbackHelpful: (entryId: ID, feedbackId: ID) => void;
  reportEntry: (entryId: ID, input: { reason: CommunityEntry["reports"][number]["reason"]; details?: string }) => void;
}

function minimalProject(dto: ProjectWithRoleDto): Project {
  return {
    id: dto.id,
    title: dto.name,
    summary: dto.description ?? "",
    tint: tintFor(dto.id),
    kind: "individual",
    visibility: "private",
    ownerId: dto.ownerId,
    isSample: false,
    archived: dto.status === "archived",
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    members: [],
    invitations: [],
    idea: { rawIdea: "", problem: "", targetUsers: "", expectedOutcome: "", limitations: "" },
    ideaVersions: [],
    analyses: [],
    references: [],
    elements: [],
    transformations: [],
    concepts: [],
    decisions: [],
    tests: [],
    evidence: [],
    evaluations: [],
    risks: [],
    outcomes: [],
    blueprint: { title: dto.name, sections: [], versions: [] },
    activity: [],
    comments: [],
    counters: { IS: 0, REF: 0, EL: 0, TR: 0, C: 0, DEC: 0, T: 0, EV: 0, R: 0, O: 0 },
  };
}

const initialState = {
  session: null as Session | null,
  bootstrapped: false,
  currentUser: null as UserProfile | null,
  users: createSampleCommunityUsers() as Record<ID, UserProfile>,
  projects: [] as Project[],
  details: {} as Record<ID, ProjectDetails>,
  roles: {} as Record<ID, Role>,
  lineage: {} as AppState["lineage"],
  contributors: {} as Record<ID, ContributorSummaryDto[]>,
  activitySummaries: {} as Record<ID, ActivitySummaryDto>,
  activeProjectId: null as ID | null,
  loadingProjectId: null as ID | null,
  projectError: null as string | null,
  lastError: null as string | null,
  preferences: DEFAULT_PREFERENCES,
  viewAsRole: null as { projectId: ID; role: Role } | null,
  community: createSampleCommunity() as CommunityEntry[],
  notifications: [] as AppNotification[],
  boardLayout: {} as AppState["boardLayout"],
};

/** Normalize an unknown error into a readable message and store it. */
function fail(set: (fn: (s: AppState) => void) => void, error: unknown): never {
  const message = errorMessage(error);
  set((s) => {
    s.lastError = message;
  });
  throw error instanceof Error ? error : new Error(message);
}

function upsertMembers(users: Record<ID, UserProfile>, members: ProjectMemberDto[]) {
  for (const m of members) {
    if (!users[m.userId]) {
      const name = m.profile?.displayName ?? "Member";
      users[m.userId] = {
        id: m.userId,
        name,
        handle: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "member",
        avatarTint: tintFor(m.userId),
        skills: [],
        interests: [],
        discoverable: false,
        createdAt: m.createdAt,
      };
    }
  }
}

function detailsRole(details: ProjectDetails | undefined, roles: Record<ID, Role>, projectId: ID): Role {
  return roles[projectId] ?? (details ? (details.role as Role) : "viewer");
}

export const useAppStore = create<AppState>()(
  immer((set, get) => ({
    ...initialState,

    /* ---------------- session ---------------- */

    bootstrap: async () => {
      // The BFF sets a non-sensitive hint cookie while a Supabase session may
      // exist. Without it there is nothing to verify — skip the /auth/me probe
      // (and the 401 it would log for anonymous visitors). Fall back to a
      // visible Supabase cookie so sessions created before the hint still work.
      const cookies = typeof document !== "undefined" ? document.cookie.split(";").map((c) => c.trim()) : [];
      const hasHint =
        cookies.includes("karsavena-session-hint=1") ||
        cookies.some((c) => /^sb-[^=]*-auth-token(?:\.[0-9]+)?=/.test(c));
      if (!hasHint) {
        set((s) => {
          s.session = null;
          s.currentUser = null;
          s.bootstrapped = true;
        });
        return;
      }
      try {
        const me = await authApi.me();
        const user = currentUserFromMe(me.data);
        set((s) => {
          s.currentUser = user;
          s.users[user.id] = user;
          s.session = { userId: user.id, mode: "server", signedInAt: new Date().toISOString(), onboardingComplete: true };
          s.bootstrapped = true;
        });
      } catch {
        set((s) => {
          s.session = null;
          s.currentUser = null;
          s.bootstrapped = true;
        });
      }
    },

    signIn: async (email, password) => {
      try {
        const res = await authApi.login({ email, password });
        const me = await authApi.me();
        const user = currentUserFromMe(me.data);
        set((s) => {
          s.currentUser = user;
          s.users[user.id] = user;
          s.session = {
            userId: user.id,
            mode: "server",
            signedInAt: new Date().toISOString(),
            onboardingComplete: true,
          };
          s.bootstrapped = true;
          s.lastError = null;
        });
        if (res.data.user.email && !sessionsMatch(get().session, res.data.user.id)) {
          // Defensive: the session is always verified through /auth/me.
        }
      } catch (error) {
        fail(set, error);
      }
    },

    signUp: async (email, password, displayName) => {
      try {
        const res = await authApi.register({ email, password, ...(displayName?.trim() ? { displayName: displayName.trim() } : {}) });
        if (res.data.sessionEstablished) {
          await get().bootstrap();
        }
        return {
          requiresEmailConfirmation: res.data.requiresEmailConfirmation,
          sessionEstablished: res.data.sessionEstablished,
        };
      } catch (error) {
        fail(set, error);
      }
    },

    signOut: async () => {
      try {
        await authApi.logout();
      } finally {
        set((s) => {
          Object.assign(s, initialState);
          s.users = createSampleCommunityUsers();
          s.community = createSampleCommunity();
          s.bootstrapped = true;
          s.preferences = get().preferences;
          s.boardLayout = get().boardLayout;
        });
      }
    },

    updateDisplayName: async (displayName) => {
      try {
        const res = await authApi.updateProfile({ displayName: displayName.trim() });
        set((s) => {
          if (s.currentUser) {
            s.currentUser.name = res.data.displayName;
            s.users[s.currentUser.id] = s.currentUser;
          }
        });
      } catch (error) {
        fail(set, error);
      }
    },

    updateLocalProfile: (patch) =>
      set((s) => {
        if (!s.currentUser) return;
        Object.assign(s.currentUser, patch);
        if (s.currentUser.ageGroup && s.currentUser.ageGroup !== "18-plus") s.currentUser.discoverable = false;
        s.users[s.currentUser.id] = s.currentUser;
      }),

    /* ---------------- projects ---------------- */

    loadProjects: async () => {
      try {
        const list = await projectsApi.list({ pageSize: 100, sort: "updated_at", order: "desc" });
        set((s) => {
          s.projects = list.data.map((dto) => {
            const existing = s.projects.find((p) => p.id === dto.id);
            const project = existing ?? minimalProject(dto);
            project.title = dto.name;
            project.summary = dto.description ?? "";
            project.archived = dto.status === "archived";
            project.ownerId = dto.ownerId;
            project.updatedAt = dto.updatedAt;
            project.createdAt = dto.createdAt;
            s.roles[dto.id] = dto.role as Role;
            return project;
          });
          if (s.activeProjectId && !s.projects.some((p) => p.id === s.activeProjectId)) {
            s.activeProjectId = s.projects[0]?.id ?? null;
          }
        });
      } catch (error) {
        if (!isAuthError(error)) fail(set, error);
      }
    },

    loadProject: async (projectId) => {
      set((s) => {
        s.loadingProjectId = projectId;
        s.projectError = null;
      });
      try {
        const aggregate = await fetchProjectAggregate(projectId);
        set((s) => {
          const index = s.projects.findIndex((p) => p.id === projectId);
          if (index >= 0) s.projects[index] = aggregate.project;
          else s.projects.push(aggregate.project);
          s.details[projectId] = aggregate.details;
          s.roles[projectId] = aggregate.details.role as Role;
          s.contributors[projectId] = aggregate.details.contributors;
          if (aggregate.details.activitySummary) s.activitySummaries[projectId] = aggregate.details.activitySummary;
          upsertMembers(s.users, aggregate.details.members);
          if (s.currentUser) s.users[s.currentUser.id] = s.currentUser;
          s.loadingProjectId = null;
          s.lastError = null;
        });
        // The workspace is also the active project for module shortcuts.
        set((s) => {
          s.activeProjectId = projectId;
        });
      } catch (error) {
        set((s) => {
          s.loadingProjectId = null;
          s.projectError = errorMessage(error);
        });
      }
    },

    refreshProject: async (projectId) => {
      try {
        const aggregate = await fetchProjectAggregate(projectId);
        set((s) => {
          const index = s.projects.findIndex((p) => p.id === projectId);
          if (index >= 0) s.projects[index] = aggregate.project;
          else s.projects.push(aggregate.project);
          s.details[projectId] = aggregate.details;
          s.roles[projectId] = aggregate.details.role as Role;
          s.contributors[projectId] = aggregate.details.contributors;
          if (aggregate.details.activitySummary) s.activitySummaries[projectId] = aggregate.details.activitySummary;
          upsertMembers(s.users, aggregate.details.members);
          if (s.currentUser) s.users[s.currentUser.id] = s.currentUser;
          s.lastError = null;
        });
      } catch (error) {
        if (!isAuthError(error)) {
          set((s) => {
            s.lastError = errorMessage(error);
          });
        }
      }
    },

    createProject: async (input) => {
      try {
        const res = await projectsApi.create({ name: input.title.trim(), description: input.summary.trim() || null });
        const projectId = res.data.id;
        const idea = input.idea;
        if (idea && (idea.rawIdea?.trim() || idea.problem?.trim() || idea.targetUsers?.trim())) {
          await ideasApi.create(projectId, {
            title: input.title.trim().slice(0, 200) || "Idea",
            rawIdea: (idea.rawIdea ?? "").trim() || input.title.trim(),
            problemDescription: idea.problem?.trim() || null,
            targetUsers: idea.targetUsers?.trim() || null,
          });
        }
        await get().refreshProject(projectId);
        set((s) => {
          s.activeProjectId = projectId;
        });
        return projectId;
      } catch (error) {
        fail(set, error);
      }
    },

    updateProject: async (projectId, patch) => {
      try {
        const body: { name?: string; description?: string | null } = {};
        if (patch.title !== undefined) body.name = patch.title.trim();
        if (patch.summary !== undefined) body.description = patch.summary.trim() || null;
        await projectsApi.update(projectId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    setProjectArchived: async (projectId, archived) => {
      try {
        await projectsApi.update(projectId, { status: archived ? "archived" : "active" });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    deleteProject: async (projectId) => {
      try {
        await projectsApi.remove(projectId);
        set((s) => {
          s.projects = s.projects.filter((p) => p.id !== projectId);
          delete s.details[projectId];
          delete s.roles[projectId];
          if (s.activeProjectId === projectId) s.activeProjectId = s.projects[0]?.id ?? null;
        });
      } catch (error) {
        fail(set, error);
      }
    },

    setActiveProject: (projectId) =>
      set((s) => {
        s.activeProjectId = projectId;
      }),

    /* ---------------- idea ---------------- */

    saveIdea: async (projectId, fields) => {
      try {
        const details = get().details[projectId];
        const ideaId = details?.ideaId ?? null;
        const body = {
          title: (get().projects.find((p) => p.id === projectId)?.title ?? "Idea").slice(0, 200),
          rawIdea: fields.rawIdea.trim(),
          problemDescription: fields.problem.trim() || null,
          targetUsers: fields.targetUsers.trim() || null,
        };
        if (ideaId) {
          const res = await ideasApi.update(ideaId, body);
          await get().refreshProject(projectId);
          return res.data.currentVersion;
        }
        const res = await ideasApi.create(projectId, { ...body, rawIdea: body.rawIdea || " " });
        await get().refreshProject(projectId);
        return res.data.currentVersion;
      } catch (error) {
        fail(set, error);
      }
    },

    runIdeaAnalysis: async (projectId, kind) => {
      try {
        const ideaId = get().details[projectId]?.ideaId;
        if (!ideaId) throw new Error("Write the idea first.");
        if (kind === "analysis") await analysesApi.run(ideaId, {});
        else if (kind === "problem") await analysesApi.problemIdentification(ideaId, {});
        else await analysesApi.dna(ideaId, {});
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    reviewAnalysis: async (projectId, analysisId, decision, rationale) => {
      try {
        await analysesApi.review(analysisId, { decision, rationale });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    applyInsightToIdea: async (projectId, field, text) => {
      try {
        const project = get().projects.find((p) => p.id === projectId);
        if (!project) return;
        const next: IdeaFields = { ...project.idea, [field]: text };
        await get().saveIdea(projectId, next);
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- references ---------------- */

    addReference: async (projectId, input) => {
      try {
        const body = referenceCreateBody(input);
        const res = await referencesApi.create(projectId, {
          ...body,
          ...(input.sourceSuggestionId ? { sourceSuggestionId: input.sourceSuggestionId } : {}),
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    updateReference: async (projectId, referenceId, input) => {
      try {
        const body = referenceCreateBody(input);
        await referencesApi.update(referenceId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    decideReference: async (projectId, referenceId, decision) => {
      try {
        await referencesApi.decide(referenceId, decision);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    removeReference: async (projectId, referenceId) => {
      try {
        await referencesApi.remove(referenceId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    discoverReferences: async (projectId, body) => {
      try {
        await referencesApi.discover(projectId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    extractElements: async (projectId, referenceId, body) => {
      try {
        await referencesApi.extract(referenceId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    addElement: async (projectId, input) => {
      try {
        const res = await elementsApi.create(input.referenceId, {
          label: input.name.trim(),
          elementType: elementTypeFromKind(input.kind),
          content: input.description.trim(),
          rationale: input.rationale?.trim() || null,
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    updateElement: async (projectId, elementId, patch) => {
      try {
        const body: { label?: string; elementType?: string; content?: string } = {};
        if (patch.name !== undefined) body.label = patch.name.trim();
        if (patch.kind !== undefined) body.elementType = elementTypeFromKind(patch.kind);
        if (patch.description !== undefined) body.content = patch.description.trim();
        await elementsApi.update(elementId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    reviewElement: async (projectId, elementId, decision, rationale) => {
      try {
        const element = get()
          .details[projectId]?.elementDtos.find((e) => e.id === elementId);
        if (!element || element.origin !== "ai_suggestion") return; // human content needs no approval
        await elementsApi.review(elementId, { decision, rationale });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    removeElement: async (projectId, elementId) => {
      try {
        await elementsApi.remove(elementId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    proposeElementTransformation: async (projectId, elementId, body) => {
      try {
        await elementsApi.proposeTransformation(elementId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- studio ---------------- */

    addConcept: async (projectId, input) => {
      try {
        const ideaId = get().details[projectId]?.ideaId;
        if (!ideaId) throw new Error("Write the idea first before adding concepts.");
        const res = await conceptsApi.create(ideaId, {
          title: input.title.trim(),
          description: input.summary.trim(),
          differences: input.differences?.trim() || null,
          benefits: input.benefits?.trim() || null,
          limitations: input.limitations?.trim() || null,
          nextSteps: input.nextSteps?.trim() || null,
          parentConceptId: input.parentConceptId ?? null,
          ...(input.status ? { status: input.status } : {}),
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    updateConcept: async (projectId, conceptId, patch) => {
      try {
        const body: Record<string, unknown> = {};
        if (patch.title !== undefined) body.title = patch.title.trim();
        if (patch.summary !== undefined) body.description = patch.summary.trim();
        if (patch.differences !== undefined) body.differences = patch.differences?.trim() || null;
        if (patch.benefits !== undefined) body.benefits = patch.benefits?.trim() || null;
        if (patch.limitations !== undefined) body.limitations = patch.limitations?.trim() || null;
        if (patch.nextSteps !== undefined) body.nextSteps = patch.nextSteps?.trim() || null;
        if (patch.status !== undefined) body.status = patch.status;
        await conceptsApi.update(conceptId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    reviewConcept: async (projectId, conceptId, decision, rationale) => {
      try {
        const concept = get().details[projectId]?.conceptDtos.find((c) => c.id === conceptId);
        if (!concept || concept.origin !== "ai_suggestion") return;
        await conceptsApi.review(conceptId, { decision, rationale });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    branchConcept: async (projectId, conceptId, branch) => {
      try {
        const source = get().details[projectId]?.conceptDtos.find((c) => c.id === conceptId);
        if (!source) throw new Error("Concept not found.");
        const res = await conceptsApi.createBranch(conceptId, {
          newConcept: {
            title: `${source.title} (${branch})`.slice(0, 200),
            description: source.description,
            differences: source.differences,
            benefits: source.benefits,
            limitations: source.limitations,
            nextSteps: source.nextSteps,
          },
          branchReason: branch.slice(0, 3000),
        });
        await get().refreshProject(projectId);
        return res.data.targetConceptId;
      } catch (error) {
        fail(set, error);
      }
    },

    generateConcepts: async (projectId, body) => {
      try {
        const ideaId = get().details[projectId]?.ideaId;
        if (!ideaId) throw new Error("Write the idea first.");
        const instructions = [body.instructions?.trim(), "Generate alternative concepts as proposals for human review."].filter(Boolean).join(" ");
        const res = await conceptsApi.generate(ideaId, {
          instructions,
          count: body.count ?? 3,
          ...(body.elementIds?.length ? { elementIds: body.elementIds } : {}),
          ...(body.dnaAnalysisId ? { dnaAnalysisId: body.dnaAnalysisId } : {}),
          ...(body.problemAnalysisId ? { problemAnalysisId: body.problemAnalysisId } : {}),
        });
        await get().refreshProject(projectId);
        return { runId: res.data.runId, conceptIds: res.data.concepts.map((c) => c.id) };
      } catch (error) {
        fail(set, error);
      }
    },

    recordDecision: async (projectId, input) => {
      try {
        if (input.subject.type !== "concept") {
          throw new Error("Decisions can only be recorded on a concept.");
        }
        const outcome = decisionOutcomeToBackend(input.outcome);
        const res = await conceptsApi.createDecision(input.subject.id, {
          title: input.title.trim(),
          rationale: input.rationale.trim(),
          outcome,
        });
        await get().refreshProject(projectId);
        return { id: res.data.id };
      } catch (error) {
        fail(set, error);
      }
    },

    selectConcept: async (projectId, conceptId, reason) => {
      try {
        await conceptsApi.select(conceptId, reason.trim());
        await get().refreshProject(projectId);
        const decision = get()
          .details[projectId]?.decisionDtos.find((d) => d.conceptId === conceptId && d.outcome === "selected");
        return { id: decision?.id ?? conceptId };
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- evaluation, evidence, assumptions ---------------- */

    addEvaluation: async (projectId, input) => {
      try {
        // The backend stores title, content, evaluationType and dataClassification (no qualitative
        // assessment/basis columns). The qualitative assessment and basis chosen by the person are
        // kept as readable tokens at the start of the title: "<assessment> · <category> · <basis>".
        const tokens = [input.assessment?.trim(), input.category, input.basis].filter(Boolean).join(" · ");
        const title = (input.title?.trim() || tokens || `${input.category} assessment`).slice(0, 200);
        const res = await evaluationsApi.create(projectId, {
          title,
          content: input.notes.trim(),
          evaluationType: evaluationTypeFromCategory(input.category),
          dataClassification: input.classification ?? dataClassificationFromBasis(input.basis),
          conceptId: input.conceptId ?? null,
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    addEvidence: async (projectId, input) => {
      try {
        const body = evidenceBodyFromInput(input);
        const res = await evidenceApi.create(projectId, {
          title: body.title,
          description: body.description,
          provenance: body.provenance,
          evidenceType: body.evidenceType,
          stance: body.stance,
          ...(input.conceptIds?.[0] ? { conceptId: input.conceptIds[0] } : {}),
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    updateEvidence: async (projectId, evidenceId, patch) => {
      try {
        const body: Record<string, unknown> = {};
        if (patch.title !== undefined) body.title = patch.title.trim();
        if (patch.summary !== undefined) body.description = evidenceDescriptionFromInput(patch).description;
        if (patch.basis !== undefined || patch.sourceNote !== undefined) body.provenance = evidenceProvenanceFromInput(patch);
        if (patch.basis !== undefined) body.evidenceType = evidenceTypeFromBasis(patch.basis);
        if (patch.stance !== undefined) body.stance = evidenceStanceToBackend(patch.stance);
        await evidenceApi.update(evidenceId, body);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    decideEvidence: async (projectId, evidenceId, decision, note) => {
      try {
        await evidenceApi.decide(evidenceId, { decision, ...(note?.trim() ? { note: note.trim() } : {}) });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    removeEvidence: async (projectId, evidenceId) => {
      try {
        await evidenceApi.remove(evidenceId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    addAssumption: async (projectId, input) => {
      try {
        const res = await assumptionsApi.create(projectId, {
          statement: input.statement.trim(),
          ...(input.conceptId ? { conceptId: input.conceptId } : {}),
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    validateAssumption: async (projectId, assumptionId, status, rationale, evidenceId) => {
      try {
        await assumptionsApi.validate(assumptionId, {
          status,
          ...(rationale?.trim() ? { rationale: rationale.trim() } : {}),
          ...(evidenceId !== undefined ? { evidenceId } : {}),
        });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    removeAssumption: async (projectId, assumptionId) => {
      try {
        await assumptionsApi.remove(assumptionId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    addCriterion: async (projectId, input) => {
      try {
        const res = await criteriaApi.create(projectId, {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          evaluationType: input.evaluationType ?? null,
        });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    removeCriterion: async (projectId, criterionId) => {
      try {
        await criteriaApi.remove(criterionId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    suggestEvaluations: async (projectId, conceptId, instructions) => {
      try {
        await conceptsApi.suggestEvaluations(conceptId, instructions?.trim() ? { instructions: instructions.trim() } : {});
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- blueprint ---------------- */

    generateBlueprint: async (projectId, body) => {
      try {
        const res = await blueprintsApi.generate(projectId, body);
        await get().refreshProject(projectId);
        return res.data.blueprint.id;
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- collaboration ---------------- */

    addMember: async (projectId, userId, role) => {
      try {
        await projectsApi.addMember(projectId, { userId: userId.trim(), role });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    updateMemberRole: async (projectId, userId, role) => {
      try {
        await projectsApi.updateMemberRole(projectId, userId, role);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    removeMember: async (projectId, userId) => {
      try {
        await projectsApi.removeMember(projectId, userId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    addComment: async (projectId, entity, body) => {
      try {
        const target = entityTypeToCommentTargetSafe(entity.type);
        if (!target) throw new Error("Comments are not supported on this item.");
        const res = await commentsApi.create(projectId, { targetType: target, targetId: entity.id, body: body.trim() });
        await get().refreshProject(projectId);
        return res.data.id;
      } catch (error) {
        fail(set, error);
      }
    },

    updateComment: async (projectId, commentId, body) => {
      try {
        await commentsApi.update(commentId, { body: body.trim() });
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    deleteComment: async (projectId, commentId) => {
      try {
        await commentsApi.remove(commentId);
        await get().refreshProject(projectId);
      } catch (error) {
        fail(set, error);
      }
    },

    askAssistant: async (projectId, question, ideaId) => {
      try {
        const res = await assistantApi.ask(projectId, { question: question.trim(), ...(ideaId ? { ideaId } : {}) });
        await get().refreshProject(projectId);
        return res.data.query;
      } catch (error) {
        fail(set, error);
      }
    },

    /* ---------------- lineage ---------------- */

    loadLineage: async (projectId) => {
      try {
        const res = await lineageApi.graph(projectId, { limit: 500 });
        const nodes: LineageNode[] = res.data.nodes.map((n) => ({
          id: n.id,
          kind: lineageKindOf(n.nodeType),
          entityId: n.refId ?? n.id,
          traceId: n.refId ?? undefined,
          label: n.label,
          subtitle: n.nodeType.toLowerCase().replace(/_/g, " "),
          origin: n.origin === "ai_suggestion" ? "ai" : "human",
          status: n.approvalStatus,
          alternative: n.approvalStatus === "rejected",
          createdAt: n.createdAt,
          by: n.actorId ?? undefined,
        }));
        const edges: LineageEdge[] = res.data.edges.map((e) => ({
          id: e.id,
          source: e.sourceNodeId,
          target: e.targetNodeId,
          kind: lineageEdgeKindOf(e.edgeType),
          label: e.label ?? e.edgeType.toLowerCase().replace(/_/g, " "),
        }));
        set((s) => {
          s.lineage[projectId] = { nodes, edges, truncated: res.data.truncated };
        });
      } catch (error) {
        if (!isAuthError(error)) {
          set((s) => {
            s.lineage[projectId] = { nodes: [], edges: [], truncated: false };
            s.lastError = errorMessage(error);
          });
        }
      }
    },

    /* ---------------- local UI ---------------- */

    setPreference: (key, value) =>
      set((s) => {
        s.preferences[key] = value;
      }),
    setNotificationPreference: (key, value) =>
      set((s) => {
        s.preferences.notifications[key] = value;
      }),
    setViewAsRole: (value) =>
      set((s) => {
        s.viewAsRole = value;
      }),
    setBoardPosition: (projectId, referenceId, position) =>
      set((s) => {
        const layout = s.boardLayout[projectId] ?? {};
        if (position) layout[referenceId] = position;
        else delete layout[referenceId];
        s.boardLayout[projectId] = layout;
      }),
    loadLocalPreferences: (prefs, boardLayout) =>
      set((s) => {
        s.preferences = {
          ...DEFAULT_PREFERENCES,
          ...prefs,
          notifications: { ...DEFAULT_PREFERENCES.notifications, ...prefs.notifications },
        };
        if (boardLayout) s.boardLayout = boardLayout;
      }),
    clearLocalData: () =>
      set((s) => {
        s.preferences = DEFAULT_PREFERENCES;
        s.boardLayout = {};
        s.community = createSampleCommunity();
        s.notifications = [];
        s.viewAsRole = null;
      }),
    markNotificationRead: (notificationId) =>
      set((s) => {
        const n = s.notifications.find((x) => x.id === notificationId);
        if (n) n.read = true;
      }),
    markAllNotificationsRead: () =>
      set((s) => {
        for (const n of s.notifications) n.read = true;
      }),
    clearNotifications: () =>
      set((s) => {
        s.notifications = [];
      }),

    /* Local demo community — stored on this device only, never synced to the server. */
    shareToCommunity: (projectId, input) => {
      let id = "";
      set((s) => {
        const project = s.projects.find((p) => p.id === projectId);
        if (!project) return;
        const existing = s.community.find((c) => c.projectId === projectId);
        const snapshot = {
          references: project.references.filter((r) => r.review.status !== "dismissed").length,
          concepts: project.concepts.filter((c) => c.status !== "rejected").length,
          decisions: project.decisions.length,
          evidence: project.evidence.length,
          stageLabel: project.blueprint.sections.some((x) => x.content.trim()) ? "Blueprint in progress" : "In development",
        };
        if (existing) {
          id = existing.id;
          Object.assign(existing, { summary: input.summary, tags: input.tags, lookingFor: input.lookingFor, snapshot, status: "published" as const });
        } else {
          id = newId();
          s.community.unshift({
            id,
            projectId,
            title: project.title,
            summary: input.summary.trim(),
            authorId: s.currentUser?.id ?? "",
            tags: input.tags,
            lookingFor: input.lookingFor,
            snapshot,
            feedback: [],
            saves: [],
            reports: [],
            status: "published",
            isSample: false,
            createdAt: nowIso(),
          });
        }
      });
      return id;
    },
    unshareEntry: (entryId) =>
      set((s) => {
        const entry = s.community.find((c) => c.id === entryId);
        if (entry && entry.authorId === s.currentUser?.id) entry.status = "hidden";
      }),
    toggleSaveEntry: (entryId) =>
      set((s) => {
        const entry = s.community.find((c) => c.id === entryId);
        const uid = s.currentUser?.id;
        if (!entry || !uid) return;
        entry.saves = entry.saves.includes(uid) ? entry.saves.filter((x) => x !== uid) : [...entry.saves, uid];
      }),
    addCommunityFeedback: (entryId, input) => {
      let id = "";
      set((s) => {
        const entry = s.community.find((c) => c.id === entryId);
        if (!entry || !input.body.trim()) return;
        id = newId();
        entry.feedback.push({ id, authorId: s.currentUser?.id ?? "", type: input.type, body: input.body.trim(), createdAt: nowIso(), helpfulBy: [] });
      });
      return id;
    },
    toggleFeedbackHelpful: (entryId, feedbackId) =>
      set((s) => {
        const fb = s.community.find((c) => c.id === entryId)?.feedback.find((f) => f.id === feedbackId);
        const uid = s.currentUser?.id;
        if (!fb || !uid) return;
        fb.helpfulBy = fb.helpfulBy.includes(uid) ? fb.helpfulBy.filter((x) => x !== uid) : [...fb.helpfulBy, uid];
      }),
    reportEntry: (entryId, input) =>
      set((s) => {
        const entry = s.community.find((c) => c.id === entryId);
        if (entry) entry.reports.push({ id: newId(), reporterId: s.currentUser?.id ?? "", reason: input.reason, details: input.details?.trim() || undefined, createdAt: nowIso(), status: "open" });
      }),
  })),
);

function isAuthError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "status" in error && (error as { status?: number }).status === 401;
}

function sessionsMatch(session: Session | null, userId: string): boolean {
  return Boolean(session && session.userId === userId);
}

function entityTypeToCommentTargetSafe(type: EntityType): "project" | "idea" | "reference" | "extracted_element" | "concept" | "evaluation" | "evidence" | "blueprint" | null {
  switch (type) {
    case "project":
    case "idea":
    case "reference":
    case "concept":
    case "evaluation":
    case "evidence":
    case "blueprint":
      return type;
    case "element":
      return "extracted_element";
    default:
      return null;
  }
}

function evidenceTypeFromBasis(basis: EvidenceBasis): EvidenceRecordDto["evidenceType"] {
  switch (basis) {
    case "measured":
      return "measurement";
    case "user-feedback":
      return "user_test";
    case "ai-assumption":
      return "other";
    default:
      return "observation";
  }
}

function evidenceStanceToBackend(stance: "supports" | "challenges" | "neutral"): EvidenceRecordDto["stance"] {
  return stance === "supports" ? "supports" : stance === "challenges" ? "contradicts" : "unclear";
}

function evidenceProvenanceFromInput(input: Partial<EvidenceInput>): string {
  const parts: string[] = [input.basis ?? "estimate"];
  if (input.sourceNote?.trim()) parts.push(input.sourceNote.trim());
  return parts.join(" · ").slice(0, 2000);
}

function evidenceDescriptionFromInput(input: Partial<EvidenceInput>): { description: string } {
  const lines: string[] = [input.summary?.trim() ?? ""];
  if (input.quote?.trim()) lines.push(`Quote: "${input.quote.trim()}"`);
  if (input.metric) {
    const { name, value, unit, sampleSize } = input.metric;
    lines.push(`${name}: ${value}${unit ? ` ${unit}` : ""}${sampleSize ? ` (n = ${sampleSize})` : ""}`);
  }
  return { description: lines.filter(Boolean).join("\n").slice(0, 5000) };
}

function evidenceBodyFromInput(input: EvidenceInput): { title: string; description: string; provenance: string; evidenceType: EvidenceRecordDto["evidenceType"]; stance: EvidenceRecordDto["stance"] } {
  return {
    title: input.title.trim().slice(0, 200),
    description: evidenceDescriptionFromInput(input).description || input.title.trim(),
    provenance: evidenceProvenanceFromInput(input),
    evidenceType: evidenceTypeFromBasis(input.basis),
    stance: evidenceStanceToBackend(input.stance),
  };
}

function lineageKindOf(nodeType: string): import("./derive").LineageNodeKind {
  switch (nodeType) {
    case "REFERENCE":
      return "source";
    case "EXTRACTED_ELEMENT":
      return "element";
    case "TRANSFORMATION":
      return "transformation";
    case "CONCEPT":
      return "concept";
    case "DECISION":
      return "decision";
    case "EVIDENCE":
      return "evidence";
    case "OUTCOME":
      return "outcome";
    case "EVALUATION":
      return "evaluation";
    case "ANALYSIS":
    case "RAW_IDEA":
      return "analysis";
    default:
      return "source";
  }
}

function lineageEdgeKindOf(edgeType: string): import("./derive").LineageEdgeKind {
  switch (edgeType) {
    case "EXTRACTED_FROM":
      return "extracted-from";
    case "TRANSFORMED_INTO":
      return "input-to";
    case "INSPIRED_BY":
      return "branched-from";
    case "SELECTED_AS":
      return "decided";
    case "VALIDATED_BY":
      return "about";
    case "CONTRIBUTED_TO":
      return "contributed";
    case "DERIVED_FROM":
    default:
      return "remixed-from";
  }
}

export type { Capability, ProjectDetails, AnalysisReviewDto, AnyAnalysisRunDto, AssumptionDto, AssistantQueryDto, BlueprintDto, CommentDto, ConceptDto, ContributorSummaryDto, DecisionDto, EvaluationCriterionDto, EvaluationDto, EvidenceRecordDto, ExtractedElementDto, IdeaDto, ProjectMemberDto, ProjectRole, ReferenceDto, ReferenceSuggestionDto };
