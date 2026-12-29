"use client";

import { useState, type ReactNode } from "react";
import {
  BadgeCheck,
  Check,
  CircleDashed,
  FlaskConical,
  MessageSquareQuote,
  PenLine,
  RotateCcw,
  Ruler,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Section } from "./section-shell";

const EVOLUTION_STAGES = [
  "Raw idea",
  "Analysis",
  "References",
  "Extraction",
  "Transformation",
  "Alternatives",
  "Decisions",
  "Testing",
  "Iteration",
  "Blueprint",
] as const;

const CURRENT_STAGE = 4;

/** Small mono trace chip on a sunken fill. Clicking opens the node in Creative Lineage. */
function TraceChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded-xs bg-sunken px-1.5 font-mono text-caption font-medium text-fg-secondary">
      {children}
    </span>
  );
}

/** Dashed provenance mark: not yet confirmed by a person. */
function DashedMark({
  icon: Icon,
  children,
  tint = true,
}: {
  icon: LucideIcon;
  children: ReactNode;
  tint?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-xs border border-dashed border-border-ai px-2 text-caption font-semibold text-brand-soft-fg",
        tint && "bg-brand-subtle",
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      {children}
    </span>
  );
}

const PROVENANCE_ROWS: { mark: string; example: ReactNode; meaning: string }[] = [
  {
    mark: "Trace ID",
    example: (
      <span className="flex flex-wrap items-center gap-1.5">
        <TraceChip>REF-03</TraceChip>
        <TraceChip>EL-07</TraceChip>
        <TraceChip>DEC-01</TraceChip>
      </span>
    ),
    meaning: "A traceable artifact. Selecting it opens that node in Creative Lineage.",
  },
  {
    mark: "Human",
    example: (
      <span className="flex flex-wrap items-center gap-2">
        <Badge tone="outline" icon={PenLine}>
          Human
        </Badge>
        <span className="inline-flex items-center gap-1.5 text-caption text-fg-secondary">
          <Avatar name="Nadia Putri" size="xs" />
          Nadia Putri
        </span>
      </span>
    ),
    meaning: "Written or decided by a person. Solid outline, author avatar.",
  },
  {
    mark: "AI proposal",
    example: <DashedMark icon={Sparkles}>AI suggestion · Demo</DashedMark>,
    meaning: "Produced by AI and not yet approved. Dashed outline, brand-subtle fill, Sparkles icon and an explicit label.",
  },
  {
    mark: "Accepted",
    example: (
      <Badge tone="outline" icon={BadgeCheck}>
        Accepted by Nadia
      </Badge>
    ),
    meaning: "An AI proposal a person approved. Solid outline, attributed to the person.",
  },
  {
    mark: "Measured",
    example: (
      <Badge tone="outline" icon={Ruler}>
        Measured
      </Badge>
    ),
    meaning: "Evidence measured in a real test.",
  },
  {
    mark: "User feedback",
    example: (
      <Badge tone="outline" icon={MessageSquareQuote}>
        User feedback
      </Badge>
    ),
    meaning: "What testers or users said.",
  },
  {
    mark: "AI assumption",
    example: (
      <DashedMark icon={Sparkles} tint={false}>
        AI assumption
      </DashedMark>
    ),
    meaning: "AI-generated reasoning that is still unverified. Dashed outline.",
  },
  {
    mark: "Estimate",
    example: (
      <Badge tone="outline" icon={CircleDashed}>
        Estimate
      </Badge>
    ),
    meaning: "An unverified estimate made by a person.",
  },
  {
    mark: "Sample",
    example: (
      <Badge tone="outline" icon={FlaskConical}>
        Sample
      </Badge>
    ),
    meaning: "Seeded illustrative data — not real research or real people.",
  },
];

const SHOULD_FEEL = [
  "Linear's clarity, Notion's document calm and Heptabase's visual thinking.",
  "A working tool first: every screen helps someone move a project forward.",
  "A calm, credible marketing site around it — plain copy, no hype, no invented proof.",
  "Provenance on every artifact: where it came from and who confirmed it.",
];

