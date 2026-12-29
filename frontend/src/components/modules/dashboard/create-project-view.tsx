"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Check, FolderPlus, Lightbulb, UsersRound } from "lucide-react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/layout/page";
import { ProjectMark } from "@/components/layout/project-mark";
import { TINT_OPTIONS } from "@/components/layout/project-settings-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Fieldset } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioCard, RadioCardGroup } from "@/components/ui/radio-group";
import { Stepper } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useCurrentUser } from "@/lib/store/hooks";
import { useAppStore } from "@/lib/store/store";
import { cn } from "@/lib/utils";

function makeSchema(messages: { nameMin: string; nameMax: string; summaryMax: string }) {
  return z.object({
    title: z.string().trim().min(2, messages.nameMin).max(80, messages.nameMax),
    summary: z.string().trim().max(240, messages.summaryMax),
    kind: z.enum(["individual", "team"]),
    visibility: z.enum(["private", "team"]),
    tint: z.enum(["sky", "lavender", "mint", "peach", "pink"]),
    rawIdea: z.string().trim().max(1200),
    problem: z.string().trim().max(600),
    targetUsers: z.string().trim().max(400),
    expectedOutcome: z.string().trim().max(400),
    limitations: z.string().trim().max(400),
  });
}
type Values = z.infer<ReturnType<typeof makeSchema>>;

