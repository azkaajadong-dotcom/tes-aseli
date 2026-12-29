import { z } from "zod";
import { uuidSchema } from "@/schemas/common.schema";

/**
 * Request schemas for the Creative Lineage Graph API (Phase 5).
 *
 * The graph is read-only: nodes and edges are written by domain triggers (e.g.
 * analysis persistence) and by editor actions; readers only query it.
 */

export const LINEAGE_NODE_TYPES = [
  "RAW_IDEA",
  "REFERENCE",
  "EXTRACTED_ELEMENT",
  "TRANSFORMATION",
  "CONCEPT",
  "DECISION",
  "EVIDENCE",
  "EVALUATION",
  "OUTCOME",
  "ANALYSIS",
] as const;

export const lineageGraphQuerySchema = z
  .object({
    // Optional node-type filter for the nodes returned (edges are limited to
    // the returned nodes' subgraph either way).
    nodeType: z.enum(LINEAGE_NODE_TYPES).optional(),
    // Optional ceiling on nodes (edges follow the returned node set).
    limit: z.coerce.number().int().min(1).max(500).default(500),
  })
  .strict();

export const lineagePathQuerySchema = z
  .object({
    from: uuidSchema,
    to: uuidSchema,
  })
  .strict();

export type LineageGraphQuery = z.infer<typeof lineageGraphQuerySchema>;
export type LineagePathQuery = z.infer<typeof lineagePathQuerySchema>;
