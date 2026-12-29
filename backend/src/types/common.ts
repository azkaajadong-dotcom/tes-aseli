/** Shared domain enums matching the database enums. */

export const LINEAGE_ORIGINS = ["human", "ai_suggestion"] as const;
export type LineageOrigin = (typeof LINEAGE_ORIGINS)[number];
