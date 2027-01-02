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
 * enforce 1..60 characters; the database limit is intentionally NOT relaxed.
 *
 * The provider JSON schema must stay strict-mode safe (no minLength/maxLength
 * keywords), so the length handling is expressed as a Zod `.overwrite()`
 * (normalize) plus `.refine()` (reject empty) here:
 *
 * - `.overwrite()` is NOT emitted to the JSON schema (the provider still sees
 *   a plain `{"type":"string","description":...}`), but it runs during Zod
 *   parse, so an over-long label is collapsed/trimmed to a meaningful short
 *   label at or below the limit BEFORE validation and persistence.
 * - `.describe()` IS emitted to the provider JSON schema (`description`), so
 *   the model is told the 1..60 limit and given short examples. Previously
 *   the only length check was a `.refine()` that the model never saw, so
 *   DeepSeek emitted sentence-length labels and every suggestion failed
 *   validation (production failure 2027-01-02).
 *
 * Normalization is deterministic and preserves the leading meaning of the
 * label; the database's 60-character CHECK constraint is never relaxed.
 */
export const REFERENCE_DISCOVERY_SOURCE_TYPE_MAX = 60;

const SOURCE_TYPE_DESCRIPTION =
  "Short source-type label, 1-60 characters. Use a short phrase, not a sentence (for example: academic study, industry report, standards document, patent, government register).";

/**
 * Normalize a model-provided `sourceType` label so it always satisfies the
 * database constraint `char_length(btrim(source_type)) between 1 and 60`.
 *
 * Rules:
 * - Collapse any whitespace run to a single space and trim (also matches the
 *   database's `btrim` check).
 * - If it fits within 60 Unicode code points, return it unchanged.
 * - Otherwise cut at the last word boundary within the limit when that keeps
 *   a meaningful prefix; fall back to a hard cut at 60 code points.
 * - Strip trailing punctuation and dangling separators left by the cut.
 * - Blank input stays blank so validation can reject it (1-character minimum).
 *
 * Length is measured in Unicode code points (matching Postgres `char_length`)
 * and slicing is code-point-safe so a surrogate pair is never split.
 */
export function normalizeReferenceDiscoverySourceType(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  const chars = Array.from(collapsed);
  if (chars.length <= REFERENCE_DISCOVERY_SOURCE_TYPE_MAX) return collapsed;

  let cut = chars.slice(0, REFERENCE_DISCOVERY_SOURCE_TYPE_MAX).join("");
  const lastSpace = cut.lastIndexOf(" ");
  // Prefer a word-boundary cut unless it would discard almost the whole label.
  if (lastSpace >= 12) cut = cut.slice(0, lastSpace);
  cut = cut
    .replace(/[\s,;:.\-–—/(]+$/u, "")
    // Drop a dangling conjunction/preposition left at the cut boundary.
    .replace(/(?:^|\s)(?:and|or|of|for|the|to|in|on|with|by|a|an)$/iu, "")
    .replace(/[\s,;:.\-–—/(]+$/u, "")
    .trim();
  // Hard cut is always non-empty for non-blank input; guard anyway.
  return cut || Array.from(collapsed).slice(0, REFERENCE_DISCOVERY_SOURCE_TYPE_MAX).join("").trim();
}

function sourceTypeSchema() {
  return z
    .string()
    .overwrite((value) => normalizeReferenceDiscoverySourceType(value))
    .describe(SOURCE_TYPE_DESCRIPTION)
    .refine(
      (value) =>
        value.length >= 1 &&
        Array.from(value).length <= REFERENCE_DISCOVERY_SOURCE_TYPE_MAX,
      { message: `sourceType must be 1-${REFERENCE_DISCOVERY_SOURCE_TYPE_MAX} characters` },
    );
}

const discoverySuggestionSchema = z
  .object({
    title: z.string(),
    sourceType: sourceTypeSchema(),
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
            // Defense in depth: normalize the same way the provider schema
            // does, so even a raw (un-normalized) model payload supplied
            // directly to this schema still satisfies the 1..60 DB limit.
            sourceType: sourceTypeSchema(),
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
  version: "1.1.0",
  purpose:
    "Suggest research leads (kinds of sources to look for, search keywords and verification steps) for an idea, without inventing any specific source.",
  inputSpec:
    "Idea context (title, raw idea, problem, target users; pinned version) and optional user-provided search keywords, industry and desired reference type, as untrusted data.",
  outputSpec:
    "JSON object matching ReferenceDiscoveryOutput: searchKeywords[] and suggestions[{title, sourceType, relevanceExplanation, searchKeywords[], whatToLookFor, verificationSteps[]}]. No URLs or author/publication identities. sourceType is a short 1-60 character label.",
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
    "- sourceType: a SHORT label of at most 60 characters naming the kind of source (for example 'academic study', 'industry report', 'standards document', 'patent', 'government register'). Never write a full sentence or a long description in sourceType; put detail in relevanceExplanation. sourceType must never be empty.",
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
