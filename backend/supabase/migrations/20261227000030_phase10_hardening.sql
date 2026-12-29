-- KARSAVENA — 0030: Phase 10 security & performance hardening
--
-- Audit findings from a fresh migration reset (no remote applied):
--
-- 1. PRIVILEGE LEAK: the two trigger-only SECURITY DEFINER helpers added in
--    0026 (`ensure_concept_lineage_node`, `ensure_idea_version_lineage_node`)
--    are granted EXECUTE to `authenticated` by PostgreSQL's default PUBLIC
--    execute grant; 0026 only revoked from `public, anon`. An authenticated
--    user could call them directly via PostgREST RPC for any (project_id,
--    concept_id/version_id) pair — they perform RLS-bypassing inserts into
--    lineage_nodes without re-checking membership. They are only called from
--    lineage triggers (which run as the function owner regardless of EXECUTE
--    grants), so revoke from `authenticated` too.
--
-- 2. MISSING INDEXES on foreign-key columns used by RLS policies, cascade
--    checks and the new list endpoints:
--      * activity_logs(project_id, created_at desc) already exists; add
--        activity_logs(actor_id, created_at desc) is not needed for RLS
--        (project-scoped) — skipped.
--      * comments: target type filter is served by comments_target_idx; add
--        (project_id, created_at desc) for the project comment feed ordering.
--      * evaluations: (project_id, created_at desc) for the list endpoint.
--      * evidence_records: (project_id, collected_at desc) for the list.
--      * assumptions: (project_id, created_at desc) already exists.
--      * assistant_queries: (project_id, created_at desc) already exists.
--      * lineage_edges: (project_id, created_at) for ordered edge scans by
--        the lineage graph endpoint (currently only project_id index).
--      * reference_extractions: (reference_id, created_at desc) exists.
--      * reference_suggestions: (project_id, created_at desc) exists.
--      * element_transformation_runs: (element_id, created_at desc) exists.
--      * idea_analyses_reviews: (idea_analysis_reviews_analysis_idx) exists.
--    Every index added is single-purpose and justified by an actual query
--    pattern in the API.
--
-- 3. Reminder documented in tests: all restricted ledgers are SELECT-only or
--    SELECT+INSERT for authenticated; no TRUNCATE/REFERENCES/TRIGGER anywhere
--    (verified by tests/integration/database.test.ts).

revoke all on function public.ensure_concept_lineage_node(uuid, uuid) from authenticated;
revoke all on function public.ensure_idea_version_lineage_node(uuid, uuid) from authenticated;

create index if not exists comments_project_created_idx
  on public.comments (project_id, created_at desc);

create index if not exists evaluations_project_created_idx
  on public.evaluations (project_id, created_at desc);

create index if not exists evidence_records_project_collected_idx
  on public.evidence_records (project_id, collected_at desc);

create index if not exists lineage_edges_project_created_idx
  on public.lineage_edges (project_id, created_at);

-- The new `authenticated`-callable SECURITY DEFINER RPCs must be exactly the
-- intended set; the trigger-only helpers stay revoked from anon + authenticated.