const NEVER = [
  "Generic AI-dashboard look: hero-metric tiles, identical icon-title-text grids, glassmorphism.",
  "Gradient text, colored glows, colored side-bars on rounded cards, nested cards.",
  "Uppercase eyebrow labels above headings, emoji as icons, raw hex in components.",
  "AI output that applies itself, overwrites user text or hides its origin.",
];

export function FoundationsSection() {
  const [accepted, setAccepted] = useState(false);

  return (
    <Section
      id="foundations"
      title="Foundations"
      intro="KARSAVENA is a working tool wrapped by a calm, credible marketing site. Two ideas carry through every screen: a provenance language that says where each artifact came from, and an Evolution Track whose progress is derived from stored project data."
    >
      <div className="flex flex-col gap-8">
        <div className="grid gap-4 md:grid-cols-2">
          <Card padding="lg">
            <h3 className="text-h4 text-fg">What it should feel like</h3>
            <ul className="mt-3 flex flex-col gap-2.5">
              {SHOULD_FEEL.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-body text-fg-secondary">
                  <Check aria-hidden className="mt-1 size-4 shrink-0 text-brand" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card padding="lg">
            <h3 className="text-h4 text-fg">What to refuse</h3>
            <ul className="mt-3 flex flex-col gap-2.5">
              {NEVER.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-body text-fg-secondary">
                  <X aria-hidden className="mt-1 size-4 shrink-0 text-fg-secondary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div>
          <h3 className="text-h3 text-fg">Provenance language</h3>
          <p className="mt-1 max-w-[68ch] text-body text-fg-secondary">
            Every artifact shows where it came from, using the same vocabulary on every screen.{" "}
            <strong className="font-semibold text-fg">Dashed means not yet confirmed by a person; solid means confirmed.</strong>{" "}
            Never rely on color alone — every mark carries an icon and a text label.
          </p>

          <TableContainer className="mt-4">
            <Table className="min-w-[600px]">
              <TableCaption srOnly>Provenance marks and how they are rendered</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Mark</TableHead>
                  <TableHead>Example</TableHead>
                  <TableHead>What it means</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {PROVENANCE_ROWS.map((row) => (
                  <TableRow key={row.mark}>
                    <TableHead scope="row" className="align-middle text-fg">
                      {row.mark}
                    </TableHead>
                    <TableCell className="align-middle">{row.example}</TableCell>
                    <TableCell className="align-middle text-small text-fg-secondary">{row.meaning}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Card tone={accepted ? "default" : "ai"} padding="md" className="flex h-full flex-col">
              <CardHeader>
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {accepted ? (
                      <Badge tone="outline" icon={BadgeCheck}>
                        Accepted by you
                      </Badge>
                    ) : (
                      <DashedMark icon={Sparkles}>AI suggestion · Demo</DashedMark>
                    )}
                    <Badge tone="outline" icon={FlaskConical}>
                      Sample
                    </Badge>
                  </div>
                  <CardTitle as="h4">Reframe the onboarding email around one action</CardTitle>
                  <CardDescription>
                    {accepted
                      ? "Accepted by you. The proposal is now a solid, attributed artifact and a new version of the onboarding email."
                      : "Lead with the single next step instead of listing every feature. Written by the offline demo provider from REF-03 and EL-07."}
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-small text-fg-secondary">
                  {accepted
                    ? "Solid outline, no Sparkles mark, and the person who accepted it is named. The original AI proposal stays in version history."
                    : "Dashed outline, brand-subtle fill, Sparkles icon and a text label. Nothing changes until a person accepts it."}
                </p>
              </CardContent>
              <CardFooter className="flex-wrap">
                {accepted ? (
                  <Button size="sm" variant="secondary" leadingIcon={RotateCcw} onClick={() => setAccepted(false)}>
                    Reset demo
                  </Button>
                ) : (
                  <>
                    <Button size="sm" leadingIcon={Check} onClick={() => setAccepted(true)}>
                      Accept suggestion
                    </Button>
                    <Button size="sm" variant="ghost">
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost">
                      Dismiss
                    </Button>
                  </>
                )}
              </CardFooter>
            </Card>

            <Card padding="md" className="flex h-full flex-col">
              <CardHeader>
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="outline" icon={PenLine}>
                      Human
                    </Badge>
                    <span className="inline-flex items-center gap-1.5 text-caption text-fg-secondary">
                      <Avatar name="Nadia Putri" size="xs" />
                      Nadia Putri
                    </span>
                    <Badge tone="outline" icon={FlaskConical}>
                      Sample
                    </Badge>
                  </div>
                  <CardTitle as="h4">Record the decision: test refill-first onboarding</CardTitle>
                  <CardDescription>
                    Written and decided by a person. Solid outline, author avatar, no AI mark.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-small text-fg-secondary">
                  Solid means confirmed. The decision links back to its evidence{" "}
                  <TraceChip>REF-03</TraceChip> <TraceChip>EL-07</TraceChip> so anyone can trace why the team chose it.
                </p>
              </CardContent>
              <CardFooter>
                <span className="text-caption text-fg-secondary">Solid outline · PenLine icon · author avatar</span>
              </CardFooter>
            </Card>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-start gap-3 text-small text-fg-secondary">
              <span
                aria-hidden="true"
                className="mt-2.5 h-0 w-8 shrink-0 border-t-2 border-dashed border-border-ai"
              />
              <span>
                <strong className="font-semibold text-fg">Dashed</strong> — not yet confirmed by a person. Always paired
                with Sparkles and a text label.
              </span>
            </div>
            <div className="flex items-start gap-3 text-small text-fg-secondary">
              <span aria-hidden="true" className="mt-2.5 h-0 w-8 shrink-0 border-t-2 border-border-control" />
              <span>
                <strong className="font-semibold text-fg">Solid</strong> — confirmed by a person or measured in a real
                test. The label and icon carry the meaning, not the border color.
              </span>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-h3 text-fg">Evolution track</h3>
          <Card padding="lg" className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-h4 text-fg">Ten stages, derived from stored data</h4>
              <Badge tone="outline" icon={FlaskConical}>
                Sample
              </Badge>
            </div>
            <p className="mt-2 max-w-[68ch] text-body text-fg-secondary">
              Stage progress is derived from stored project data — never set by hand. Adding references, extracting
              insights or accepting an alternative moves the track forward. This sample is at stage 5, Transformation.
            </p>
            <ol className="mt-5 flex flex-wrap gap-2" aria-label="Evolution track stages">
              {EVOLUTION_STAGES.map((stage, index) => {
                const state =
                  index < CURRENT_STAGE ? "completed" : index === CURRENT_STAGE ? "current" : "upcoming";
                return (
                  <li
                    key={stage}
                    aria-current={state === "current" ? "step" : undefined}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-small",
                      state === "completed" && "border-border bg-surface text-fg-secondary",
                      state === "current" && "border-brand bg-brand-subtle font-semibold text-fg",
                      state === "upcoming" && "border-border bg-surface text-fg-secondary",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "tabular flex size-5 shrink-0 items-center justify-center rounded-full text-caption font-semibold",
                        state === "completed" && "bg-brand-solid text-on-brand",
                        state === "current" && "bg-brand-solid text-on-brand",
                        state === "upcoming" && "border border-border-control bg-surface text-fg-secondary",
                      )}
                    >
                      {state === "completed" ? <Check className="size-3" /> : index + 1}
                    </span>
                    <span>
                      {state === "completed" ? <span className="sr-only">Completed: </span> : null}
                      {state === "current" ? <span className="sr-only">Current stage: </span> : null}
                      {stage}
                    </span>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
      </div>
    </Section>
  );
}
