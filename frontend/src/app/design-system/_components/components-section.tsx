"use client";

import { useState } from "react";
import {
  Archive,
  Check,
  CircleCheck,
  Copy,
  FileCheck2,
  Library,
  Lightbulb,
  MessageSquareQuote,
  MoreHorizontal,
  Pencil,
  Plus,
  Ruler,
  Settings,
  Share2,
  Sparkles,
  Trash2,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert } from "@/components/ui/alert";
import { Avatar, AvatarGroup } from "@/components/ui/avatar";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, CheckboxField } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionList } from "@/components/ui/description-list";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { FileUpload, type UploadedFile } from "@/components/ui/file-upload";
import { FilterChip } from "@/components/ui/filter-chip";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress, Stepper } from "@/components/ui/progress";
import { RadioCard, RadioCardGroup, RadioField, RadioGroup } from "@/components/ui/radio-group";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SimpleSelect } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { SwitchField } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TagInput } from "@/components/ui/tag-input";
import { Textarea } from "@/components/ui/textarea";
import { ThemeSelect } from "@/components/ui/theme-select";
import { Tooltip } from "@/components/ui/tooltip";
import { Section, Specimen, StateLabel } from "./section-shell";

const TONES: BadgeTone[] = ["neutral", "brand", "outline", "success", "warning", "danger", "info", "sky", "lavender", "mint", "peach", "pink"];

