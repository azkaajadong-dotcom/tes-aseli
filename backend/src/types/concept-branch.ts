/** Domain types for concept branches. */

export interface ConceptBranch {
  id: string;
  projectId: string;
  sourceConceptId: string;
  targetConceptId: string;
  branchReason: string | null;
  createdBy: string | null;
  createdAt: string;
}

/** Result of creating a branch (may include a newly created child concept). */
export interface BranchCreationResult {
  branch: ConceptBranch;
  targetConceptId: string;
  /** True when the branch created a new child concept. */
  createdConcept: boolean;
}
