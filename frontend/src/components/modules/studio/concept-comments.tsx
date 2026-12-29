"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { RelativeTime } from "@/components/domain/relative-time";
import { UserChip } from "@/components/domain/user-chip";
import { useCan } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import type { Comment, Concept, ID } from "@/lib/store/types";

function makeCommentSchema(messages: { short: string; long: string }) {
  return z.object({
    body: z.string().trim().min(2, messages.short).max(600, messages.long),
  });
}

type CommentFormValues = z.infer<ReturnType<typeof makeCommentSchema>>;

export interface ConceptCommentsProps {
  projectId: ID;
  concept: Concept;
  /** All comments on the concept entity (from project.comments). */
  comments: Comment[];
}

/**
 * Comment thread for one concept: oldest first, with a validated add form.
 * Gated by the "comment" capability; every project member can comment.
 */
export function ConceptComments({ projectId, concept, comments }: ConceptCommentsProps) {
  const t = useTranslations("App.Studio.comments");
  const addComment = useAppStore((s) => s.addComment);
  const canComment = useCan(projectId, "comment");
  const schema = useMemo(() => makeCommentSchema({ short: t("errors.short"), long: t("errors.long") }), [t]);
  const form = useForm<CommentFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { body: "" },
  });
  const body = form.watch("body") ?? "";
  const ordered = [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const onSubmit = form.handleSubmit((values) => {
    void addComment(projectId, { type: "concept", id: concept.id }, values.body.trim())
      .then(() => {
        toast.success(t("toastAdded"), { description: t("toastAddedDesc", { traceId: concept.traceId }) });
        form.reset({ body: "" });
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : String(error)));
  });

  return (
    <div>
      {ordered.length ? (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {ordered.map((comment) => (
            <li key={comment.id} className="p-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <UserChip userId={comment.authorId} size="xs" />
                <RelativeTime date={comment.createdAt} className="text-caption text-fg-secondary" />
              </div>
              <p className="mt-1.5 whitespace-pre-line text-body text-fg">{comment.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-fg-secondary">{t("empty")}</p>
      )}

      {canComment ? (
        <form onSubmit={onSubmit} noValidate className="mt-4 space-y-2">
          <Field
            label={t("label", { traceId: concept.traceId })}
            error={form.formState.errors.body?.message}
            counter={{ value: body.length, max: 600 }}
          >
            <Textarea
              {...form.register("body")}
              autoResize
              minRows={2}
              placeholder={t("placeholder")}
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" size="sm" leadingIcon={Send} loading={form.formState.isSubmitting}>
              {t("submit")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-3 text-caption text-fg-secondary">{t("roleCannot")}</p>
      )}
    </div>
  );
}
