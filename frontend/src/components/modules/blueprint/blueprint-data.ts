import { BLUEPRINT_SECTIONS } from "@/lib/store/core";
import type { BlueprintSection, Project, UserProfile } from "@/lib/store/types";

/** Helpers for the Innovation Blueprint: live data extraction, Markdown export, preview text. */

export const LIVE_SECTIONS = new Set(["references", "transformations", "decisions", "testing", "impact", "risks"]);

export function sectionMeta(key: string) {
  return BLUEPRINT_SECTIONS.find((s) => s.key === key);
}

/**
 * UI-only strings produced by this data helper. `liveDataLines` and the exported
 * Markdown/JSON document stay English (they are the exported document body); these
 * fallbacks are the English defaults for render sites that can translate.
 */
export const BLUEPRINT_UI_FALLBACKS = {
  nameUnknown: "Unknown",
  nameYou: "You",
  nameTeamMember: "A team member",
  statusReviewed: "Reviewed",
  statusDraft: "Draft",
  statusEmpty: "Empty",
} as const;

function nameOf(users: Record<string, UserProfile>, id: string | undefined, meId: string | undefined) {
  if (!id) return BLUEPRINT_UI_FALLBACKS.nameUnknown;
  if (id === meId) return BLUEPRINT_UI_FALLBACKS.nameYou;
  const u = users[id];
  if (!u) return BLUEPRINT_UI_FALLBACKS.nameTeamMember;
  return u.isSample ? `${u.name} (sample)` : u.name;
}

export function sourceLine(r: Project["references"][number]) {
  const parts = [r.source.author, r.source.name, r.source.url].filter(Boolean);
  return parts.length ? parts.join(" — ") : "Source not provided";
}

/** Markdown lines for the live data of a section. Always reflects stored project data only. */
export function liveDataLines(key: string, project: Project, users: Record<string, UserProfile>, meId: string | undefined): string[] {
  switch (key) {
    case "references": {
      const kept = project.references.filter((r) => r.review.status === "accepted");
      if (!kept.length) return ["_No references have been kept yet._"];
      return kept.map((r) => `- **${r.traceId}** ${r.title} — ${sourceLine(r)}. Viewing: ${r.license.viewing}; reuse: ${r.license.reuse}.`);
    }
    case "transformations": {
      if (!project.transformations.length) return ["_No transformations are recorded yet._"];
      return project.transformations.map((t) => {
        const outs = t.outputConceptIds.map((id) => project.concepts.find((c) => c.id === id)?.traceId).filter(Boolean).join(", ");
        return `- **${t.traceId}** (${t.type}${t.origin === "ai" ? ", AI-proposed" : ""}): ${t.title}. ${t.rationale}${outs ? ` → ${outs}` : ""}`;
      });
    }
    case "decisions": {
      if (!project.decisions.length) return ["_No decisions are recorded yet._"];
      return project.decisions.map((d) => {
        const subject = d.subject.type === "concept" ? project.concepts.find((c) => c.id === d.subject.id) : undefined;
        return `- **${d.traceId}** ${d.title} — ${d.outcome.replace("-", " ")}${subject ? ` ${subject.traceId}` : ""}, by ${nameOf(users, d.decidedBy, meId)}. Why: ${d.rationale}`;
      });
    }
    case "testing": {
      if (!project.tests.length) return ["_No tests are planned yet._"];
      const lines: string[] = [];
      for (const t of project.tests) {
        lines.push(`- **${t.traceId}** ${t.title} (${t.status}, ${t.method}). Hypothesis: ${t.hypothesis}`);
        for (const e of project.evidence.filter((x) => x.testId === t.id)) lines.push(`  - ${e.traceId} [${e.basis}] ${e.title}`);
      }
      return lines;
    }
    case "impact": {
      const measured = project.evidence.filter((e) => e.basis === "measured");
      const assumed = project.evidence.filter((e) => e.basis === "ai-assumption" || e.basis === "estimate");
      const lines = ["**Measured so far**"];
      lines.push(...(measured.length ? measured.map((e) => `- ${e.traceId} ${e.title}`) : ["- Nothing measured yet."]));
      lines.push("", "**Assumed, not verified**");
      lines.push(...(assumed.length ? assumed.map((e) => `- ${e.traceId} ${e.title} (${e.basis})`) : ["- No assumptions recorded."]));
      return lines;
    }
    case "risks": {
      const risks = project.risks.filter((r) => r.review.status !== "dismissed");
      if (!risks.length) return ["_No risks are recorded yet._"];
      return risks.map((r) => `- **${r.traceId}** ${r.title} — likelihood ${r.likelihood}, impact ${r.impact}${r.mitigation ? `. Mitigation: ${r.mitigation}` : ""}`);
    }
    default:
      return [];
  }
}

