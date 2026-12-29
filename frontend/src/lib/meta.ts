import {
  Archive,
  BadgeCheck,
  Ban,
  BookOpen,
  Boxes,
  Briefcase,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CirclePause,
  CircleX,
  ClipboardCheck,
  Cog,
  Compass,
  Cpu,
  FileCheck2,
  FileText,
  FlaskConical,
  Flag,
  GitBranch,
  GitMerge,
  Globe,
  HandCoins,
  HeartHandshake,
  Inbox,
  Layers,
  Leaf,
  Library,
  Lightbulb,
  LayoutDashboard,
  ListChecks,
  MessageSquareQuote,
  Microscope,
  Minimize2,
  MousePointerClick,
  Network,
  Package,
  Palette,
  Puzzle,
  Repeat2,
  Route,
  Ruler,
  Scale,
  ScanSearch,
  Shapes,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Sprout,
  Telescope,
  Timer,
  TrendingUp,
  UserRound,
  UsersRound,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  Assessment,
  ConceptStatus,
  DecisionOutcome,
  ElementKind,
  EvaluationCategory,
  EvidenceBasis,
  PermissionStatus,
  ReferenceCategory,
  RiskLevel,
  TestMethod,
  TestStatus,
  TintName,
  TransformationType,
} from "@/lib/store/types";
import type { LineageNodeKind } from "@/lib/store/derive";

/** Badge tones available in components/ui/badge.tsx. */
export type Tone =
  | "neutral"
  | "brand"
  | "outline"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | TintName;

export interface Meta {
  label: string;
  description?: string;
  icon: LucideIcon;
  tone: Tone;
}

/* ---------------- workspace navigation ---------------- */

export interface WorkspaceSection {
  /** Path segment under /projects/[id]; "" for overview. */
  segment: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  description: string;
}

export const WORKSPACE_SECTIONS: WorkspaceSection[] = [
  { segment: "", label: "Overview", shortLabel: "Overview", icon: LayoutDashboard, description: "Where the project stands and what needs attention." },
  { segment: "idea", label: "Idea Intelligence", shortLabel: "Idea", icon: Lightbulb, description: "Structure the raw idea: problem, users, goals and gaps." },
  { segment: "references", label: "References", shortLabel: "References", icon: Library, description: "Discover references, record sources and extract elements." },
  { segment: "studio", label: "Innovation Studio", shortLabel: "Studio", icon: Shuffle, description: "Transform elements into alternative concepts." },
  { segment: "lineage", label: "Creative Lineage", shortLabel: "Lineage", icon: Network, description: "Trace how the idea evolved and why." },
  { segment: "evaluation", label: "Evaluation", shortLabel: "Evaluation", icon: Scale, description: "Assess concepts against real-world conditions." },
  { segment: "testing", label: "Testing & Evidence", shortLabel: "Testing", icon: FlaskConical, description: "Plan tests and record what you learned." },
  { segment: "blueprint", label: "Blueprint", shortLabel: "Blueprint", icon: FileText, description: "Turn the work into an implementation document." },
  { segment: "team", label: "Team & Activity", shortLabel: "Team", icon: UsersRound, description: "People, roles, permissions and the activity history." },
];

/* ---------------- provenance language ---------------- */

export type ProvenanceKind =
  | "human"
  | "ai-proposal"
  | "ai-accepted"
  | "ai-dismissed"
  | "measured"
  | "user-feedback"
  | "ai-assumption"
  | "estimate"
  | "sample";

export const PROVENANCE: Record<ProvenanceKind, Meta & { dashed: boolean }> = {
  human: { label: "Human", description: "Written or decided by a person.", icon: UserRound, tone: "neutral", dashed: false },
  "ai-proposal": { label: "AI suggestion", description: "Proposed by the AI (demo provider). Not approved yet.", icon: Sparkles, tone: "brand", dashed: true },
  "ai-accepted": { label: "Accepted", description: "An AI proposal a person approved.", icon: BadgeCheck, tone: "success", dashed: false },
  "ai-dismissed": { label: "Dismissed", description: "An AI proposal a person declined.", icon: CircleX, tone: "neutral", dashed: false },
  measured: { label: "Measured", description: "Measured in a real test.", icon: Ruler, tone: "success", dashed: false },
  "user-feedback": { label: "User feedback", description: "What testers or users reported.", icon: MessageSquareQuote, tone: "info", dashed: false },
  "ai-assumption": { label: "AI assumption", description: "AI-generated reasoning. Unverified.", icon: Sparkles, tone: "brand", dashed: true },
  estimate: { label: "Estimate", description: "An unverified estimate by a person.", icon: CircleDashed, tone: "warning", dashed: true },
  sample: { label: "Sample", description: "Illustrative sample data — not real research or real people.", icon: FlaskConical, tone: "outline", dashed: false },
};

