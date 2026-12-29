-- KARSAVENA — 0001: enumerated types
-- All domain enums are defined here so tables and RLS helpers can share them.

-- Project collaboration roles, ordered from most to least privileged:
-- owner > admin > editor > viewer.
create type public.project_role as enum ('owner', 'admin', 'editor', 'viewer');

create type public.project_status as enum ('draft', 'active', 'archived');

create type public.idea_status as enum ('draft', 'active', 'archived');

create type public.reference_status as enum ('suggested', 'approved', 'rejected');

create type public.concept_status as enum ('draft', 'active', 'archived');

-- Creative lineage graph vocabulary (spec §7D).
create type public.lineage_node_type as enum (
  'RAW_IDEA',
  'REFERENCE',
  'EXTRACTED_ELEMENT',
  'TRANSFORMATION',
  'CONCEPT',
  'DECISION',
  'EVIDENCE',
  'EVALUATION',
  'OUTCOME'
);

create type public.lineage_edge_type as enum (
  'DERIVED_FROM',
  'INSPIRED_BY',
  'EXTRACTED_FROM',
  'TRANSFORMED_INTO',
  'SELECTED_AS',
  'VALIDATED_BY',
  'CONTRIBUTED_TO'
);

-- Distinguishes human-authored records from AI suggestions that still require
-- human approval before they are treated as part of the creative record.
create type public.lineage_origin as enum ('human', 'ai_suggestion');

create type public.approval_status as enum ('pending', 'approved', 'rejected');

-- Provenance classification for evaluation content (spec §7E).
create type public.data_classification as enum (
  'verified_fact',
  'user_provided',
  'assumption',
  'ai_prediction'
);

create type public.evaluation_type as enum (
  'feasibility',
  'user_feedback',
  'testing',
  'risk',
  'sustainability',
  'improvement'
);

create type public.evidence_type as enum (
  'user_test',
  'measurement',
  'external_source',
  'observation',
  'other'
);

create type public.evidence_verification_status as enum ('unverified', 'verified', 'disputed');

create type public.blueprint_generation_type as enum ('ai', 'manual');

create type public.ai_request_status as enum (
  'success',
  'error',
  'timeout',
  'rate_limited',
  'invalid_output'
);
