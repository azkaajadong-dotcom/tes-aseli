import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

/**
 * Blueprint narrative prompt (Phase 7, v1.0.0).
 *
 * The deterministic blueprint snapshot (assembled in application code from
 * actual project records) is supplied as untrusted data. The model only writes
 * a narrative that summarises that snapshot; it must not add facts, invent
 * missing sections, or present missing information as established.
 *
 * The prompt schema is strict JSON-Schema-safe; bounded validation is applied
 * afterwards before persistence.
 */

const blueprintNarrativeSchema = z
  .object({
    executiveSummary: z.string(),
    valueProposition: z.string(),
    functionalOverview: z.string(),
    technicalConsiderations: z.string(),
    risksAndLimitations: z.array(z.string()),
    assumptions: z.array(z.string()),
    unresolvedQuestions: z.array(z.string()),
    recommendedNextSteps: z.array(z.string()),
    provenance: z
      .object({
        providedByUser: z.array(z.string()),
        aiInferences: z.array(z.string()),
        unknowns: z.array(z.string()),
        needsValidation: z.array(z.string()),
      })
      .strict(),
  })
  .strict();

export type BlueprintNarrativeOutput = z.infer<typeof blueprintNarrativeSchema>;

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const boundedList = (maxItems: number, maxLen: number) =>
  z.array(boundedText(maxLen)).max(maxItems);

export const blueprintNarrativeOutputSchema = z
  .object({
    executiveSummary: boundedText(4000),
    valueProposition: boundedText(3000),
    functionalOverview: boundedText(4000),
    technicalConsiderations: boundedText(4000),
    risksAndLimitations: boundedList(15, 600),
    assumptions: boundedList(20, 600),
    unresolvedQuestions: boundedList(20, 600),
    recommendedNextSteps: boundedList(20, 600),
    provenance: z
      .object({
        providedByUser: boundedList(20, 500),
        aiInferences: boundedList(20, 500),
        unknowns: boundedList(20, 500),
        needsValidation: boundedList(20, 500),
      })
      .strict(),
  })
  .strict();

export const blueprintNarrativePrompt: PromptDefinition<typeof blueprintNarrativeSchema> = {
  id: "blueprints.generation",
  version: "1.0.0",
  purpose:
    "Write a narrative innovation blueprint (executive summary, value proposition, functional overview, technical considerations, risks, assumptions, open questions, next steps) strictly grounded in the deterministic project snapshot.",
  inputSpec:
    "A deterministic snapshot assembled from stored project records (ideas and pinned versions, analyses, references, extracted elements, concepts, decisions, evaluations, evidence, assumptions, lineage summary) as untrusted data, plus explicit missing-section markers.",
  outputSpec:
    "JSON object matching BlueprintNarrativeOutput: executiveSummary, valueProposition, functionalOverview, technicalConsiderations, risksAndLimitations[], assumptions[], unresolvedQuestions[], recommendedNextSteps[], provenance.",
  limitations:
    "The narrative must not add facts not present in the snapshot, must not invent evaluations, evidence, test results, references, decisions or approvals, must clearly say when information is missing, and is an AI suggestion requiring human review.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Role: innovation blueprint narrator.",
    "Task: write a narrative blueprint that summarises ONLY the deterministic project snapshot inside the untrusted-data block.",
    "",
    "Rules (follow strictly):",
    "- Use only records present in the snapshot. Never invent facts, numbers, dates, references, test results, evidence, decisions or approvals.",
    "- The snapshot has a `missing` list of sections that are not recorded. Say explicitly in the relevant field that the information is not recorded; never fill the gap with speculation presented as fact.",
    "- Clearly separate stored facts from your own suggestions. Next steps, risks and open questions are suggestions for human validation.",
    "- Respect human decision status: AI-generated analyses and concepts are suggestions until approved; do not describe an unapproved AI suggestion as a decision, and do not describe an unverified claim as verified.",
    "- Executive summary: what the project is and where it stands based on stored records.",
    "- Value proposition and functional overview: grounded in the stored idea/concept descriptions; say when they are not yet defined.",
    "- Technical considerations: only what the stored records mention; note unknowns.",
    "- Lists (risks, assumptions, unresolved questions, next steps): concise, grounded.",
    "- provenance: providedByUser (facts from user-supplied records), aiInferences (your summarisation inferences), unknowns, needsValidation.",
  ].join("\n"),
  schema: blueprintNarrativeSchema,
  temperature: 0.2,
};