export const EVIDENCE_BASIS: Record<EvidenceBasis, Meta> = {
  measured: { ...PROVENANCE.measured },
  "user-feedback": { ...PROVENANCE["user-feedback"] },
  "ai-assumption": { ...PROVENANCE["ai-assumption"] },
  estimate: { ...PROVENANCE.estimate },
};

/* ---------------- references ---------------- */

export const REFERENCE_CATEGORY: Record<ReferenceCategory, Meta> = {
  product: { label: "Product", icon: Package, tone: "sky" },
  research: { label: "Research", icon: Microscope, tone: "lavender" },
  nature: { label: "Nature", icon: Leaf, tone: "mint" },
  "art-design": { label: "Art & design", icon: Palette, tone: "pink" },
  process: { label: "Process", icon: Route, tone: "peach" },
  service: { label: "Service", icon: HeartHandshake, tone: "pink" },
  technology: { label: "Technology", icon: Cpu, tone: "sky" },
  culture: { label: "Culture & tradition", icon: Globe, tone: "peach" },
  other: { label: "Other", icon: Shapes, tone: "neutral" },
};

export const PERMISSION_STATUS: Record<PermissionStatus, Meta> = {
  unknown: { label: "Unknown", description: "Not checked yet. Do not assume permission.", icon: CircleHelp, tone: "neutral" },
  allowed: { label: "Allowed", description: "The source states this is permitted.", icon: CircleCheck, tone: "success" },
  conditional: { label: "Conditional", description: "Permitted with conditions (e.g. attribution).", icon: CircleDot, tone: "warning" },
  "not-allowed": { label: "Not allowed", description: "The source does not permit this.", icon: Ban, tone: "danger" },
};

export const ELEMENT_KIND: Record<ElementKind, Meta> = {
  form: { label: "Form", icon: Shapes, tone: "sky" },
  function: { label: "Function", icon: Cog, tone: "mint" },
  mechanism: { label: "Mechanism", icon: Wrench, tone: "lavender" },
  material: { label: "Material", icon: Layers, tone: "peach" },
  interaction: { label: "Interaction", icon: MousePointerClick, tone: "pink" },
  aesthetic: { label: "Aesthetic", icon: Palette, tone: "pink" },
  principle: { label: "Principle", icon: Compass, tone: "lavender" },
  "business-model": { label: "Business model", icon: Briefcase, tone: "mint" },
};

/* ---------------- studio ---------------- */

export const TRANSFORMATION_TYPE: Record<TransformationType, Meta> = {
  remix: { label: "Remix", description: "Rework a concept with new elements.", icon: Shuffle, tone: "lavender" },
  "what-if": { label: "What if", description: "Change one assumption and see what follows.", icon: CircleHelp, tone: "sky" },
  "cross-industry": { label: "Cross-industry", description: "Borrow a solution from another field.", icon: Globe, tone: "mint" },
  combine: { label: "Combine", description: "Merge elements into one concept.", icon: GitMerge, tone: "peach" },
  adapt: { label: "Adapt", description: "Fit an element to a new context.", icon: Repeat2, tone: "sky" },
  simplify: { label: "Simplify", description: "Remove parts until only the essential remains.", icon: Minimize2, tone: "neutral" },
  invert: { label: "Invert", description: "Reverse a property or step.", icon: Repeat2, tone: "pink" },
  scale: { label: "Scale", description: "Make it much bigger or smaller.", icon: TrendingUp, tone: "mint" },
};

export const CONCEPT_STATUS: Record<ConceptStatus, Meta> = {
  proposed: { label: "Proposed", description: "AI proposal waiting for review.", icon: Sparkles, tone: "brand" },
  exploring: { label: "Exploring", description: "Being developed.", icon: Compass, tone: "info" },
  selected: { label: "Selected", description: "Chosen by a recorded decision.", icon: CircleCheck, tone: "success" },
  parked: { label: "Parked", description: "Set aside for now — an alternative path.", icon: CirclePause, tone: "warning" },
  rejected: { label: "Rejected", description: "Not pursued — kept for the record.", icon: CircleX, tone: "neutral" },
};