export interface ExportOptions {
  includeLiveData: boolean;
  includeProvenance: boolean;
  includeSampleNotice: boolean;
}

/** Full Markdown document of the blueprint. */
export function buildBlueprintMarkdown(project: Project, users: Record<string, UserProfile>, meId: string | undefined, options: ExportOptions, exportedAt: string): string {
  const b = project.blueprint;
  const lines: string[] = [];
  lines.push(`# ${b.title}`, "");
  lines.push(`**Project:** ${project.title}  `);
  lines.push(`**Exported:** ${exportedAt}  `);
  lines.push(`**Status:** ${b.sections.filter((s) => s.status === "reviewed").length} of ${b.sections.length} sections reviewed`);
  if (options.includeSampleNotice && project.isSample) {
    lines.push("", "> **Sample project.** People, measurements and feedback in this document are illustrative — not real research or real people.");
  }
  lines.push("", "## Contents", "");
  b.sections.forEach((s, i) => lines.push(`${i + 1}. ${s.title}`));
  for (const s of b.sections) {
    lines.push("", `## ${s.title}`, "");
    lines.push(s.content.trim() ? s.content.trim() : "_Not written yet._");
    if (options.includeLiveData && LIVE_SECTIONS.has(s.key)) {
      const live = liveDataLines(s.key, project, users, meId);
      if (live.length) lines.push("", "### Live from project data", "", ...live);
    }
  }
  if (options.includeProvenance) {
    lines.push("", "---", "", "### Provenance notes", "");
    lines.push("- AI output in this project comes from the backend AI service. It is always a proposal that a person reviewed.");
    lines.push("- Evidence is labeled by basis: measured, user feedback, AI assumption or estimate. The four kinds are never combined into a score.");
    lines.push("- Trace IDs (e.g. REF-01, DEC-03, EV-02) refer to nodes in the project's Creative Lineage.");
  }
  return lines.join("\n") + "\n";
}

export function buildBlueprintJson(project: Project, users: Record<string, UserProfile>, meId: string | undefined, options: ExportOptions, exportedAt: string) {
  return JSON.stringify(
    {
      exportedAt,
      note: "KARSAVENA blueprint export. Built from stored project data only.",
      sampleNotice: options.includeSampleNotice && project.isSample ? "Sample project — illustrative data, not real research." : undefined,
      blueprint: {
        title: project.blueprint.title,
        sections: project.blueprint.sections.map((s) => ({
          key: s.key,
          title: s.title,
          status: s.status,
          content: s.content,
          liveData: options.includeLiveData && LIVE_SECTIONS.has(s.key) ? liveDataLines(s.key, project, users, meId) : undefined,
        })),
      },
      project: { id: project.id, title: project.title, summary: project.summary, isSample: project.isSample },
      provenanceNotes: options.includeProvenance
        ? [
            "AI output comes from the backend AI service; proposals require human review.",
            "Evidence basis is always one of: measured, user-feedback, ai-assumption, estimate.",
          ]
        : undefined,
    },
    null,
    2,
  );
}

export function sectionStatusLabel(s: BlueprintSection) {
  return s.status === "reviewed" ? BLUEPRINT_UI_FALLBACKS.statusReviewed : s.status === "draft" ? BLUEPRINT_UI_FALLBACKS.statusDraft : BLUEPRINT_UI_FALLBACKS.statusEmpty;
}
