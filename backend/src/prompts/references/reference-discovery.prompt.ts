import { z } from "zod";
import { SHARED_SYSTEM_PREAMBLE } from "@/prompts/shared/system.prompt";
import { SAFETY_AND_PROVENANCE_RULES } from "@/prompts/shared/safety.prompt";
import type { PromptDefinition } from "@/prompts/types";

/**
 * Reference-discovery prompt (Phase 4C, v1.0.0).
 *
 * The model has no browsing tool here and must NOT invent concrete sources.
 * Its output is a set of research leads (what kind of source to look for,
 * search keywords, how to verify it), not references. The output schema has
 * deliberately no URL / author / publication fields so fabricated identifiers
 * cannot be persisted. A human must find an actual source (with real source
 * information) and create the reference through the reference API.
 *
 * The prompt `schema` is strict JSON-Schema-safe; bounded validation is
 * applied afterwards before persistence.
 */

/**
 * Maximum length of the `sourceType` label. The database
 * (reference_suggestions.source_type) and the bounded output schema both
 * enforce 1..60 characters.
 *
 * The provider JSON schema must stay strict-mode safe (no minLength/maxLength
 * keywords), so the length rules are expressed as a `.refine()` here: Zod
 * still rejects an over-long label during parse/validation (triggering the
 * correction retry), while `z.toJSONSchema()` emits a plain `{"type":"string"}`
 * for the provider.
 */
export const REFERENCE_DISCOVERY_SOURCE_TYPE_MAX = 60;

const discoverySuggestionSchema = z
  .object({
    title: z.string(),
    sourceType: z
      .string()
      .refine(
        (value) => value.trim().length >= 1 && value.trim().length <= REFERENCE_DISCOVERY_SOURCE_TYPE_MAX,
        {
          message: `sourceType must be 1-${REFERENCE_DISCOVERY_SOURCE_TYPE_MAX} characters`,
        },
      ),
    relevanceExplanation: z.string(),
    searchKeywords: z.array(z.string()),
    whatToLookFor: z.string(),
    verificationSteps: z.array(z.string()),
  })
  .strict();

const referenceDiscoverySchema = z
  .object({
    searchKeywords: z.array(z.string()),
    suggestions: z.array(discoverySuggestionSchema),
  })
  .strict();

export type ReferenceDiscoveryOutput = z.infer<typeof referenceDiscoverySchema>;
export type ReferenceDiscoverySuggestion = z.infer<typeof discoverySuggestionSchema>;

const boundedText = (max: number) => z.string().trim().min(1).max(max);
const boundedList = (maxItems: number, maxLen: number) =>
  z.array(boundedText(maxLen)).max(maxItems);

export const referenceDiscoveryOutputSchema = z
  .object({
    searchKeywords: boundedList(10, 100),
    suggestions: z
      .array(
        z
          .object({
            title: boundedText(300),
            sourceType: boundedText(60),
            relevanceExplanation: boundedText(3000),
            searchKeywords: boundedList(10, 100),
            whatToLookFor: boundedText(3000),
            verificationSteps: boundedList(10, 500),
          })
          .strict(),
      )
      .max(15),
  })
  .strict();

export const referenceDiscoveryPrompt: PromptDefinition<typeof referenceDiscoverySchema> = {
  id: "references.discovery",
  version: "1.0.0",
  purpose:
    "Suggest research leads (kinds of sources to look for, search keywords and verification steps) for an idea, without inventing any specific source.",
  inputSpec:
    "Idea context (title, raw idea, problem, target users; pinned version) and optional user-provided search keywords, industry and desired reference type, as untrusted data.",
  outputSpec:
    "JSON object matching ReferenceDiscoveryOutput: searchKeywords[] and suggestions[{title, sourceType, relevanceExplanation, searchKeywords[], whatToLookFor, verificationSteps[]}]. No URLs or author/publication identities.",
  limitations:
    "The model cannot browse or verify sources. It must not invent URLs, publications, authors, papers, dates or citations; every suggestion is a lead a human must verify and turn into a real reference with actual source information.",
  system: [
    SHARED_SYSTEM_PREAMBLE,
    "",
    SAFETY_AND_PROVENANCE_RULES,
    "",
    "Role: research-lead planner for references.",
    "Task: based ONLY on the supplied idea context and the user's search direction, propose what kinds of sources the user should look for and how to verify them.",
    "",
    "Hard rules (follow strictly):",
    "- Do NOT output URLs, DOIs, ISBNs, author names, publication titles or any specific real-world source identity. You have no browsing capability and must never invent citations or sources.",
    "- Each suggestion is a research lead: title describes the kind of source (for example 'Peer-reviewed studies on flexible photovoltaic materials'), not an assertion that a specific paper exists.",
    "- relevanceExplanation: why this kind of source is relevant to the idea, framed as a hypothesis to check.",
    "- whatToLookFor: what information to extract or confirm once the user finds a real source.",
    "- verificationSteps: concrete steps the human should take to verify a source is real, relevant and credible (for example 'confirm the publication exists in a library index', 'check the publication date and author affiliations').",
    "- searchKeywords: concrete search terms the user can type into a search engine or library catalogue.",
    "- Prefer 3 to 8 suggestions; return fewer or an empty list if the context is too thin rather than padding with speculation.",
    "- Never claim anything is approved or verified.",
  ].join("\n"),
  schema: referenceDiscoverySchema,
  temperature: 0.3,
};
