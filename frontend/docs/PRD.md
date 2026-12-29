# KARSAVENA — Product Requirements Document (PRD) + Master UI/UX Brief

> Copy of the brief provided by the project owner (KARSAVENA.txt). Source of requirements for all implementation work.
> Implementation decisions that adapt this brief are documented in `DESIGN.md`, `PRODUCT.md` and `docs/PLAN.md`.

**Project:** KARSAVENA · **Category:** AI-Powered Creative Evolution & Innovation Platform
**Primary goal:** a complete, polished, responsive, accessible and functional UI/UX experience.
**Design approach:** modern SaaS, AI-native workspace, creative intelligence, collaborative innovation.
**References:** Linear, Notion, Miro, Heptabase, Perplexity, Framer (inspiration only — never copy branding, assets or complete layouts).

---

## Part 2 — Product overview

KARSAVENA helps individuals and teams transform early-stage ideas into structured, evaluated, tested and documented innovation concepts. It is not merely an AI idea generator. Central concept: **TRACEABLE CREATIVE EVOLUTION** — users should understand where an idea originated, what references influenced it, which elements were extracted, how they were transformed, which decisions were made by humans, what alternatives were explored, what evidence supports it, what testing results were obtained, and how the concept evolved over time.

Do not present AI-generated content as verified research or real-world evidence.

**Core workflow:** Raw Idea → Idea Analysis → Reference Discovery → Element Extraction → Creative Transformation → Alternative Exploration → Human Decisions → Real-World Testing → Evidence-Based Iteration → Innovation Blueprint. The interface must visually communicate this workflow.

**Target users:** students and young innovators, individual creators, creative communities, small innovation teams, researchers and project developers, people who want to develop unfinished ideas. Understandable to beginners without sacrificing modern SaaS sophistication.

## Part 3 — Design direction

Modern, premium, minimal, intelligent, creative. Communicates innovation, intelligence, creativity, clarity, trust, collaboration, professionalism.

Avoid: generic AI-dashboard aesthetics, excessive gradients, excessive glassmorphism, too many floating cards, decorative elements, excessive animation, random pastel combinations, oversized headings, inconsistent spacing, unnecessary empty space, excessive rounded containers.

**Light mode (primary identity):** Pure White #FFFFFF, Ice Blue #F3F8FF, Main Background #F7F9FC; Pastel Blue #DCEBFA, Soft Sky Blue #BBD7F3; accents Lavender #D8C9F0, Mint #BDE8DA, Peach #F7D8BD, Pink #F1C9D5; Primary Text #293B4A, Secondary Text #74818D, Border #E5EAF0, Soft Surface #F0F4F9. Distribution: 65% white/neutral, 25% blue, 10% pastel accents (supporting, not competing).

**Dark mode (separate theme):** Deep Black #080D18, Main Background #0B1220; Card #111C2D, Elevated #18263A, Hover #20334D; Electric Blue #1685F8, Bright Blue #319BFF, Sky Blue #62B5FF, Soft Blue #91C9FF, Deep Blue #123E72; Text #F2F7FF / #A6B6CC / muted #7489A5; Borders #26364C, Blue Border #24558A. **Do not use lavender, mint, peach or pink as prominent dark-mode accents.** Use blue-based indicators and restrained neutral surfaces.

**Theme system:** Light, Dark, System; selector in settings; persisted; respects system preference; no flash of wrong theme; every component supports both; sufficient contrast.

## Part 4 — Typography & tokens

Plus Jakarta Sans (fallback Inter). Display 36/44 Bold · H1 28/36 Bold · H2 22/30 SemiBold · H3 18/26 SemiBold · H4 16/24 SemiBold · Body 14/22 · Small 13/20 · Caption 12/16.
Spacing (4px base): 4, 8, 12, 16, 20, 24, 32, 48, 64. Radius: 8 / 12 / 16 / 20 / modal 24 / pill 999.
Desktop reference 1440×900: sidebar 248px, topbar 68px, content padding 32px, 12-column grid, 24px gutter, card padding 20–24px (references, not rigid rules).

## Part 5 — Information architecture

**Main navigation:** Dashboard, My Projects, Innovation Studio, Reference Discovery, Creative Lineage, Evaluation, Community, Innovation Blueprint.
**Workspace navigation (inside a project):** Overview, Idea Intelligence, References, Innovation Studio, Creative Lineage, Evaluation, Testing & Evidence, Blueprint, Team & Activity.
**General:** Search, Notifications, Help, User Profile, Settings, Theme Selector. Consistent sidebar and topbar; do not overload the sidebar.

