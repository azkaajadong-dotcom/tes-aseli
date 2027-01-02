/**
 * KARSAVENA domain model.
 *
 * Principles encoded here:
 * - Every important artifact has a human-readable trace ID (REF-03, DEC-02…)
 *   so the evolution of an idea can be followed across modules.
 * - AI output is never stored as if it were human input: it carries
 *   `origin: "ai"` plus a review status, and is only "accepted" by a person.
 * - Evidence always declares its basis (measured / user feedback /
 *   AI assumption / estimate). Nothing in the model holds a fabricated score.
 * - Lineage relationships are derived from these stored references
 *   (see lineage.ts) — never invented for display.
 */

export type ID = string;
/** ISO 8601 timestamp. */
export type ISODate = string;

export type TintName = "sky" | "lavender" | "mint" | "peach" | "pink";

/* ------------------------------------------------------------------ */
/* People                                                              */
/* ------------------------------------------------------------------ */

export type AgeGroup = "under-13" | "13-17" | "18-plus";

export interface GuardianConsent {
  guardianName: string;
  /**
   * The guardian's e-mail address is only used to validate the sign-up form;
   * it is never stored (neither on the server nor in the profile).
   */
  guardianEmail?: string;
  /** When the guardian's affirmative consent was recorded server-side. */
  confirmedAt: ISODate;
}

export interface UserProfile {
  id: ID;
  name: string;
  handle: string;
  email?: string;
  bio?: string;
  location?: string;
  avatarTint: TintName;
  skills: string[];
  interests: string[];
  ageGroup?: AgeGroup;
  guardianConsent?: GuardianConsent;
  /** Sample personas used by the sample project / community preview. */
  isSample?: boolean;
  /** Collaborator discovery opt-in (off by default, always off for minors). */
  discoverable: boolean;
  createdAt: ISODate;
}

export type Role = "owner" | "admin" | "editor" | "viewer";

export interface Member {
  userId: ID;
  role: Role;
  joinedAt: ISODate;
  invitedBy?: ID;
}

export interface Invitation {
  id: ID;
  email: string;
  role: Exclude<Role, "owner">;
  invitedBy: ID;
  invitedAt: ISODate;
  status: "pending" | "revoked";
  message?: string;
}

/* ------------------------------------------------------------------ */
/* Provenance                                                          */
/* ------------------------------------------------------------------ */

/** Who produced a piece of content. */
export type Origin = "human" | "ai";

/** Review state of AI-produced content. Human content is always "accepted". */
export type ReviewStatus = "proposed" | "accepted" | "dismissed";

export interface Review {
  status: ReviewStatus;
  reviewedBy?: ID;
  reviewedAt?: ISODate;
}

/** Name of the AI provider that produced something. Only the offline demo exists today. */
export type AIProviderId = "demo" | "backend";

/* ------------------------------------------------------------------ */
/* Idea Intelligence                                                   */
/* ------------------------------------------------------------------ */

export interface IdeaFields {
  /** The user's original words — never rewritten by AI. */
  rawIdea: string;
  problem: string;
  targetUsers: string;
  expectedOutcome: string;
  limitations: string;
}

export interface IdeaVersion extends IdeaFields {
  id: ID;
  version: number;
  createdAt: ISODate;
  authorId: ID;
  /** Why this version was saved (e.g. "Applied suggestion IS-03"). */
  note?: string;
}

export type IdeaInsightKind =
  | "problem"
  | "target-user"
  | "goal"
  | "function"
  | "gap"
  | "suggestion";

/** One AI-produced insight in an analysis. Always a proposal until reviewed. */
export interface IdeaInsight {
  id: ID;
  traceId: string; // IS-01
  kind: IdeaInsightKind;
  title: string;
  detail: string;
  /** Short explanation of what in the user's input triggered this insight. */
  basis?: string;
  review: Review;
}

export interface IdeaDnaStrand {
  /** e.g. "Problem", "Audience", "Mechanism", "Value", "Context", "Constraint" */
  label: string;
  value: string;
  /** Where the value came from: the user's own field, or AI inference. */
  source: "user-input" | "ai-inference";
  /** Strength of signal in the user's text: helps spot gaps (not a quality score). */
  signal: "clear" | "partial" | "missing";
}

