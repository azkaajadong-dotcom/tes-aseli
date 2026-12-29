"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ArrowUp, ExternalLink, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { toast } from "@/components/ui/toast";
import { AIProposal, DemoAINote } from "@/components/domain/ai-proposal";
import { AIMark } from "@/components/domain/user-chip";
import { TraceText } from "@/components/domain/trace-id";
import { projectCounts } from "@/lib/store/derive";
import { useCan, usePreferences, useProject, useUsers } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { ID } from "@/lib/store/types";
import type { AssistantQueryDto } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const EMPTY_ASSISTANT_HISTORY: AssistantQueryDto[] = [];
interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  query?: AssistantQueryDto;
  failed?: boolean;
}

const QUICK_PROMPTS: { key: "summarize" | "gaps" | "compare" | "explain" | "improve" | "blueprint" }[] = [
  { key: "summarize" },
  { key: "gaps" },
  { key: "compare" },
  { key: "explain" },
  { key: "improve" },
  { key: "blueprint" },
];

/** Renders assistant text: "- " lines become a list; trace ids become links. */
function AssistantText({ text, projectId }: { text: string; projectId: ID }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="my-1 list-disc space-y-1 pl-5">
        {bullets.map((b, i) => (
          <li key={i}>
            <TraceText text={b} projectId={projectId} />
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  lines.forEach((line, i) => {
    if (line.startsWith("- ")) bullets.push(line.slice(2));
    else {
      flush(`ul-${i}`);
      if (line.trim())
        blocks.push(
          <p key={`p-${i}`}>
            <TraceText text={line} projectId={projectId} />
          </p>,
        );
    }
  });
  flush("ul-end");
  return <div className="space-y-2">{blocks}</div>;
}

export function AssistantPanel({ projectId, onClose, className }: { projectId: ID; onClose: () => void; className?: string }) {
  const router = useRouter();
  const t = useTranslations("App.Domain.assistant");
  const tQuick = useTranslations("App.Domain.quick");
  const tPeople = useTranslations("App.Domain.people");
  const tBlueprint = useTranslations("MetaLabels.blueprintSection");
  const project = useProject(projectId);
  const users = useUsers();
  const { aiAssistantEnabled } = usePreferences();
  const askAssistant = useAppStore((s) => s.askAssistant);
  const historyQueries = useAppStore((s) => s.details[projectId]?.assistantHistory ?? EMPTY_ASSISTANT_HISTORY);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadedHistory, setLoadedHistory] = useState(false);

  if (!project) return null;
  const counts = projectCounts(project);

  // Show the stored assistant history (newest first from the backend) on first open.
  const visibleMessages: Message[] = messages.length
    ? messages
    : loadedHistory
      ? []
      : historyQueries
          .slice()
          .reverse()
          .map((q) => ({ id: 0, role: "assistant" as const, text: q.output.answer, query: q }));

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    const id = messages.length;
    setLoadedHistory(true);
    setMessages((m) => [...m, { id, role: "user", text: message }]);
    setDraft("");
    setBusy(true);
    try {
      // The backend requires an Idempotency-Key per logical request; the store generates one per call.
      const query = await askAssistant(projectId, message);
      setMessages((m) => [...m, { id: id + 1, role: "assistant", text: query.output.answer, query }]);
    } catch (error) {
      setMessages((m) => [
        ...m,
        { id: id + 1, role: "assistant", text: `${t("error")} ${error instanceof Error ? error.message : ""}`.trim(), failed: true },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={t("panelAria")} className={cn("flex h-full min-h-0 flex-col bg-raised", className)}>
      <header className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-3">
        <AIMark size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-body font-semibold text-fg">
            {t("title")}
            <Badge tone="brand" size="sm" className="border border-dashed border-border-ai">
              {t("demoBadge")}
            </Badge>
          </h2>
          <p className="truncate text-caption text-fg-secondary">
            {t("reads", { title: project.title, references: counts.references, concepts: counts.concepts, decisions: counts.decisions })}
          </p>
        </div>
        <IconButton label={t("close")} icon={X} size="sm" onClick={onClose} tooltip={false} />
      </header>

      {!aiAssistantEnabled ? (
        <div className="m-4 rounded-md border border-border bg-sunken p-4 text-small text-fg">
          {t("disabled")}{" "}
          <Link href="/settings?tab=ai" className="font-semibold text-brand underline-offset-4 hover:underline">
            {t("enableLink")}
          </Link>
          .
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite" aria-busy={busy}>
            {visibleMessages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-small text-fg">{t("intro")}</p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q.key}
                      type="button"
                      onClick={() => ask(tQuick(q.key))}
                      className="rounded-full border border-border-strong bg-surface px-3 py-1.5 text-small font-medium text-fg hover:border-border-control hover:bg-hover pointer-coarse:min-h-11"
                    >
                      {tQuick(q.key)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {visibleMessages.map((m, index) =>
              m.role === "user" ? (
                <div key={`${index}-${m.id}`} className="flex justify-end">
                  <div className="max-w-[85%] rounded-md rounded-br-xs bg-brand-soft px-3 py-2 text-small text-brand-soft-fg">
                    <span className="sr-only">{t("youSaid")}</span>
                    {m.text}
                  </div>
                </div>
              ) : (
                <div key={`${index}-${m.id}`} className="flex gap-2">
                  <AIMark size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="rounded-md rounded-tl-xs border border-dashed border-border-ai bg-brand-subtle px-3 py-2 text-small text-fg">
                      <p className="mb-1 text-caption font-semibold text-fg-secondary">{t("demoAssistant")}</p>
                      {m.query ? <p className="mb-1 text-caption text-fg-secondary">{m.query.question}</p> : null}
                      <AssistantText text={m.text} projectId={projectId} />
                      {m.query && m.query.output.citations.length ? (
                        <div className="mt-2 border-t border-border pt-2">
                          <p className="text-caption font-semibold text-fg-secondary">{t("citationsTitle")}</p>
                          <ul className="mt-1 space-y-0.5">
                            {m.query.output.citations.map((c, i) => (
                              <li key={`${c.sourceType}-${c.sourceId}-${i}`} className="text-caption text-fg-secondary">
                                {c.sourceType} · {c.sourceId.slice(0, 8)} — {c.note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {m.query && m.query.output.limitations.length ? (
                        <div className="mt-2 border-t border-border pt-2">
                          <p className="text-caption font-semibold text-fg-secondary">{t("limitationsTitle")}</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-caption text-fg-secondary">
                            {m.query.output.limitations.map((l, i) => (
                              <li key={i}>{l}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {m.query ? (
                        <p className="mt-2 text-caption text-fg-secondary">
                          {t("confidenceLabel", { level: m.query.output.confidence.level })} — {m.query.output.confidence.rationale}
                        </p>
                      ) : null}
                      {m.query && m.query.contextTruncated ? <p className="mt-1 text-caption text-fg-secondary">{t("contextTruncated")}</p> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/projects/${projectId}/blueprint`}>
                          {t("openBlueprint")}
                          <ExternalLink aria-hidden />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              ),
            )}
            {busy ? (
              <div className="flex items-center gap-2 text-small text-fg-secondary" role="status">
                <AIMark size="sm" />
                <span className="flex items-center gap-1">
                  {t("reading")}
                  <span className="inline-flex gap-0.5" aria-hidden>
                    <span className="size-1 animate-shimmer rounded-full bg-fg-secondary" />
                    <span className="size-1 animate-shimmer rounded-full bg-fg-secondary [animation-delay:150ms]" />
                    <span className="size-1 animate-shimmer rounded-full bg-fg-secondary [animation-delay:300ms]" />
                  </span>
                </span>
              </div>
            ) : null}
          </div>

          <form
            className="shrink-0 space-y-2 border-t border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
          >
            <label htmlFor="assistant-input" className="sr-only">
              {t("inputLabel")}
            </label>
            <div className="flex items-end gap-2 rounded-sm border border-border-control bg-surface p-1.5 focus-within:border-brand focus-within:outline-2 focus-within:outline-ring">
              <textarea
                id="assistant-input"
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void ask(draft);
                  }
                }}
                placeholder={t("placeholder")}
                className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-base text-fg outline-none placeholder:text-fg-secondary md:text-small"
              />
              <IconButton type="submit" label={t("send")} icon={ArrowUp} variant="primary" size="sm" disabled={!draft.trim() || busy} tooltip={false} />
            </div>
            <DemoAINote />
          </form>
        </>
      )}
    </section>
  );
}

/** Button that opens the assistant from a project header. */
export function AssistantToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = useTranslations("App.Domain.assistant");
  return (
    <Button variant="soft" size="sm" leadingIcon={Sparkles} onClick={onToggle} aria-expanded={open} aria-controls="project-assistant">
      {open ? t("hide") : t("ask")}
    </Button>
  );
}