function ActionsDemo() {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Specimen id="ds-buttons" title="Button" description="One primary per view region.">
        <div className="space-y-4">
          {(["primary", "secondary", "soft", "ghost", "destructive", "link"] as const).map((v) => (
            <div key={v} className="flex flex-wrap items-center gap-2">
              <StateLabel className="w-24 shrink-0">{v}</StateLabel>
              <Button variant={v}>Save version</Button>
              <Button variant={v} leadingIcon={Plus}>New project</Button>
              <Button variant={v} disabled>Disabled</Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <StateLabel className="w-24 shrink-0">loading</StateLabel>
            <Button loading>Save version</Button>
            <Button variant="secondary" loading loadingLabel="Saving…">Save</Button>
            <Button variant="soft" leadingIcon={Sparkles}>Ask assistant</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
            <StateLabel className="w-24 shrink-0">size</StateLabel>
            <Button size="sm">Small · 32</Button>
            <Button size="md">Medium · 40</Button>
            <Button size="lg">Large · 44</Button>
          </div>
        </div>
      </Specimen>
      <div className="space-y-8">
        <Specimen id="ds-icon-buttons" title="IconButton" description="Always has an accessible label; shows it as a tooltip.">
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label="Edit" icon={Pencil} />
            <IconButton label="Duplicate" icon={Copy} variant="secondary" />
            <IconButton label="Share" icon={Share2} variant="soft" />
            <IconButton label="Add" icon={Plus} variant="primary" />
            <IconButton label="Remove" icon={Trash2} variant="ghost" />
            <IconButton label="More" icon={MoreHorizontal} size="sm" />
            <IconButton label="Settings" icon={Settings} size="lg" />
          </div>
          <StateLabel className="mt-3 block">Hover or focus an icon to see its tooltip.</StateLabel>
        </Specimen>
        <Specimen id="ds-badges" title="Badge" description="Icon + text, never colour alone.">
          <div className="flex flex-wrap gap-1.5">
            {TONES.map((t) => (
              <Badge key={t} tone={t}>{t}</Badge>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge icon={Ruler} tone="success">Measured</Badge>
            <Badge icon={MessageSquareQuote} tone="info">User feedback</Badge>
            <Badge icon={Sparkles} tone="brand" className="border border-dashed border-border-ai">AI assumption · Demo</Badge>
            <Badge icon={CircleCheck} tone="warning">Estimate</Badge>
            <Badge size="md" icon={Library} tone="sky">Reference</Badge>
          </div>
        </Specimen>
        <Specimen id="ds-kbd" title="Kbd" description="Keyboard hints.">
          <p className="flex items-center gap-2 text-small text-fg">Press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> to search · <Kbd>Esc</Kbd> to close</p>
        </Specimen>
      </div>
    </div>
  );
}

function FormsDemo() {
  const [tags, setTags] = useState<string[]>(["low-tech", "evaporative cooling"]);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(false);
  const [cat, setCat] = useState("nature");
  const [view, setView] = useState("graph");
  const [check, setCheck] = useState<boolean | "indeterminate">(true);
  const [radio, setRadio] = useState("editor");
  const [radioCard, setRadioCard] = useState("measured");
  const [sw, setSw] = useState(true);
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Specimen id="ds-inputs" title="Inputs" description="Visible labels, helper text, inline errors.">
        <div className="space-y-5">
          <Field label="Project name" required description="Shown on project cards and in the blueprint.">
            <Input defaultValue="Cool Cart" />
          </Field>
          <Field label="Email" optional error="Enter a valid email address.">
            <Input defaultValue="not-an-email" invalid />
          </Field>
          <Field label="Disabled field">
            <Input defaultValue="Read-only in this role" disabled />
          </Field>
          <Field label="Description" required counter={{ value: 86, max: 800 }}>
            <Textarea defaultValue="A street-food cart that keeps drinks and ingredients cool without electricity or bought ice." autoResize minRows={2} />
          </Field>
          <Field label="Search">
            <SearchInput value={search} onValueChange={setSearch} placeholder="Search references…" shortcutHint="Ctrl K" aria-label="Search" />
          </Field>
          <Field label="Category">
            <SimpleSelect
              value={cat}
              onValueChange={setCat}
              aria-label="Category"
              options={[
                { value: "nature", label: "Nature" },
                { value: "technology", label: "Technology" },
                { value: "culture", label: "Culture & tradition" },
              ]}
            />
          </Field>
          <Field label="Tags" optional description="Press Enter or comma to add.">
            <TagInput value={tags} onValueChange={setTags} maxTags={8} suggestions={["biomimicry", "modular", "insulation"]} placeholder="Add a tag…" aria-label="Tags" />
          </Field>
        </div>
      </Specimen>
      <div className="space-y-8">
        <Specimen id="ds-choice" title="Choice controls">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-6">
              <Checkbox checked={check === true} onCheckedChange={setCheck} aria-label="Checked" />
              <Checkbox checked={check === "indeterminate"} onCheckedChange={setCheck} aria-label="Indeterminate" />
              <Checkbox checked={false} onCheckedChange={() => {}} aria-label="Unchecked" />
              <Checkbox disabled checked aria-label="Disabled" />
            </div>
            <CheckboxField label="Also record this as a project outcome" description="Adds an Outcome node to the Creative Lineage graph." checked={check === true} onCheckedChange={setCheck} />
            <RadioGroup value={radio} onValueChange={setRadio} aria-label="Role">
              <RadioField value="editor" label="Editor" description="Develops the idea: concepts, decisions, evidence." />
              <RadioField value="researcher" label="Researcher" description="Adds references, runs tests and records evidence." />
            </RadioGroup>
            <RadioCardGroup value={radioCard} onValueChange={setRadioCard} className="grid gap-2 sm:grid-cols-3">
              <RadioCard value="measured" title="Measured" description="Numbers from a real test." icon={Ruler} />
              <RadioCard value="user-feedback" title="User feedback" description="What a person said." icon={MessageSquareQuote} />
              <RadioCard value="estimate" title="Estimate" description="Your rough guess." icon={CircleCheck} />
            </RadioCardGroup>
            <SwitchField label="Alternative paths" description="Show parked and rejected concepts." checked={sw} onCheckedChange={setSw} />
            <div className="flex flex-wrap items-center gap-1.5">
              <FilterChip pressed={filter} onPressedChange={setFilter} icon={Library} count={6}>References</FilterChip>
              <FilterChip pressed={!filter} onPressedChange={(p) => setFilter(!p)} count={4}>Concepts</FilterChip>
            </div>
            <SegmentedControl aria-label="View" value={view} onValueChange={setView} options={[{ value: "graph", label: "Graph", icon: Share2 }, { value: "list", label: "List" }]} size="sm" />
          </div>
        </Specimen>
        <Specimen id="ds-upload" title="File upload" description="Files stay on the device in this preview.">
          <FileUpload files={files} onFilesChange={setFiles} accept={[".png", ".jpg", ".pdf"]} maxSizeMB={10} maxFiles={3} label="Attach images or PDFs" description="PNG, JPG or PDF up to 10 MB." />
        </Specimen>
      </div>
    </div>
  );
}

function OverlaysDemo() {
  const [confirm, setConfirm] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [menuValue, setMenuValue] = useState("grid");
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Specimen id="ds-overlays" title="Dialogs, sheets, popovers" description="All overlays are portaled and close on Esc.">
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Open dialog</Button>
            </DialogTrigger>
            <DialogContent size="md">
              <DialogHeader>
                <DialogTitle>Record a decision</DialogTitle>
                <DialogDescription>Decisions are made by people and kept with their rationale.</DialogDescription>
              </DialogHeader>
              <DialogBody>
                <p className="text-body text-fg">Dialog body content sits here. Focus is trapped and restored to the trigger on close.</p>
              </DialogBody>
              <DialogFooter>
                <Button variant="secondary">Cancel</Button>
                <Button>Record decision</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button variant="secondary" onClick={() => setConfirm(true)}>Open confirm</Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="secondary">Open sheet (right)</Button>
            </SheetTrigger>
            <SheetContent side="right" size="md">
              <SheetHeader>
                <SheetTitle>Reference details</SheetTitle>
                <SheetDescription>Sheets slide in from the edge and hold longer forms or details.</SheetDescription>
              </SheetHeader>
              <SheetBody><p className="text-body text-fg">Sheet body content.</p></SheetBody>
              <SheetFooter>
                <Button variant="secondary">Close</Button>
                <Button>Save changes</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary">Open popover</Button>
            </PopoverTrigger>
            <PopoverContent>
              <p className="text-body font-semibold text-fg">Quick note</p>
              <p className="mt-1 text-small text-fg-secondary">Popovers are for small, contextual content anchored to a control.</p>
            </PopoverContent>
          </Popover>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary">Open menu</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Layout</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={menuValue} onValueChange={setMenuValue}>
                <DropdownMenuRadioItem value="grid">Grid</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="list">List</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem icon={Pencil}>Edit</DropdownMenuItem>
              <DropdownMenuItem icon={Archive} shortcut="⌘A">Archive</DropdownMenuItem>
              <DropdownMenuItem icon={Trash2} tone="danger">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip content="Tooltips explain icon buttons">
            <Button variant="ghost">Hover me</Button>
          </Tooltip>
        </div>
        <StateLabel className="mt-3 block">Theme: <ThemeSelect showResolved={false} className="mt-2" /></StateLabel>
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          tone="destructive"
          title="Remove REF-03?"
          description="The reference and its extracted elements are removed. This cannot be undone."
          confirmLabel="Remove reference"
          onConfirm={() => setConfirming(true)}
        />
        <StateLabel className="mt-2 block" >{confirming ? "Confirmed." : ""}</StateLabel>
      </Specimen>
      <Specimen id="ds-feedback" title="Feedback" description="Toasts for success, alerts for persistent conditions.">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => toast.success("Saved as idea v3", { description: "The previous version stays in the history." })}>Success toast</Button>
          <Button variant="secondary" onClick={() => toast.error("The draft didn't finish", { description: "Nothing was changed. Try again." })}>Error toast</Button>
          <Button variant="secondary" onClick={() => toast.info("Analysis ready", { action: { label: "View", onClick: () => toast("Opened") } })}>Toast with action</Button>
        </div>
        <div className="mt-4 space-y-3">
          <Alert tone="info" title="Your idea changed since this analysis">This analysis is based on v1; your idea is now v2.</Alert>
          <Alert tone="success" title="Analysis ready">12 suggestions are waiting for your review.</Alert>
          <Alert tone="warning" title="Source not provided">Nobody has recorded where this came from yet.</Alert>
          <Alert tone="danger" title="The evaluator didn't finish" action={<Button size="sm" variant="secondary">Try again</Button>}>Nothing was added to your project.</Alert>
        </div>
      </Specimen>
    </div>
  );
}

function ContentDemo() {
  return (
    <div className="space-y-8">
      <div className="grid gap-8 lg:grid-cols-3">
        <Specimen id="ds-card" title="Card" description="Default, subtle and AI-proposal tones.">
          <div className="space-y-4">
            <Card padding="md">
              <CardHeader>
                <div>
                  <CardTitle as="h4">Default card</CardTitle>
                  <CardDescription>White surface, full border, soft shadow.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="mt-2 text-small text-fg">Cards hold one idea. No nested cards.</CardContent>
              <CardFooter><Badge tone="neutral">Human</Badge></CardFooter>
            </Card>
            <Card padding="md" tone="subtle">
              <CardTitle as="h4">Subtle card</CardTitle>
              <CardDescription>Soft surface for secondary content.</CardDescription>
            </Card>
            <Card padding="md" tone="ai">
              <CardTitle as="h4" className="flex items-center gap-2"><Sparkles className="size-4 text-brand" aria-hidden /> AI proposal</CardTitle>
              <CardDescription>Dashed outline = not yet confirmed by a person.</CardDescription>
            </Card>
          </div>
        </Specimen>
        <Specimen id="ds-avatars" title="Avatars & people">
          <div className="space-y-4">
            <div className="flex items-end gap-3">
              <Avatar name="Nadia Putri" size="xs" />
              <Avatar name="Raka Pratama" size="sm" />
              <Avatar name="Sari Wulandari" size="md" />
              <Avatar name="Dimas Hakim" size="lg" />
              <Avatar name="Ayu Lestari" size="xl" />
            </div>
            <AvatarGroup people={[{ name: "Nadia Putri" }, { name: "Raka Pratama" }, { name: "Sari Wulandari" }, { name: "Dimas Hakim" }, { name: "Ayu Lestari" }]} max={3} />
          </div>
        </Specimen>
        <Specimen id="ds-lists" title="Description list & table">
          <DescriptionList layout="stacked" items={[{ term: "Core mechanism", description: "Evaporative cooling in small cassettes" }, { term: "Materials", description: "Clay cassettes, sand, reflective frame" }, { term: "Weak point", description: "Cassettes may crack on rough roads" }]} />
        </Specimen>
      </div>
      <Specimen id="ds-table" title="Table" description="Scrolls inside its container on narrow screens.">
        <TableContainer>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Trace</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Basis</TableHead>
                <TableHead>Stance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow interactive><TableCell className="font-mono text-caption">EV-01</TableCell><TableCell>Cassette stayed cooler than the air after 4 hours</TableCell><TableCell><Badge tone="success" icon={Ruler}>Measured</Badge></TableCell><TableCell>Supports</TableCell></TableRow>
              <TableRow interactive><TableCell className="font-mono text-caption">EV-02</TableCell><TableCell>A morning refill is acceptable if it is quick</TableCell><TableCell><Badge tone="info" icon={MessageSquareQuote}>User feedback</Badge></TableCell><TableCell>Supports</TableCell></TableRow>
              <TableRow interactive><TableCell className="font-mono text-caption">EV-03</TableCell><TableCell>Clay may crack on rough roads</TableCell><TableCell><Badge tone="brand" icon={Sparkles} className="border border-dashed border-border-ai">AI assumption</Badge></TableCell><TableCell>Challenges</TableCell></TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      </Specimen>
    </div>
  );
}

function StatesDemo() {
  return (
    <div className="space-y-8">
      <Specimen id="ds-progress" title="Progress & stepper">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Progress value={6} max={10} label="Evolution track" showLabel showValue valueLabel="6 of 10 stages" />
            <Progress value={3} max={10} label="Success tone" tone="success" showLabel showValue valueLabel="3 of 10" />
          </div>
          <Stepper steps={[{ id: "basics", label: "Basics", description: "Name and summary." }, { id: "idea", label: "Your idea", description: "Optional." }, { id: "review", label: "Review", description: "Check and create." }]} current={1} />
        </div>
      </Specimen>
      <div className="grid gap-8 lg:grid-cols-3">
        <Specimen id="ds-skeleton" title="Skeleton">
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-md" />
            <SkeletonText lines={3} />
          </div>
        </Specimen>
        <Specimen id="ds-empty" title="Empty state">
          <EmptyState size="sm" icon={Lightbulb} title="No concepts yet" description="Transform an element to create your first alternative concept." action={<Button size="sm">Open studio</Button>} />
        </Specimen>
        <Specimen id="ds-error" title="Error state">
          <ErrorState title="The analysis didn't finish" description="Nothing in your idea was changed." onRetry={() => toast("Retrying…")} details="demo-provider: simulated failure" />
        </Specimen>
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        <Specimen id="ds-tabs" title="Tabs & accordion">
          <Tabs defaultValue="idea">
            <TabsList>
              <TabsTrigger value="idea" icon={Lightbulb}>Your idea</TabsTrigger>
              <TabsTrigger value="analysis" icon={Sparkles} count={2}>Analysis</TabsTrigger>
            </TabsList>
            <TabsContent value="idea" className="pt-4 text-small text-fg">Underline tabs for in-page sections.</TabsContent>
            <TabsContent value="analysis" className="pt-4 text-small text-fg">Two suggestions await review.</TabsContent>
          </Tabs>
          <div className="mt-6">
            <Accordion type="single" collapsible defaultValue="a">
              <AccordionItem value="a">
                <AccordionTrigger>What does traceable mean here?</AccordionTrigger>
                <AccordionContent>Every artifact has a trace ID and its relationships come from stored project data.</AccordionContent>
              </AccordionItem>
              <AccordionItem value="b">
                <AccordionTrigger>Does the AI change my project?</AccordionTrigger>
                <AccordionContent>No. AI output is always a proposal that waits for a person to accept or dismiss it.</AccordionContent>
              </AccordionItem>
            </Accordion>
            <Collapsible className="mt-4">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" leadingIcon={UsersRound}>Toggle collapsible</Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <p className="mt-2 rounded-md border border-border bg-sunken p-3 text-small text-fg">Collapsible content.</p>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </Specimen>
        <Specimen id="ds-misc" title="Breadcrumbs & misc">
          <Breadcrumbs items={[{ label: "My projects", href: "/projects" }, { label: "Cool Cart", href: "/projects/sample-cool-cart" }, { label: "Creative Lineage" }]} />
          <p className="mt-4 flex items-center gap-2 text-small text-fg"><TriangleAlert className="size-4 text-warning" aria-hidden /> Inline icon + text status</p>
          <p className="mt-2 flex items-center gap-2 text-small text-fg"><FileCheck2 className="size-4 text-brand" aria-hidden /> Trace IDs and check marks are icons from Lucide only</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="soft" size="sm" leadingIcon={Sparkles}>Ask assistant</Button>
            <Button variant="secondary" size="sm" leadingIcon={Check}>Accept</Button>
          </div>
        </Specimen>
      </div>
    </div>
  );
}

export function ComponentsSection() {
  return (
    <Section id="components" title="Components" intro="Every primitive in src/components/ui, rendered live. Interactive demos are real components — open dialogs, trigger toasts, toggle switches. Both themes are supported by every component.">
      <div className="space-y-12">
        <ActionsDemo />
        <FormsDemo />
        <OverlaysDemo />
        <ContentDemo />
        <StatesDemo />
      </div>
    </Section>
  );
}