export interface IdeaAnalysis {
  id: ID;
  createdAt: ISODate;
  provider: AIProviderId;
  basedOnVersion: number;
  dna: IdeaDnaStrand[];
  insights: IdeaInsight[];
}

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

export type ReferenceCategory =
  | "product"
  | "research"
  | "nature"
  | "art-design"
  | "process"
  | "service"
  | "technology"
  | "culture"
  | "other";

/**
 * Permission states are separate for viewing and reuse. "unknown" is the
 * honest default: KARSAVENA never infers a license on the user's behalf.
 */
export type PermissionStatus = "unknown" | "allowed" | "conditional" | "not-allowed";

export interface ReferenceSource {
  name?: string; // publication / site / organisation
  url?: string;
  author?: string;
  publishedAt?: string; // free text, e.g. "2021" — as stated by the source
  accessedAt?: ISODate;
}

export interface ReferenceLicense {
  /** License text exactly as stated by the user, e.g. "CC BY 4.0". */
  label?: string;
  viewing: PermissionStatus;
  reuse: PermissionStatus;
  attributionRequired?: boolean;
  notes?: string;
  /** True only when a person confirmed the license against the source. */
  verifiedBy?: ID;
  verifiedAt?: ISODate;
}

export interface Reference {
  id: ID;
  traceId: string; // REF-01
  title: string;
  description: string;
  category: ReferenceCategory;
  /** Industry / domain the reference comes from (for cross-industry discovery). */
  domain: string;
  tags: string[];
  source: ReferenceSource;
  license: ReferenceLicense;
  origin: Origin;
  /** AI suggestions are search directions, not sources, until a person adds one. */
  review: Review;
  addedBy: ID;
  addedAt: ISODate;
  notes?: string;
  /** Reference board placement; undefined = not on the board. */
  board?: { x: number; y: number; cluster?: string };
}

export type ElementKind =
  | "form"
  | "function"
  | "mechanism"
  | "material"
  | "interaction"
  | "aesthetic"
  | "principle"
  | "business-model";