export function CreateProjectView() {
  const t = useTranslations("App.Overview.create");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const user = useCurrentUser();
  const createProject = useAppStore((s) => s.createProject);
  const [step, setStep] = useState(0);
  const [created, setCreated] = useState(false);
  const schema = useMemo(
    () => makeSchema({ nameMin: t("errors.nameMin"), nameMax: t("errors.nameMax"), summaryMax: t("errors.summaryMax") }),
    [t],
  );
  const steps = [
    { id: "basics", label: t("steps.basics"), description: t("steps.basicsDescription") },
    { id: "idea", label: t("steps.idea"), description: t("steps.ideaDescription") },
    { id: "review", label: t("steps.review"), description: t("steps.reviewDescription") },
  ];

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      title: "",
      summary: "",
      kind: "individual",
      visibility: "private",
      tint: "sky",
      rawIdea: "",
      problem: "",
      targetUsers: "",
      expectedOutcome: "",
      limitations: "",
    },
  });
  const v = form.watch();

  const next = async () => {
    const fields: (keyof Values)[][] = [["title", "summary", "kind", "visibility", "tint"], ["rawIdea", "problem", "targetUsers", "expectedOutcome", "limitations"], []];
    const ok = await form.trigger(fields[step]);
    if (ok) setStep((s) => Math.min(2, s + 1));
  };

  const submit = form.handleSubmit((values) => {
    void createProject({
      title: values.title,
      summary: values.summary,
      idea: { rawIdea: values.rawIdea, problem: values.problem, targetUsers: values.targetUsers, expectedOutcome: values.expectedOutcome, limitations: values.limitations },
    })
      .then((id) => {
        setCreated(true);
        toast.success(t("toastCreated"), { description: t("toastCreatedDesc") });
        router.push(`/projects/${id}`);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error));
      });
  });

  return (
    <PageContainer width="narrow">
      <PageHeader
        title={t("title")}
        description={t("description")}
        above={
          <Link href="/projects" className="inline-flex items-center gap-1 text-small font-medium text-fg-secondary hover:text-fg">
            <ArrowLeft className="size-4" aria-hidden /> {t("backToProjects")}
          </Link>
        }
      />

      <div className="mb-6">
        <Stepper steps={steps} current={step} />
      </div>

      <form onSubmit={submit} noValidate>
        <Card padding="lg" className="space-y-6">
          {step === 0 ? (
            <>
              <Field label={t("nameLabel")} required error={form.formState.errors.title?.message} description={t("nameDescription")} counter={{ value: v.title.length, max: 80 }}>
                <Input {...form.register("title")} autoComplete="off" autoFocus placeholder={t("namePlaceholder")} />
              </Field>
              <Field label={t("summaryLabel")} optional error={form.formState.errors.summary?.message} counter={{ value: v.summary.length, max: 240 }}>
                <Textarea {...form.register("summary")} autoResize minRows={2} placeholder={t("summaryPlaceholder")} />
              </Field>
              <Controller
                control={form.control}
                name="kind"
                render={({ field }) => (
                  <Fieldset legend={t("kindLegend")} required>
                    <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-2">
                      <RadioCard value="individual" title={t("kindIndividual")} description={t("kindIndividualDescription")} icon={Lightbulb} />
                      <RadioCard value="team" title={t("kindTeam")} description={t("kindTeamDescription")} icon={UsersRound} />
                    </RadioCardGroup>
                  </Fieldset>
                )}
              />
              {v.kind === "team" ? (
                <Controller
                  control={form.control}
                  name="visibility"
                  render={({ field }) => (
                    <Fieldset legend={t("visibilityLegend")} required>
                      <RadioCardGroup value={field.value} onValueChange={field.onChange} className="grid gap-2 sm:grid-cols-2">
                        <RadioCard value="private" title={t("visibilityPrivate")} description={t("visibilityPrivateDescription")} />
                        <RadioCard value="team" title={t("visibilityTeam")} description={t("visibilityTeamDescription")} />
                      </RadioCardGroup>
                    </Fieldset>
                  )}
                />
              ) : null}
              <Controller
                control={form.control}
                name="tint"
                render={({ field }) => (
                  <Fieldset legend={t("colorLegend")} description={t("colorDescription")}>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("colorLegend")}>
                      {TINT_OPTIONS.map((tint) => (
                        <button
                          key={tint}
                          type="button"
                          role="radio"
                          aria-checked={field.value === tint}
                          aria-label={t(`tints.${tint}`)}
                          onClick={() => field.onChange(tint)}
                          className={cn("rounded-sm p-1 ring-offset-2 ring-offset-surface transition-shadow", field.value === tint ? "ring-2 ring-brand" : "hover:ring-1 hover:ring-border-control")}
                        >
                          <ProjectMark title={v.title || t("colorPreviewTitle")} tint={tint} />
                        </button>
                      ))}
                    </div>
                  </Fieldset>
                )}
              />
            </>
          ) : null}

          {step === 1 ? (
            <>
              <div>
                <h2 className="text-h4 text-fg">{t("ideaHeading")}</h2>
                <p className="mt-1 max-w-[68ch] text-small text-fg-secondary">
                  {t("ideaIntro")}
                </p>
              </div>
              <Field label={t("initialIdeaLabel")} optional error={form.formState.errors.rawIdea?.message} counter={{ value: v.rawIdea.length, max: 1200 }}>
                <Textarea {...form.register("rawIdea")} autoResize minRows={4} maxRows={10} placeholder={t("initialIdeaPlaceholder")} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("problemLabel")} optional error={form.formState.errors.problem?.message} counter={{ value: v.problem.length, max: 600 }}>
                  <Textarea {...form.register("problem")} autoResize minRows={2} placeholder={t("problemPlaceholder")} />
                </Field>
                <Field label={t("usersLabel")} optional error={form.formState.errors.targetUsers?.message}>
                  <Textarea {...form.register("targetUsers")} autoResize minRows={2} placeholder={t("usersPlaceholder")} />
                </Field>
                <Field label={t("outcomeLabel")} optional error={form.formState.errors.expectedOutcome?.message}>
                  <Textarea {...form.register("expectedOutcome")} autoResize minRows={2} placeholder={t("outcomePlaceholder")} />
                </Field>
                <Field label={t("limitationsLabel")} optional error={form.formState.errors.limitations?.message}>
                  <Textarea {...form.register("limitations")} autoResize minRows={2} placeholder={t("limitationsPlaceholder")} />
                </Field>
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-h4 text-fg">{t("reviewHeading")}</h2>
                <p className="mt-1 text-small text-fg-secondary">{t("reviewIntro")}</p>
              </div>
              <dl className="divide-y divide-border rounded-md border border-border">
                {[
                  [t("reviewName"), v.title],
                  [t("reviewSummary"), v.summary || "—"],
                  [t("reviewWorkingStyle"), v.kind === "team" ? t("reviewWorkingTeam", { visibility: t(`visibilityValue.${v.visibility}`) }) : t("reviewWorkingIndividual")],
                  [t("reviewYourIdea"), v.rawIdea || t("reviewNotAdded")],
                  [t("reviewProblem"), v.problem || "—"],
                  [t("reviewUsers"), v.targetUsers || "—"],
                  [t("reviewOutcome"), v.expectedOutcome || "—"],
                  [t("reviewLimitations"), v.limitations || "—"],
                ].map(([k, val]) => (
                  <div key={k} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4">
                    <dt className="text-small font-semibold text-fg-secondary">{k}</dt>
                    <dd className="whitespace-pre-line text-small text-fg">{val}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-caption text-fg-secondary">{t("ownerLine", { name: user?.name ?? t("ownerYou") })}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5">
            {step > 0 ? (
              <Button variant="secondary" leadingIcon={ArrowLeft} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                {tCommon("back")}
              </Button>
            ) : (
              <span />
            )}
            {step < 2 ? (
              <Button trailingIcon={ArrowRight} onClick={next}>
                {tCommon("continue")}
              </Button>
            ) : (
              <Button type="submit" leadingIcon={created ? Check : FolderPlus} loading={form.formState.isSubmitting}>
                {t("submit")}
              </Button>
            )}
          </div>
        </Card>
      </form>
    </PageContainer>
  );
}
