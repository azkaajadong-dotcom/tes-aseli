import type { DecisionOutcome } from "@/schemas/decision.schema";

/** Domain types for human decisions and concept selections. */

export interface Decision {
  id: string;
  projectId: string;
  conceptId: string | null;
  decidedBy: string | null;
  title: string;
  rationale: string;
  outcome: string | null;
  decidedAt: string;
  createdAt: string;
}

export interface DecisionListResult {
  decisions: Decision[];
  total: number;
}

export interface ConceptSelection {
  id: string;
  projectId: string;
  ideaId: string;
  conceptId: string;
  selectedBy: string | null;
  reason: string;
  createdAt: string;
}

export type { DecisionOutcome };