export interface ExtractedElement {
  id: ID;
  traceId: string; // EL-01
  referenceId: ID;
  name: string;
  kind: ElementKind;
  description: string;
  origin: Origin;
  review: Review;
  createdBy: ID;
  createdAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Innovation Studio                                                   */
/* ------------------------------------------------------------------ */

export type TransformationType =
  | "remix"
  | "what-if"
  | "cross-industry"
  | "combine"
  | "adapt"
  | "simplify"
  | "invert"
  | "scale";

export interface Transformation {
  id: ID;
  traceId: string; // TR-01
  type: TransformationType;
  title: string;
  /** What changed and why — the explanation shown in Decision Replay. */
  rationale: string;
  /** The "what if…" question or remix instruction, when there was one. */
  prompt?: string;
  inputElementIds: ID[];
  inputConceptId?: ID;
  outputConceptIds: ID[];
  origin: Origin;
  createdBy: ID;
  createdAt: ISODate;
}

export type ConceptStatus = "proposed" | "exploring" | "selected" | "parked" | "rejected";

export interface ConceptAttribute {
  label: string; // e.g. "Core mechanism", "Materials", "Cost driver"
  value: string;
}

export interface ConceptSnapshot {
  version: number;
  title: string;
  summary: string;
  attributes: ConceptAttribute[];
  savedAt: ISODate;
  savedBy: ID;
  note?: string;
}

export interface Concept {
  id: ID;
  traceId: string; // C-01
  title: string;
  summary: string;
  attributes: ConceptAttribute[];
  /** Branch lineage: the concept this one was derived from. */
  parentId?: ID;
  branch: string; // e.g. "main", "passive-cooling"
  version: number;
  history: ConceptSnapshot[];
  status: ConceptStatus;
  origin: Origin;
  review: Review;
  /** Transformation that produced this concept, if any. */
  transformationId?: ID;
  /** Visuals are conceptual previews, never presented as real prototypes. */
  previewNote?: string;
  votes: ID[]; // user ids
  createdBy: ID;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Decisions                                                           */
/* ------------------------------------------------------------------ */

export type DecisionOutcome = "selected" | "rejected" | "parked" | "approved" | "changed-direction";

export type EntityType =
  | "project"
  | "idea"
  | "insight"
  | "reference"
  | "element"
  | "transformation"
  | "concept"
  | "decision"
  | "test"
  | "evidence"
  | "evaluation"
  | "risk"
  | "outcome"
  | "blueprint"
  | "member";

export interface EntityRef {
  type: EntityType;
  id: ID;
}

/** Decisions are always made by a person and always carry a rationale. */
export interface Decision {
  id: ID;
  traceId: string; // DEC-01
  title: string;
  rationale: string;
  outcome: DecisionOutcome;
  subject: EntityRef;
  /** Other options that were on the table (usually concept ids). */
  alternativeIds: ID[];
  evidenceIds: ID[];
  decidedBy: ID;
  decidedAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Testing, evidence & evaluation                                       */
/* ------------------------------------------------------------------ */

/**
 * The basis of a piece of evidence. These four are always shown with
 * distinct labels and icons and are never blended together.
 */
export type EvidenceBasis = "measured" | "user-feedback" | "ai-assumption" | "estimate";

export type TestMethod =
  | "interview"
  | "survey"
  | "prototype-test"
  | "observation"
  | "experiment"
  | "desk-research";

export type TestStatus = "planned" | "running" | "completed" | "cancelled";

export interface TestPlan {
  id: ID;
  traceId: string; // T-01
  title: string;
  hypothesis: string;
  method: TestMethod;
  conceptId?: ID;
  successCriteria: string;
  status: TestStatus;
  participantsPlanned?: number;
  participantsActual?: number;
  startDate?: string; // yyyy-mm-dd
  endDate?: string;
  createdBy: ID;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface EvidenceMetric {
  name: string;
  value: number;
  unit?: string;
  sampleSize?: number;
}

export interface Evidence {
  id: ID;
  traceId: string; // EV-01
  basis: EvidenceBasis;
  title: string;
  summary: string;
  /** Verbatim quote for user feedback. */
  quote?: string;
  metric?: EvidenceMetric;
  stance: "supports" | "challenges" | "neutral";
  testId?: ID;
  conceptIds: ID[];
  collectedBy: ID;
  collectedAt: ISODate;
  /** Where it came from, e.g. "Interview #3", "Thermometer log". */
  sourceNote?: string;
  origin: Origin;
}

export type EvaluationCategory =
  | "feasibility"
  | "desirability"
  | "viability"
  | "impact"
  | "sustainability"
  | "ethics";

/** Qualitative only — no numeric scores. */
export type Assessment = "strong" | "promising" | "uncertain" | "weak" | "not-assessed";

export interface EvaluationEntry {
  id: ID;
  conceptId: ID;
  category: EvaluationCategory;
  assessment: Assessment;
  notes: string;
  basis: EvidenceBasis | "reasoning";
  evidenceIds: ID[];
  origin: Origin;
  review: Review;
  authorId: ID;
  createdAt: ISODate;
}

export type RiskLevel = "low" | "medium" | "high" | "unknown";

export interface Risk {
  id: ID;
  traceId: string; // R-01
  title: string;
  description: string;
  likelihood: RiskLevel;
  impact: RiskLevel;
  mitigation?: string;
  status: "open" | "mitigated" | "accepted";
  conceptId?: ID;
  origin: Origin;
  review: Review;
  createdBy: ID;
  createdAt: ISODate;
}

export interface Outcome {
  id: ID;
  traceId: string; // O-01
  title: string;
  description: string;
  conceptId?: ID;
  decisionId?: ID;
  evidenceIds: ID[];
  createdBy: ID;
  createdAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Blueprint                                                           */
/* ------------------------------------------------------------------ */

export type BlueprintSectionKey =
  | "description"
  | "problem"
  | "target-users"
  | "references"
  | "transformations"
  | "decisions"
  | "testing"
  | "impact"
  | "implementation"
  | "risks";

export interface BlueprintSection {
  key: BlueprintSectionKey;
  title: string;
  /** Narrative written (or accepted) by people. Live data tables are rendered separately. */
  content: string;
  status: "empty" | "draft" | "reviewed";
  lastEditedBy?: ID;
  updatedAt?: ISODate;
  /** An AI draft waiting for review — never merged without a click. */
  aiDraft?: { content: string; generatedAt: ISODate; provider: AIProviderId };
}

export interface BlueprintVersion {
  id: ID;
  version: number;
  label: string;
  createdAt: ISODate;
  createdBy: ID;
  sections: BlueprintSection[];
}

export interface Blueprint {
  title: string;
  sections: BlueprintSection[];
  versions: BlueprintVersion[];
  lastExportedAt?: ISODate;
}

/* ------------------------------------------------------------------ */
/* Collaboration                                                       */
/* ------------------------------------------------------------------ */

export type Actor =
  | { type: "human"; userId: ID }
  | { type: "ai"; provider: AIProviderId }
  | { type: "system" };

export interface ActivityEvent {
  id: ID;
  at: ISODate;
  actor: Actor;
  /** Past-tense verb: "created", "accepted", "decided", "commented"… */
  verb: string;
  entity: EntityRef & { label: string; traceId?: string };
  summary: string;
}

export interface Comment {
  id: ID;
  entity: EntityRef;
  authorId: ID;
  body: string;
  createdAt: ISODate;
  resolved?: boolean;
}

export type ProjectVisibility = "private" | "team" | "community";

export type TracePrefix = "IS" | "REF" | "EL" | "TR" | "C" | "DEC" | "T" | "EV" | "R" | "O";

export interface Project {
  id: ID;
  title: string;
  summary: string;
  tint: TintName;
  kind: "individual" | "team";
  visibility: ProjectVisibility;
  ownerId: ID;
  /** Seeded illustrative data. The UI must label it as sample content. */
  isSample: boolean;
  archived: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;