export const DECISION_OUTCOME: Record<DecisionOutcome, Meta> = {
  selected: { label: "Selected", icon: CircleCheck, tone: "success" },
  approved: { label: "Approved to explore", icon: Compass, tone: "info" },
  parked: { label: "Parked", icon: CirclePause, tone: "warning" },
  rejected: { label: "Rejected", icon: CircleX, tone: "neutral" },
  "changed-direction": { label: "Changed direction", icon: GitBranch, tone: "lavender" },
};

/* ---------------- testing & evaluation ---------------- */

export const TEST_METHOD: Record<TestMethod, Meta> = {
  interview: { label: "Interview", icon: MessageSquareQuote, tone: "sky" },
  survey: { label: "Survey", icon: ListChecks, tone: "lavender" },
  "prototype-test": { label: "Prototype test", icon: Boxes, tone: "mint" },
  observation: { label: "Observation", icon: ScanSearch, tone: "peach" },
  experiment: { label: "Experiment", icon: FlaskConical, tone: "sky" },
  "desk-research": { label: "Desk research", icon: BookOpen, tone: "neutral" },
};

export const TEST_STATUS: Record<TestStatus, Meta> = {
  planned: { label: "Planned", icon: CircleDashed, tone: "neutral" },
  running: { label: "Running", icon: Timer, tone: "info" },
  completed: { label: "Completed", icon: CircleCheck, tone: "success" },
  cancelled: { label: "Cancelled", icon: CircleX, tone: "neutral" },
};

export const EVALUATION_CATEGORY: Record<EvaluationCategory, Meta> = {
  feasibility: { label: "Feasibility", description: "Can it be built and run with available skills, materials and money?", icon: Wrench, tone: "sky" },
  desirability: { label: "Desirability", description: "Do the intended users want it and would they use it?", icon: HeartHandshake, tone: "pink" },
  viability: { label: "Viability", description: "Can it be sustained — costs, upkeep, ownership?", icon: HandCoins, tone: "peach" },
  impact: { label: "Impact", description: "What changes for people if it works?", icon: Zap, tone: "lavender" },
  sustainability: { label: "Sustainability", description: "Environmental and long-term effects.", icon: Sprout, tone: "mint" },
  ethics: { label: "Ethics & safety", description: "Who could be harmed or excluded?", icon: ShieldAlert, tone: "neutral" },
};

/** Qualitative assessments — deliberately no numeric scores. */
export const ASSESSMENT: Record<Assessment, Meta> = {
  strong: { label: "Strong", icon: CircleCheck, tone: "success" },
  promising: { label: "Promising", icon: TrendingUp, tone: "info" },
  uncertain: { label: "Uncertain", icon: CircleHelp, tone: "warning" },
  weak: { label: "Weak", icon: CircleX, tone: "danger" },
  "not-assessed": { label: "Not assessed", icon: CircleDashed, tone: "neutral" },
};

export const RISK_LEVEL: Record<RiskLevel, { label: string; tone: Tone }> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "warning" },
  high: { label: "High", tone: "danger" },
  unknown: { label: "Unknown", tone: "outline" },
};

/* ---------------- lineage ---------------- */

export const LINEAGE_NODE: Record<LineageNodeKind, Meta> = {
  source: { label: "Source", description: "A reference the idea drew on.", icon: Library, tone: "sky" },
  element: { label: "Extracted element", description: "A part taken from a reference.", icon: Puzzle, tone: "mint" },
  transformation: { label: "Transformation", description: "How elements were changed or combined.", icon: Shuffle, tone: "lavender" },
  concept: { label: "Concept", description: "A version of the idea produced by a transformation.", icon: Lightbulb, tone: "brand" },
  decision: { label: "Decision", description: "A human choice, with its rationale.", icon: Scale, tone: "peach" },
  evidence: { label: "Evidence", description: "What tests and users showed.", icon: FileCheck2, tone: "pink" },
  outcome: { label: "Outcome", description: "A result of decisions and evidence.", icon: Flag, tone: "success" },
  contributor: { label: "Contributor", description: "A person who shaped the work.", icon: UserRound, tone: "neutral" },
  evaluation: { label: "Evaluation", description: "A recorded assessment or evaluation result.", icon: Scale, tone: "peach" },
  analysis: { label: "AI analysis", description: "An AI analysis run pinned to an idea version.", icon: Sparkles, tone: "lavender" },
};

/* ---------------- misc product icons ---------------- */

export const PRODUCT_ICONS = {
  dashboard: LayoutDashboard,
  projects: Inbox,
  studio: Shuffle,
  discovery: Telescope,
  lineage: Network,
  evaluation: Scale,
  community: UsersRound,
  blueprint: FileText,
  testing: FlaskConical,
  checklist: ClipboardCheck,
  archive: Archive,
} as const;
