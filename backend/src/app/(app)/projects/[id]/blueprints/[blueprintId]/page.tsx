"use client";

import { useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Alert, Badge, Card, Loading, OriginBadge, PageHeader } from "@/components/ui";
import { apiFetch } from "@/lib/ui/api";
import { useApiQuery } from "@/lib/ui/use-query";
import { formatDateTime, titleCase } from "@/lib/ui/format";
import type { BlueprintView } from "@/lib/ui/types";

export default function BlueprintDetailPage() {
  const params = useParams<{ id: string; blueprintId: string }>();
  const { id: projectId, blueprintId } = params;
  const loader = useCallback(
    () => apiFetch<BlueprintView>(`/api/blueprints/${blueprintId}`).then((r) => r.data),
    [blueprintId],
  );
  const { data: blueprint, loading, error } = useApiQuery(loader);

  if (loading && !blueprint) return <Loading label="Loading blueprint…" />;
  if (!blueprint) {
    return (
      <div className="space-y-3">
        <Alert tone="error">{error ?? "Blueprint not found."}</Alert>
        <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
          Back to project
        </Link>
      </div>
    );
  }

  const snapshot = blueprint.content.snapshot;
  const narrative = blueprint.content.narrative;
  const isAi = blueprint.generationType === "ai";

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${blueprint.title} (v${blueprint.version})`}
        description={
          <span>
            <Badge tone="neutral">Version {blueprint.version}</Badge>{" "}
            <OriginBadge origin={isAi ? "ai_suggestion" : "human"} />
            {isAi ? <> <Badge tone="ai">AI narrative — pending human review</Badge></> : null}
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {" "}· generated {formatDateTime(blueprint.createdAt)}
              {blueprint.sourceBlueprintId ? " · regeneration of an earlier version" : ""}
            </span>
          </span>
        }
        actions={
          <Link href={`/projects/${projectId}`} className="text-sm text-sky-700 underline dark:text-sky-300">
            Back to project
          </Link>
        }
      />

      <Alert tone="info">
        This blueprint is an immutable snapshot assembled from actual stored project records. Sections with no recorded data
        are listed as <strong>missing</strong> — they are never filled with invented facts.
      </Alert>

      {snapshot.missing.length > 0 ? (
        <Alert tone="warning">
          Missing recorded information: {snapshot.missing.map(titleCase).join(", ")}.
        </Alert>
      ) : null}

      {narrative ? (
        <Card title="AI narrative" subtitle={`Model ${narrative.modelId} · prompt ${narrative.promptVersion}. Grounded strictly in the snapshot below; suggestions require human validation.`}>
          <div className="space-y-3 text-sm">
            <div><h3 className="font-semibold">Executive summary</h3><p className="whitespace-pre-wrap">{narrative.output.executiveSummary}</p></div>
            <div><h3 className="font-semibold">Value proposition</h3><p className="whitespace-pre-wrap">{narrative.output.valueProposition}</p></div>
            <div><h3 className="font-semibold">Functional overview</h3><p className="whitespace-pre-wrap">{narrative.output.functionalOverview}</p></div>
            <div><h3 className="font-semibold">Technical considerations</h3><p className="whitespace-pre-wrap">{narrative.output.technicalConsiderations}</p></div>
            {narrative.output.risksAndLimitations.length > 0 ? (
              <div><h3 className="font-semibold">Risks and limitations</h3><ul className="list-disc pl-5">{narrative.output.risksAndLimitations.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            ) : null}
            {narrative.output.assumptions.length > 0 ? (
              <div><h3 className="font-semibold">Assumptions</h3><ul className="list-disc pl-5">{narrative.output.assumptions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            ) : null}
            {narrative.output.unresolvedQuestions.length > 0 ? (
              <div><h3 className="font-semibold">Unresolved questions</h3><ul className="list-disc pl-5">{narrative.output.unresolvedQuestions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            ) : null}
            {narrative.output.recommendedNextSteps.length > 0 ? (
              <div><h3 className="font-semibold">Recommended next steps (suggestions)</h3><ul className="list-disc pl-5">{narrative.output.recommendedNextSteps.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            ) : null}
            <div className="rounded-md border border-neutral-200 p-2 text-xs dark:border-neutral-800">
              <strong>Provenance</strong>
              <p>Provided by user: {narrative.output.provenance.providedByUser.join("; ") || "—"}</p>
              <p>AI inferences: {narrative.output.provenance.aiInferences.join("; ") || "—"}</p>
              <p>Unknowns: {narrative.output.provenance.unknowns.join("; ") || "—"}</p>
              <p>Needs validation: {narrative.output.provenance.needsValidation.join("; ") || "—"}</p>
            </div>
          </div>
        </Card>
      ) : (
        <Alert tone="info">This version is a deterministic snapshot without an AI narrative.</Alert>
      )}

      <Card title="Recorded project snapshot" subtitle={`Snapshot taken ${formatDateTime(snapshot.generatedAt)}. Every section references real record ids.`}>
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="font-semibold">Project</h3>
            <p>{snapshot.project.name} — {titleCase(snapshot.project.status)}</p>
            {snapshot.project.description ? <p className="text-neutral-600 dark:text-neutral-400">{snapshot.project.description}</p> : null}
          </div>

          <div>
            <h3 className="font-semibold">Original idea</h3>
            {snapshot.originalIdea ? (
              <div>
                <p className="font-medium">{snapshot.originalIdea.title} <span className="text-xs text-neutral-500">v{snapshot.originalIdea.versionNumber ?? "?"}</span></p>
                <p className="whitespace-pre-wrap text-neutral-700 dark:text-neutral-300">{snapshot.originalIdea.rawIdea}</p>
                {snapshot.originalIdea.targetUsers ? <p className="text-neutral-600 dark:text-neutral-400">Target users: {snapshot.originalIdea.targetUsers}</p> : null}
                <p className="text-xs text-neutral-500">source: idea {snapshot.originalIdea.id}{snapshot.originalIdea.ideaVersionId ? `, version ${snapshot.originalIdea.ideaVersionId}` : ""}</p>
              </div>
            ) : <p className="text-neutral-500">Not recorded.</p>}
          </div>

          <div>
            <h3 className="font-semibold">Problem definition</h3>
            {snapshot.problemDefinition ? (
              <div>
                <p>{snapshot.problemDefinition.problemStatement}</p>
                <p className="text-neutral-600 dark:text-neutral-400">{snapshot.problemDefinition.coreProblem}</p>
                <p className="text-xs text-neutral-500">source: analysis {snapshot.problemDefinition.analysisId} · review status {titleCase(snapshot.problemDefinition.reviewStatus)}</p>
              </div>
            ) : <p className="text-neutral-500">Not recorded.</p>}
          </div>

          <div>
            <h3 className="font-semibold">Idea DNA</h3>
            {snapshot.ideaDna ? (
              <div>
                <p>{snapshot.ideaDna.corePurpose}</p>
                <p className="text-neutral-600 dark:text-neutral-400">{snapshot.ideaDna.fundamentalMechanism}</p>
                <p className="text-xs text-neutral-500">source: analysis {snapshot.ideaDna.analysisId} · review status {titleCase(snapshot.ideaDna.reviewStatus)}</p>
              </div>
            ) : <p className="text-neutral-500">Not recorded.</p>}
          </div>

          <div>
            <h3 className="font-semibold">Selected concept</h3>
            {snapshot.selectedConcept ? (
              <div>
                <p className="font-medium">{snapshot.selectedConcept.title}</p>
                <p className="whitespace-pre-wrap text-neutral-700 dark:text-neutral-300">{snapshot.selectedConcept.description}</p>
                <p className="text-xs text-neutral-500">source: concept {snapshot.selectedConcept.id}</p>
              </div>
            ) : <p className="text-neutral-500">No concept selected.</p>}
          </div>

          {snapshot.alternativeConcepts.length > 0 ? (
            <div>
              <h3 className="font-semibold">Alternative concepts ({snapshot.alternativeConcepts.length})</h3>
              <ul className="list-disc pl-5">
                {snapshot.alternativeConcepts.map((c) => (
                  <li key={c.id}>{c.title} <Badge tone="neutral">{titleCase(c.status)}</Badge> <OriginBadge origin={c.origin} /></li>
                ))}
              </ul>
            </div>
          ) : null}

          {snapshot.keyDecisions.length > 0 ? (
            <div>
              <h3 className="font-semibold">Key decisions ({snapshot.keyDecisions.length})</h3>
              <ul className="list-disc pl-5">
                {snapshot.keyDecisions.map((d) => (
                  <li key={d.id}><strong>{d.title}</strong>{d.outcome ? ` (${titleCase(d.outcome)})` : ""} — {d.rationale}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div>
            <h3 className="font-semibold">Evaluation results ({snapshot.evaluationResults.length})</h3>
            {snapshot.evaluationResults.length === 0 ? <p className="text-neutral-500">Not recorded.</p> : (
              <ul className="list-disc pl-5">
                {snapshot.evaluationResults.map((e) => (
                  <li key={e.id}>
                    {e.title} <Badge tone={e.dataClassification === "verified_fact" ? "success" : e.dataClassification === "ai_prediction" ? "ai" : "neutral"}>{titleCase(e.dataClassification)}</Badge>
                    {e.score !== null ? ` · score ${e.score}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-semibold">Supporting evidence ({snapshot.supportingEvidence.length})</h3>
            {snapshot.supportingEvidence.length === 0 ? <p className="text-neutral-500">Not recorded.</p> : (
              <ul className="list-disc pl-5">
                {snapshot.supportingEvidence.map((e) => (
                  <li key={e.id}>{e.title} <Badge tone={e.stance === "contradicts" ? "danger" : "neutral"}>{titleCase(e.stance)}</Badge> <Badge tone={e.verificationStatus === "verified" ? "success" : "warning"}>{titleCase(e.verificationStatus)}</Badge></li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-semibold">References ({snapshot.referenceSources.length}) &amp; extracted elements ({snapshot.extractedElements.length})</h3>
            {snapshot.referenceSources.length === 0 ? <p className="text-neutral-500">Not recorded.</p> : (
              <ul className="list-disc pl-5">
                {snapshot.referenceSources.map((r) => (
                  <li key={r.id}>{r.title} <Badge tone={r.status === "approved" ? "success" : "warning"}>{titleCase(r.status)}</Badge></li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="font-semibold">Creative lineage summary</h3>
            <p>{snapshot.creativeLineageSummary.nodeCount} nodes · {snapshot.creativeLineageSummary.edgeCount} edges</p>
            <p className="text-xs text-neutral-500">
              {Object.entries(snapshot.creativeLineageSummary.nodeTypes).map(([type, count]) => `${titleCase(type)}: ${count}`).join(" · ") || "No lineage nodes."}
            </p>
          </div>

          <div>
            <h3 className="font-semibold">Source records used ({snapshot.sourceRefs.length})</h3>
            <p className="break-all text-xs text-neutral-500">
              {snapshot.sourceRefs.map((s) => `${s.table}:${s.id.slice(0, 8)}`).join(" · ")}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
