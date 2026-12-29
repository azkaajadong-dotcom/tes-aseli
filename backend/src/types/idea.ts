import type { IdeaStatus } from "@/schemas/idea.schema";

/** Domain types for ideas and their immutable version history. */

export interface Idea {
  id: string;
  projectId: string;
  createdBy: string | null;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  status: IdeaStatus;
  currentVersion: number;
  /** AI analysis output, populated only by the AI pipeline (later phase). */
  analysis: unknown | null;
  analysisModel: string | null;
  analysisPromptVersion: string | null;
  analysisGeneratedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaVersion {
  id: string;
  ideaId: string;
  versionNumber: number;
  title: string;
  rawIdea: string;
  problemDescription: string | null;
  targetUsers: string | null;
  changeSummary: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface IdeaListResult {
  ideas: Idea[];
  total: number;
}