## Part 6 — Core modules

### Module 1 — Idea Intelligence
Transform raw ideas into structured concepts. Features: Idea Input, Idea DNA, Problem Identification, Target User Identification, Goal and Function Mapping, AI Idea Analysis, Creative Gap Detector, Development Suggestions.
UI: intuitive submission interface with a large clear input; users describe their initial idea, the problem, intended users, expected outcome, existing limitations. Analysis displayed in organized sections (cards, structure, hierarchy). AI suggestions distinguishable from user-provided information. **Never automatically replace the user's original idea.**

### Module 2 — Smart Reference Discovery
Features: Smart Reference Search, AI Reference Classification, Reference Board, Element Extraction, Source Information, License Information, Cross-Industry Discovery.
UI: visual discovery workspace with search bar, category filters, reference cards, reference preview, source attribution, reference board, extracted element panel. Every reference displays available source information. **Do not invent source URLs, authors or licensing permissions.** Distinguish reference discovery, viewing permissions and reuse permissions.

### Module 3 — Innovation Studio
Features: Remix Engine, What If Engine, Alternative Concept Exploration, Multi-Concept Preview, Concept Comparison, Branch Creation, Cross-Industry Innovation Bridge, Concept Versioning.
UI: visual creative workspace with main concept panel, alternative concept cards, comparison, transformation controls, branch creation, version history. The user remains in control; AI concepts are proposals, not approved decisions. Label generated visualizations as conceptual previews when they are not actual prototypes.

### Module 4 — Creative Lineage Intelligence (central differentiation)
Features: Creative Lineage Graph, Decision Replay, Alternative Path History, Transformation Analysis, Human Contribution Map, Evidence Connection.
Node types: Source, Extracted Element, Transformation, Decision, Contributor, Evidence, Outcome.
UI: interactive graph — zoom, pan, select nodes, inspect node details, follow relationships, view previous versions, explore alternative branches, understand why a transformation occurred. Clear node differentiation. **No fictional relationships: graph relationships come from stored project data.** Use React Flow or a suitable library.

### Module 5 — Reality & Impact Evaluation
Features: Reality Check, User Feedback, Testing Management, Innovation Failure Intelligence, Feasibility Evaluation, AI Concept Evaluator.
UI: evaluation dashboard with evaluation categories, feasibility considerations, user feedback, testing status, evidence, identified risks, development recommendations. Clearly distinguish **measured results, user-reported feedback, AI-generated assumptions, unverified estimates**. **Do not fabricate statistics, scores or success rates. Do not present an AI assessment as official certification.**

### Module 6 — Innovation Blueprint
Features: Project Description, Problem Background, Target Users, References, Transformations, Decision History, Testing Results, Impact Analysis, Implementation Plan, Risks and Limitations, Export.
UI: professional document workspace — structured sections, editable content, preview mode, version history, export interface. The blueprint reflects actual project information; do not fabricate testing results or contributor activity.

## Part 7 — Collaboration

**Project collaboration:** individual and team projects, invitations, shared workspace, comments, voting, activity history, contribution tracking, version history. Roles: Owner, Admin, Editor, Researcher, Viewer — clearly communicate permissions.
**Collaborative innovation ecosystem:** community interface with idea sharing, project showcase, feedback, collaborator discovery, saves, reporting, moderation. Not a generic social feed — prioritize project quality and meaningful feedback.
**Contextual AI assistant:** understands project context, explains ideas, suggests improvements, finds missing information, helps compare alternatives, summarizes project evolution, assists blueprint creation. Responses distinguishable from human contributions; user approval required before applying changes; preserve previous versions; never silently overwrite.

## Part 8 — Page inventory

**Public:** Landing, About, How It Works, Features, Community Showcase, FAQ, Contact, Privacy Policy, Terms of Service, Authentication.
**Application:** Dashboard, My Projects, Create Project, Project Overview, Idea Intelligence, Reference Discovery, Reference Board, Innovation Studio, Concept Comparison, Creative Lineage, Evaluation Dashboard, Testing & Evidence, Innovation Blueprint, Community Feed, Project Showcase, User Profile, Notifications, Settings, Team Management, Search Results.
Every page: clear purpose, page title, appropriate navigation, loading state, empty state, error state, success feedback where applicable. No disconnected pages — workflow continuity.

