"use client";

import { useTranslations } from "next-intl";

/** Namespaces in messages.*.MetaLabels — the translated vocabulary from src/lib/meta.ts. */
export type MetaNamespace =
  | "provenance"
  | "referenceCategory"
  | "permissionStatus"
  | "elementKind"
  | "transformationType"
  | "conceptStatus"
  | "decisionOutcome"
  | "testMethod"
  | "testStatus"
  | "evaluationCategory"
  | "assessment"
  | "riskLevel"
  | "lineageNode"
  | "stage"
  | "blueprintSection"
  | "blueprintHint"
  | "nav"
  | "role"
  | "capability";

export type MetaKeyMap = {
  provenance: "human" | "ai-proposal" | "ai-accepted" | "ai-dismissed" | "measured" | "user-feedback" | "ai-assumption" | "estimate" | "sample";
  referenceCategory: "product" | "research" | "nature" | "art-design" | "process" | "service" | "technology" | "culture" | "other";
  permissionStatus: "unknown" | "allowed" | "conditional" | "not-allowed";
  elementKind: "form" | "function" | "mechanism" | "material" | "interaction" | "aesthetic" | "principle" | "business-model";
  transformationType: "remix" | "what-if" | "cross-industry" | "combine" | "adapt" | "simplify" | "invert" | "scale";
  conceptStatus: "proposed" | "exploring" | "selected" | "parked" | "rejected";
  decisionOutcome: "selected" | "approved" | "parked" | "rejected" | "changed-direction";
  testMethod: "interview" | "survey" | "prototype-test" | "observation" | "experiment" | "desk-research";
  testStatus: "planned" | "running" | "completed" | "cancelled";
  evaluationCategory: "feasibility" | "desirability" | "viability" | "impact" | "sustainability" | "ethics";
  assessment: "strong" | "promising" | "uncertain" | "weak" | "not-assessed";
  riskLevel: "low" | "medium" | "high" | "unknown";
  lineageNode: "source" | "element" | "transformation" | "concept" | "decision" | "evidence" | "outcome" | "contributor";
  stage: "raw-idea" | "analysis" | "references" | "extraction" | "transformation" | "alternatives" | "decisions" | "testing" | "iteration" | "blueprint";
  blueprintSection: "description" | "problem" | "target-users" | "references" | "transformations" | "decisions" | "testing" | "impact" | "implementation" | "risks";
  blueprintHint: "description" | "problem" | "target-users" | "references" | "transformations" | "decisions" | "testing" | "impact" | "implementation" | "risks";
  nav: "dashboard" | "projects" | "studio" | "discover" | "lineage" | "evaluation" | "community" | "blueprint";
  role: "owner" | "admin" | "editor" | "researcher" | "viewer";
  capability: string;
};

/**
 * Translated label/description for the shared vocabulary in src/lib/meta.ts.
 * Falls back to the English string from meta.ts when a key is missing.
 *
 *   const meta = useMetaText();
 *   meta.label("provenance", kind)        // "AI suggestion" / "Saran AI"
 *   meta.description("provenance", kind)  // optional second line
 */
export function useMetaText() {
  const root = useTranslations("MetaLabels");
  function has(ns: MetaNamespace, key: string) {
    return root.has(`${ns}.${key}.label`) || root.has(`${ns}.${key}`);
  }
  return {
    label(ns: MetaNamespace, key: string, fallback?: string): string {
      if (root.has(`${ns}.${key}.label`)) return root(`${ns}.${key}.label` as never);
      if (root.has(`${ns}.${key}`)) return root(`${ns}.${key}` as never);
      return fallback ?? key;
    },
    description(ns: MetaNamespace, key: string, fallback?: string): string | undefined {
      if (root.has(`${ns}.${key}.description`)) return root(`${ns}.${key}.description` as never);
      return fallback;
    },
    has,
  };
}
