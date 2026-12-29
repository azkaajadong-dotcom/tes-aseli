# KARSAVENA — Implementation plan

## 1. Project inspection summary

| Item | Finding |
|---|---|
| Existing project | `codingday1/` held unrelated personal files (Python scripts, HTML pages) and an untouched Storybook html-vite starter. **No existing KARSAVENA code, framework or design assets.** Nothing there was modified. |
| Decision | New app in `codingday1/karsavena/` — Next.js 16.5 (App Router, Turbopack, Cache Components), React 19.3, TypeScript, Tailwind CSS 4.3. |
| Figma | Connected, but Starter plan + View seat: read tools limited to 20 calls/month, no KARSAVENA file exists. **Code is the design source of truth** (`DESIGN.md`, tokens in `globals.css`, living style guide at `/design-system`). Pushing finished screens to Figma is possible on request (write tools are not rate-limited). |
| Mobbin | Plugin installed but its MCP server is not connected in this session → not used. |
| Framer | Connected, no projects (guest) → not needed. |
| Aura | Connected, free tier, 0 credits (`canGenerate: false`) → not used. |
| 21st.dev | Connected; used only for optional structure reference / UI rule checks. |
| UI UX Pro Max | Repository present on disk but not installed as an active skill; its search engine was run directly (design-system, landing, UX and chart domains). |
| Impeccable | Repository present on disk but not installed as an active skill; its playbooks (craft floor, operate mode, critique, audit) are applied directly. |
| Playwright | MCP available + `@playwright/test` with Chromium installed for scripted tests (`scripts/shot.mjs`, `e2e/`). |

## 2. Architecture

- **Local-first.** No backend exists, so all data lives in a Zustand store persisted to `localStorage` (`src/lib/store`). Accounts, invitations and uploads are simulated locally and say so in the UI.
- **AI layer.** `src/lib/ai` defines an `AIProvider` interface; the only implementation is an offline, deterministic **demo provider** working from the user's own data. Every output is a proposal requiring human review; it never invents sources, numbers or results. A real model can be added behind the same interface later (server route + key in env, never in the client).
- **Traceability model.** Every artifact gets a trace ID (`REF-03`, `EL-07`, `TR-02`, `C-04`, `DEC-01`, `T-02`, `EV-05`, `R-01`, `O-01`, `IS-04`). Lineage edges are derived from stored fields only (`derive.ts › buildLineage`). Stage progress of the Evolution Track is derived from data (`deriveStages`).
- **Rendering.** Server `page.tsx` files export metadata and render client `*-view.tsx` components. URL-reading hooks sit under `<Suspense>` (Next 16 rule). The app shell renders a deterministic skeleton until local data hydrates.
- **Sample data.** A seeded sample project ("Cool Cart") demonstrates every module; it and its personas are labeled *Sample* everywhere.

## 3. Route inventory

| Route | Page | Group |
|---|---|---|
| `/` | Landing | marketing |
| `/about`, `/how-it-works`, `/features`, `/showcase`, `/faq`, `/contact`, `/privacy`, `/terms` | Public pages | marketing |
| `/design-system` | Living style guide (Foundations, Tokens, Components) | internal |
| `/sign-in`, `/sign-up`, `/forgot-password` | Authentication + age-aware onboarding | auth |
| `/dashboard` | Dashboard | app |
| `/projects` · `/projects/new` | My Projects · Create Project | app |
| `/projects/[id]` | Project Overview | workspace |
| `/projects/[id]/idea` | Idea Intelligence | workspace |
| `/projects/[id]/references` · `/references/board` | Reference Discovery · Reference Board | workspace |
| `/projects/[id]/studio` · `/studio/compare` | Innovation Studio · Concept Comparison | workspace |
| `/projects/[id]/lineage` | Creative Lineage | workspace |
| `/projects/[id]/evaluation` | Evaluation Dashboard | workspace |
| `/projects/[id]/testing` | Testing & Evidence | workspace |
| `/projects/[id]/blueprint` | Innovation Blueprint | workspace |
| `/projects/[id]/team` | Team Management & Activity | workspace |
| `/studio`, `/discover`, `/lineage`, `/evaluation`, `/blueprint` | Module shortcuts → open the module for the current project (or pick one) | app |
| `/community` · `/community/[entryId]` | Community Feed · Project Showcase | app |
| `/profile` · `/notifications` · `/settings` · `/search` | Profile · Notifications · Settings · Search Results | app |
| `/dev/seed` | Test helper: creates a local session with the sample project | dev |

## 4. Design system

See `DESIGN.md` (tokens, typography, spacing, radius, elevation, motion, components, accessibility, honesty rules) and `/design-system`.

## 5. Component inventory

- **Primitives (`src/components/ui`)**: Button, IconButton, Spinner, Input, Textarea, Label, Field/Fieldset, SearchInput, Select/SimpleSelect, Checkbox(Field), RadioGroup/RadioCard, Switch(Field), FileUpload, TagInput, Badge, Alert, Progress/Stepper, Skeleton, EmptyState, ErrorState, Kbd, Tooltip, Dialog, ConfirmDialog, Sheet, Popover, DropdownMenu, Tabs, SegmentedControl, ThemeSelect, Accordion, Collapsible, Avatar/AvatarGroup, Card/CardLink, Separator, Breadcrumbs, Table, DescriptionList, FilterChip, VisuallyHidden, Toaster/toast.
- **Layout (`src/components/layout`)**: AppShell, Sidebar, Topbar, MobileNav, NavList, ProjectSwitcher, CommandSearch, NotificationsPopover, UserMenu, HelpMenu, ProjectWorkspace (header, section tabs, role preview), ModuleLauncher, PageContainer/PageHeader/Section, ShellSkeleton, BrandMark.
- **Domain (`src/components/domain`)**: ProvenanceBadge, TraceId/TraceText, AIProposal, UserChip/ActorLabel/AIMark, RelativeTime, StageTrack (Evolution Track), ActivityTimeline, VersionHistory, RecordDecisionDialog, SampleBanner — plus module cards: ProjectCard, IdeaCard, ReferenceCard, ConceptCard, EvaluationCard, EvidenceCard, ContributorCard, LineageNode.
- **Assistant (`src/components/assistant`)**: AssistantPanel (contextual, proposals require approval).

## 6. Roadmap (executed in phases)

1. **Foundation** — tokens, typography, theme system (light/dark/system, no flash), primitives, store + sample data, AI demo provider, app shell, workspace shell, assistant. ✔
2. **Core experience** — landing + public pages, auth/onboarding, dashboard, projects, create project, overview.
3. **Innovation modules** — Idea Intelligence, Reference Discovery/Board, Innovation Studio/Compare, Creative Lineage, Evaluation, Testing & Evidence, Blueprint.
4. **Collaboration** — team & permissions, community, notifications, profile, settings, search.
5. **Refinement** — responsive pass, accessibility audit (axe), loading/error/empty states, microinteractions, visual critique, Playwright test suite at all target viewports in both themes.