## Part 9 — Landing page

Communicate the product within seconds. Sections: Navigation Header, Hero, Product Preview, Problem Statement, KARSAVENA Approach, Six Core Modules, Creative Evolution Workflow, Traceable Creative Evolution explanation, Collaboration Features, Project Showcase, Call to Action, Footer.
Hero: **"From Raw Ideas to Traceable Innovation."** Supporting: **"Develop ideas, discover references, explore alternatives, evaluate possibilities, and document every step of creative evolution."** CTAs: **Start Creating**, **Explore How It Works**. No fake user numbers, fabricated testimonials or unsupported claims.

## Part 10 — Component system

Navigation (Sidebar, Topbar, Breadcrumbs, Navigation Item, Mobile Navigation, Search Interface) · Inputs (Text Input, Textarea, Search Input, Select, Dropdown, Checkbox, Radio, Toggle, File Upload) · Actions (Primary, Secondary, Ghost, Icon, Destructive buttons) · Content (Project, Idea, Reference, Concept, Evaluation, Evidence, Contributor cards) · Feedback (Toast, Alert, Modal, Tooltip, Badge, Progress, Skeleton, Empty State) · Specialized (AI Assistant Panel, Reference Preview, Concept Comparison, Lineage Node, Lineage Graph, Version History, Activity Timeline, Blueprint Editor). Lucide React icons; no emoji icons; shared tokens.

## Part 11 — Responsive design

Mobile 360×800, 390×844, 430×932 · Tablet 768×1024, 820×1180 · Desktop 1280×800, 1366×768, 1440×900, 1920×1080. Do not simply shrink desktop layouts.
Mobile: collapsible navigation, single column where appropriate, touch-friendly controls, simplified data visualization, responsive cards, no horizontal overflow. Tablet: adaptive navigation, two-column layouts where appropriate, scaled visualizations. Desktop: full workspace, sidebar, multi-column, efficient density.

## Part 12 — Motion

Subtle, meaningful: button hover/active, card hover, dropdowns, modal transitions, tab switching, sidebar transitions, graph node selection, loading feedback, toasts, theme transitions. Avoid excessive animation, unnecessary page transitions, distracting background movement, animations that delay actions. Never hide critical information. Respect reduced motion.

## Part 13 — Accessibility (WCAG 2.2 AA where practical)

Contrast, keyboard navigation, visible focus, form labels, alt text, accessible buttons, screen-reader structure, no color-only status, ~44×44 touch targets, clear validation errors.

## Part 14 — Privacy, trust & safety

Privacy Policy, Terms of Service, data minimization, consent where required, account and data deletion, accurate third-party disclosures, secure authentication, secure API key handling, safe uploads, input validation, community reporting and moderation.
Younger users: age-aware onboarding, privacy safeguards, guardian consent where legally required; review applicable Indonesian regulations. **Do not claim legal compliance, certification or PSE registration unless verified.** Avoid dark patterns and bundled unrelated consent.

## Part 15 — Technical guidelines

Next.js App Router, React, TypeScript, Tailwind CSS, Lucide React, React Flow (lineage), Recharts (appropriate charts), React Hook Form, Zod. Reusable components, shared tokens, consistent naming, responsive layouts, semantic accessible HTML, maintainable structure, clean routes, proper loading/error handling. Separate UI from business logic. Use real data when available; if backend features are not ready, use **clearly labeled demo data and mock states**. Never present mock data as real users, research or verified outcomes.

## Parts 16–20 — Figma, research, QA, roadmap, quality bar

Figma as design source of truth when available (see DESIGN.md for why code is the source of truth in this project). Use references as inspiration, not templates. QA with visual critique and real browser tests (navigation, rendering, forms, modals, theme switching, responsive behavior, empty/error states, critical workflows; broken links, missing icons, overflow, console errors, unresponsive controls, inconsistent spacing, wrong theme colors, inaccessible elements). Do not claim testing passed without running tests.
Final standard: recognizable identity, consistent light/dark themes, excellent hierarchy, clear navigation, reusable components, considered responsive behavior, meaningful interactions, accessibility, clear separation between AI suggestions and human decisions, trustworthy source/evidence presentation, consistency across modules. Do not prioritize decoration over usability; do not create fake functionality; do not add out-of-scope features without explaining why; the goal is to make Traceable Creative Evolution understandable, useful and credible.