  members: Member[];
  invitations: Invitation[];

  idea: IdeaFields;
  ideaVersions: IdeaVersion[];
  analyses: IdeaAnalysis[];

  references: Reference[];
  elements: ExtractedElement[];
  transformations: Transformation[];
  concepts: Concept[];
  decisions: Decision[];

  tests: TestPlan[];
  evidence: Evidence[];
  evaluations: EvaluationEntry[];
  risks: Risk[];
  outcomes: Outcome[];

  blueprint: Blueprint;

  activity: ActivityEvent[];
  comments: Comment[];

  counters: Record<TracePrefix, number>;
}

/* ------------------------------------------------------------------ */
/* Community                                                           */
/* ------------------------------------------------------------------ */

export type FeedbackType = "question" | "suggestion" | "concern" | "encouragement";

export interface CommunityFeedback {
  id: ID;
  authorId: ID;
  type: FeedbackType;
  body: string;
  createdAt: ISODate;
  helpfulBy: ID[];
}

export type ReportReason = "spam" | "harassment" | "plagiarism" | "unsafe" | "privacy" | "other";

export interface CommunityReport {
  id: ID;
  reporterId: ID;
  reason: ReportReason;
  details?: string;
  createdAt: ISODate;
  status: "open" | "reviewed";
}

export interface CommunityEntry {
  id: ID;
  /** Set when a user shared one of their own projects. */
  projectId?: ID;
  title: string;
  summary: string;
  authorId: ID;
  tags: string[];
  lookingFor: ("feedback" | "collaborators" | "testers")[];
  /** Snapshot counts taken at share time (from real project data). */
  snapshot: { references: number; concepts: number; decisions: number; evidence: number; stageLabel: string };
  feedback: CommunityFeedback[];
  saves: ID[];
  reports: CommunityReport[];
  status: "published" | "hidden";
  isSample: boolean;
  createdAt: ISODate;
}

/* ------------------------------------------------------------------ */
/* Notifications & preferences                                         */
/* ------------------------------------------------------------------ */

export type NotificationType =
  | "comment"
  | "invitation"
  | "decision"
  | "feedback"
  | "ai"
  | "system"
  | "member";

export interface AppNotification {
  id: ID;
  type: NotificationType;
  title: string;
  body?: string;
  href?: string;
  projectId?: ID;
  createdAt: ISODate;
  read: boolean;
}

export interface Preferences {
  sidebarCollapsed: boolean;
  assistantOpen: boolean;
  aiAssistantEnabled: boolean;
  notifications: {
    comments: boolean;
    decisions: boolean;
    invitations: boolean;
    community: boolean;
    productUpdates: boolean;
  };
}

export interface Session {
  userId: ID;
  /** Server-backed Supabase session verified through GET /api/auth/me. */
  mode: "server";
  signedInAt: ISODate;
  onboardingComplete: boolean;
}
