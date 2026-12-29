import { BLUEPRINT_SECTIONS, cloneData, emptyCounters, isoDaysAgo, newId, nextTraceId } from "./core";
import type {
  AppNotification,
  CommunityEntry,
  Concept,
  Decision,
  Evidence,
  ExtractedElement,
  ID,
  IdeaAnalysis,
  Project,
  Reference,
  Risk,
  TestPlan,
  Transformation,
  UserProfile,
} from "./types";

/**
 * Sample workspace — illustrative data that demonstrates the full KARSAVENA
 * workflow. Everything here is flagged `isSample` and must be labeled as
 * sample content in the UI: the people, measurements and feedback are not real.
 * References intentionally have no invented URLs, authors or licenses.
 */

export const SAMPLE_PROJECT_ID = "sample-cool-cart";

export const SAMPLE_USERS = {
  nadia: "sample-user-nadia",
  raka: "sample-user-raka",
  sari: "sample-user-sari",
  dimas: "sample-user-dimas",
  ayu: "sample-user-ayu",
} as const;

function sampleUsers(at: string): Record<ID, UserProfile> {
  const base = { isSample: true, discoverable: true, createdAt: at } as const;
  return {
    [SAMPLE_USERS.nadia]: {
      ...base,
      id: SAMPLE_USERS.nadia,
      name: "Nadia Putri",
      handle: "nadia-sample",
      avatarTint: "lavender",
      bio: "Sample persona — product design student who likes low-tech solutions.",
      skills: ["Product design", "Prototyping"],
      interests: ["Low-tech design", "Street food"],
    },
    [SAMPLE_USERS.raka]: {
      ...base,
      id: SAMPLE_USERS.raka,
      name: "Raka Pratama",
      handle: "raka-sample",
      avatarTint: "mint",
      bio: "Sample persona — runs interviews and keeps the test log.",
      skills: ["User research", "Data logging"],
      interests: ["Field research"],
    },
    [SAMPLE_USERS.sari]: {
      ...base,
      id: SAMPLE_USERS.sari,
      name: "Sari Wulandari",
      handle: "sari-sample",
      avatarTint: "peach",
      bio: "Sample persona — ceramics hobbyist and materials enthusiast.",
      skills: ["Ceramics", "Materials"],
      interests: ["Craft", "Sustainability"],
    },
    [SAMPLE_USERS.dimas]: {
      ...base,
      id: SAMPLE_USERS.dimas,
      name: "Dimas Hakim",
      handle: "dimas-sample",
      avatarTint: "sky",
      bio: "Sample persona — builds small tools for classrooms.",
      skills: ["Electronics", "Teaching"],
      interests: ["Education"],
    },
    [SAMPLE_USERS.ayu]: {
      ...base,
      id: SAMPLE_USERS.ayu,
      name: "Ayu Lestari",
      handle: "ayu-sample",
      avatarTint: "pink",
      bio: "Sample persona — community organiser.",
      skills: ["Facilitation"],
      interests: ["Community spaces"],
    },
  };
}

/** Sample community showcase entries — a clearly labelled local demo, never server data. */
export function createSampleCommunity(now: number = Date.now()) {
  const day = (d: number, h = 10) => isoDaysAgo(d, now, h);
  /* ---------------- community (sample showcase) ---------------- */
  const community: CommunityEntry[] = [
    {
      id: "sample-entry-garden",
      title: "Rain-fed classroom garden kit",
      summary: "A stackable planter kit that collects roof rainwater so a class can grow herbs without daily watering.",
      authorId: SAMPLE_USERS.ayu,
      tags: ["education", "water", "gardening"],
      lookingFor: ["feedback", "testers"],
      snapshot: { references: 7, concepts: 4, decisions: 3, evidence: 2, stageLabel: "Testing" },
      feedback: [
        { id: "sample-fb-1", authorId: SAMPLE_USERS.dimas, type: "question", body: "How do you stop mosquitoes breeding in the stored water?", createdAt: day(3), helpfulBy: [SAMPLE_USERS.nadia] },
      ],
      saves: [SAMPLE_USERS.dimas],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(6),
    },
    {
      id: "sample-entry-flashcards",
      title: "Sign-language flashcards for siblings",
      summary: "Picture cards and a simple game that help children learn everyday signs with a deaf brother or sister.",
      authorId: SAMPLE_USERS.dimas,
      tags: ["accessibility", "learning", "family"],
      lookingFor: ["feedback", "collaborators"],
      snapshot: { references: 9, concepts: 3, decisions: 2, evidence: 5, stageLabel: "Evidence-based iteration" },
      feedback: [],
      saves: [],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(9),
    },
    {
      id: "sample-entry-bamboo",
      title: "Bamboo bike rack from workshop offcuts",
      summary: "A bike rack for a school yard built from bamboo offcuts, designed to be assembled by students in one afternoon.",
      authorId: SAMPLE_USERS.sari,
      tags: ["bamboo", "reuse", "school"],
      lookingFor: ["collaborators"],
      snapshot: { references: 5, concepts: 2, decisions: 2, evidence: 1, stageLabel: "Alternative exploration" },
      feedback: [
        { id: "sample-fb-2", authorId: SAMPLE_USERS.ayu, type: "suggestion", body: "Maybe test how it handles rain for a few weeks before finalising the joints.", createdAt: day(2), helpfulBy: [] },
      ],
      saves: [],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(12),
    },
  ];

  return community;
}

/** Sample personas used by the community demo. */
export function createSampleCommunityUsers(now: number = Date.now()): Record<ID, UserProfile> {
  return sampleUsers(isoDaysAgo(30, now, 10));
}

export function createSampleWorkspace(currentUserId: ID, now: number) {
  const day = (d: number, h = 10) => isoDaysAgo(d, now, h);
  const users = sampleUsers(day(30));
  const { nadia, raka, sari } = SAMPLE_USERS;

  const project: Project = {
    id: SAMPLE_PROJECT_ID,
    title: "Cool Cart",
    summary: "A street-food cart that keeps drinks and ingredients cool without electricity or bought ice.",
    tint: "sky",
    kind: "team",
    visibility: "team",
    ownerId: currentUserId,
    isSample: true,
    archived: false,
    createdAt: day(24),
    updatedAt: day(0, 9),
    members: [
      { userId: currentUserId, role: "owner", joinedAt: day(24) },
      { userId: nadia, role: "admin", joinedAt: day(24, 11), invitedBy: currentUserId },
      { userId: raka, role: "editor", joinedAt: day(22), invitedBy: nadia },
      { userId: sari, role: "editor", joinedAt: day(20), invitedBy: nadia },
    ],
    invitations: [],
    idea: {
      rawIdea:
        "A street-food cart that keeps drinks and ingredients cool all day without electricity or buying ice.",
      problem:
        "Street vendors spend part of their daily income on ice, and drinks warm up quickly in the afternoon heat.",
      targetUsers: "Street-food and drink vendors who work outdoors without access to electricity.",
      expectedOutcome: "Drinks stay noticeably cooler through the afternoon and vendors need to buy less ice.",
      limitations: "Must be cheap, repairable with local materials, and light enough for one person to push.",
    },
    ideaVersions: [],
    analyses: [],
    references: [],
    elements: [],
    transformations: [],
    concepts: [],
    decisions: [],
    tests: [],
    evidence: [],
    evaluations: [],
    risks: [],
    outcomes: [],
    blueprint: {
      title: "Cool Cart — Innovation Blueprint",
      sections: BLUEPRINT_SECTIONS.map(({ key, title }) => ({ key, title, content: "", status: "empty" as const })),
      versions: [],
    },
    activity: [],
    comments: [],
    counters: emptyCounters(),
  };

  /* ---------------- idea versions ---------------- */
  project.ideaVersions.push(
    {
      id: newId(),
      version: 1,
      createdAt: day(24, 11),
      authorId: nadia,
      note: "First rough idea",
      rawIdea: "A food cart that stays cool without electricity.",
      problem: "",
      targetUsers: "",
      expectedOutcome: "",
      limitations: "",
    },
    {
      id: newId(),
      version: 2,
      createdAt: day(23, 15),
      authorId: nadia,
      note: "Filled in problem, users and limits after the gap check",
      ...project.idea,
    },
  );

  /* ---------------- analysis ---------------- */
  const insight = (
    kind: IdeaAnalysis["insights"][number]["kind"],
    title: string,
    detail: string,
    basis: string,
    status: "proposed" | "accepted" | "dismissed",
    by: ID = nadia,
    at = day(23, 16),
  ) => ({
    id: newId(),
    traceId: nextTraceId(project, "IS"),
    kind,
    title,
    detail,
    basis,
    review: status === "proposed" ? { status } : { status, reviewedBy: by, reviewedAt: at },
  });

  project.analyses.push({
    id: newId(),
    createdAt: day(23, 16),
    provider: "demo",
    basedOnVersion: 2,
    dna: [
      { label: "Problem", value: "Ice is a recurring daily cost and drinks warm up in the afternoon.", source: "user-input", signal: "clear" },
      { label: "Audience", value: "Outdoor street-food and drink vendors without electricity.", source: "user-input", signal: "clear" },
      { label: "Mechanism", value: "Passive cooling built into the cart body.", source: "ai-inference", signal: "partial" },
      { label: "Value", value: "Cooler drinks for longer and less money spent on ice.", source: "user-input", signal: "clear" },
      { label: "Context", value: "Hot, humid streets; carts are pushed over uneven roads.", source: "ai-inference", signal: "partial" },
      { label: "Constraint", value: "Cheap, locally repairable, light enough to push.", source: "user-input", signal: "clear" },
    ],
    insights: [
      insight("problem", "How might we keep drinks cool through the afternoon without ice?", "Reframes the problem as an opportunity question you can test against.", "Based on your problem statement", "accepted"),
      insight("target-user", "Consider the vendor's suppliers as secondary users", "Whoever refills or repairs the cart may shape what is practical.", "Your target users mention only vendors", "accepted"),
      insight("goal", "Goal: measurably cooler drinks after several hours", "Turn “noticeably cooler” into a number you can test (e.g. degrees below air temperature).", "Based on your expected outcome", "accepted"),
      insight("function", "Function: store cold items in a shaded, insulated space", "A core function implied by your idea.", "Inferred from your raw idea", "accepted"),
      insight("gap", "How humid is the air where vendors work?", "Evaporative cooling works less well in very humid air — this is unknown so far.", "No climate information in your idea", "proposed"),
      insight("gap", "How long is a vendor's working day?", "Cooling duration targets depend on it.", "Not mentioned in your idea", "proposed"),
      insight("suggestion", "Test with two vendors before building a full cart", "A small test reduces the risk of building the wrong thing.", "General development practice", "accepted"),
      insight("suggestion", "Add a solar fan", "Could boost airflow, but conflicts with the “no electricity” constraint.", "Generic cooling pattern", "dismissed"),
    ],
  });

  /* ---------------- references ---------------- */
  const ref = (
    title: string,
    description: string,
    category: Reference["category"],
    domain: string,
    tags: string[],
    addedBy: ID,
    addedDay: number,
    extra: Partial<Reference> = {},
  ): Reference => ({
    id: newId(),
    traceId: nextTraceId(project, "REF"),
    title,
    description,
    category,
    domain,
    tags,
    source: {},
    license: { viewing: "unknown", reuse: "unknown" },
    origin: "human",
    review: { status: "accepted", reviewedBy: addedBy, reviewedAt: day(addedDay) },
    addedBy,
    addedAt: day(addedDay),
    ...extra,
  });

  const r1 = ref(
    "Pot-in-pot evaporative cooler",
    "Two clay pots nested with wet sand between them; evaporation from the outer pot cools the inner one.",
    "technology",
    "Traditional food storage",
    ["evaporative cooling", "clay", "low-tech"],
    nadia,
    22,
    { notes: "Sample reference — add a real source before citing it.", board: { x: 40, y: 40, cluster: "Cooling" } },
  );
  const r2 = ref(
    "Porous clay water jars",
    "Unglazed clay jars keep drinking water cooler than room temperature through slow evaporation.",
    "culture",
    "Household craft",
    ["clay", "water", "everyday object"],
    sari,
    21,
    {
      source: { name: "Team field notes (sample)" },
      notes: "Observed in several households (sample note).",
      board: { x: 300, y: 60, cluster: "Cooling" },
    },
  );
  const r3 = ref(
    "Termite mound ventilation",
    "Mounds use temperature differences to drive air through internal channels — a common biomimicry example.",
    "nature",
    "Biology / biomimicry",
    ["airflow", "passive ventilation", "biomimicry"],
    nadia,
    21,
    { board: { x: 560, y: 40, cluster: "Airflow" } },
  );
  const r4 = ref(
    "Insulated food-delivery backpacks",
    "Delivery riders use foam-insulated, modular compartments to keep food hot or cold for short trips.",
    "product",
    "Logistics",
    ["insulation", "modular"],
    raka,
    20,
    { board: { x: 160, y: 260, cluster: "Containers" } },
  );
  const r5 = ref(
    "Reflective cool-roof coatings",
    "Light, reflective coatings reduce how much sunlight a surface absorbs.",
    "technology",
    "Architecture",
    ["solar reflectance", "coating"],
    sari,
    19,
    { board: { x: 440, y: 280, cluster: "Surfaces" } },
  );
  const r6: Reference = {
    ...ref(
      "Search direction: how desert animals shed heat",
      "Some animals radiate heat through large, thin body surfaces. Could a cart shed heat through a large shaded surface?",
      "nature",
      "Biology",
      ["heat radiation"],
      nadia,
      18,
    ),
    origin: "ai",
    review: { status: "proposed" },
    notes: "AI search direction (demo). No source yet.",
  };
  project.references.push(r1, r2, r3, r4, r5, r6);

  /* ---------------- extracted elements ---------------- */
  const el = (
    referenceId: ID,
    name: string,
    kind: ExtractedElement["kind"],
    description: string,
    createdBy: ID,
    d: number,
    origin: "human" | "ai" = "human",
    status: "proposed" | "accepted" | "dismissed" = "accepted",
  ): ExtractedElement => ({
    id: newId(),
    traceId: nextTraceId(project, "EL"),
    referenceId,
    name,
    kind,
    description,
    origin,
    review: status === "proposed" ? { status } : { status, reviewedBy: createdBy, reviewedAt: day(d) },
    createdBy,
    createdAt: day(d),
  });
  const e1 = el(r1.id, "Evaporation through a wet layer", "mechanism", "Water evaporating from a wet layer pulls heat away from the inner space.", nadia, 20);
  const e2 = el(r1.id, "Nested containers", "form", "An inner storage space surrounded by an outer cooling layer.", nadia, 20);
  const e3 = el(r2.id, "Porous unglazed clay walls", "material", "Clay lets water seep slowly to the surface where it evaporates.", sari, 20);
  const e4 = el(r3.id, "Chimney-driven airflow", "mechanism", "Warm air rises and exits at the top, pulling cooler air in at the base.", nadia, 19);
  const e5 = el(r4.id, "Modular insulated compartments", "form", "Separate boxes that can be swapped, cleaned or repaired one at a time.", raka, 19);
  const e6 = el(r5.id, "High-reflectance outer surface", "material", "A light outer finish reduces heat gained from direct sun.", sari, 18);
  const e7 = el(r3.id, "Shaded air intake at the base", "mechanism", "Draw in air from the coolest, shaded area near the ground.", nadia, 17, "ai", "proposed");
  project.elements.push(e1, e2, e3, e4, e5, e6, e7);

  /* ---------------- transformations + concepts ---------------- */
  const concept = (
    title: string,
    summary: string,
    attributes: Concept["attributes"],
    createdBy: ID,
    d: number,
    extra: Partial<Concept> = {},
  ): Concept => ({
    id: newId(),
    traceId: nextTraceId(project, "C"),
    title,
    summary,
    attributes,
    branch: "main",
    version: 1,
    history: [],
    status: "exploring",
    origin: "human",
    review: { status: "accepted", reviewedBy: createdBy, reviewedAt: day(d) },
    votes: [],
    createdBy,
    createdAt: day(d),
    updatedAt: day(d),
    previewNote: "Conceptual preview — not a prototype.",
    ...extra,
  });

  const tr = (
    type: Transformation["type"],
    title: string,
    rationale: string,
    inputElementIds: ID[],
    createdBy: ID,
    d: number,
    extra: Partial<Transformation> = {},
  ): Transformation => ({
    id: newId(),
    traceId: nextTraceId(project, "TR"),
    type,
    title,
    rationale,
    inputElementIds,
    outputConceptIds: [],
    origin: "human",
    createdBy,
    createdAt: day(d),
    ...extra,
  });

  const t1 = tr(
    "combine",
    "Combine pot-in-pot cooling with clay walls",
    "Local potters can make clay walls cheaply, and the pot-in-pot principle needs no power.",
    [e1.id, e2.id, e3.id],
    nadia,
    17,
  );
  const c1 = concept(
    "Clay-wall cooler drawer",
    "A drawer in the cart with double clay walls and a wet sand layer between them.",
    [
      { label: "Core mechanism", value: "Evaporative cooling through clay" },
      { label: "Materials", value: "Unglazed clay, sand, wooden frame" },
      { label: "Daily upkeep", value: "Wet the sand layer each morning" },
      { label: "Weak point", value: "One large clay piece is fragile" },
    ],
    nadia,
    17,
    { transformationId: t1.id, status: "parked" },
  );
  t1.outputConceptIds.push(c1.id);

  const t2 = tr(
    "cross-industry",
    "Borrow termite-mound airflow for the canopy",
    "Pull warm air out of the cart through a vented canopy instead of a fan.",
    [e4.id],
    sari,
    16,
  );
  const c2 = concept(
    "Chimney-vented cart canopy",
    "A tall canopy with a vent at the top that draws warm air up and out of the storage area.",
    [
      { label: "Core mechanism", value: "Stack-effect ventilation" },
      { label: "Materials", value: "Bamboo frame, fabric canopy" },
      { label: "Daily upkeep", value: "None" },
      { label: "Weak point", value: "Adds height; harder to push in wind" },
    ],
    sari,
    16,
    { transformationId: t2.id, status: "parked" },
  );
  t2.outputConceptIds.push(c2.id);

  const t3 = tr(
    "what-if",
    "What if the cart could not be refilled with water during the day?",
    "Explores options that do not depend on keeping a surface wet.",
    [e6.id],
    nadia,
    15,
    { origin: "ai", prompt: "What if the cart could not be refilled with water during the day?" },
  );
  const c3 = concept(
    "Reflective shell with reusable cold packs",
    "A light, reflective cart shell plus cold packs frozen overnight at home.",
    [
      { label: "Core mechanism", value: "Reflection + stored cold" },
      { label: "Materials", value: "Reflective panel, foam, cold packs" },
      { label: "Daily upkeep", value: "Freeze packs overnight" },
      { label: "Weak point", value: "Needs a freezer at home" },
    ],
    nadia,
    15,
    { origin: "ai", transformationId: t3.id, status: "exploring", review: { status: "accepted", reviewedBy: nadia, reviewedAt: day(15, 14) } },
  );
  const c4 = concept(
    "Night-charged clay thermal mass",
    "Thick clay blocks cooled overnight release coolness slowly during the day.",
    [
      { label: "Core mechanism", value: "Thermal mass" },
      { label: "Materials", value: "Thick clay blocks" },
      { label: "Daily upkeep", value: "Leave outside overnight" },
      { label: "Weak point", value: "Very heavy" },
    ],
    nadia,
    15,
    { origin: "ai", transformationId: t3.id, status: "rejected", review: { status: "dismissed", reviewedBy: nadia, reviewedAt: day(15, 14) } },
  );
  t3.outputConceptIds.push(c3.id, c4.id);

  const t4 = tr(
    "remix",
    "Make the clay cooler modular",
    "Small cassettes are less fragile than one big clay piece and can be replaced one at a time.",
    [e5.id],
    raka,
    12,
    { inputConceptId: c1.id },
  );
  const c5 = concept(
    "Modular clay cooling cassettes",
    "Swappable clay cassettes with a wet sand core that slot into an insulated, reflective cart frame.",
    [
      { label: "Core mechanism", value: "Evaporative cooling in small cassettes" },
      { label: "Materials", value: "Clay cassettes, sand, reflective frame" },
      { label: "Daily upkeep", value: "Wet each cassette in the morning (about 5 minutes)" },
      { label: "Weak point", value: "Cassettes may crack on rough roads" },
    ],
    raka,
    12,
    {
      transformationId: t4.id,
      parentId: c1.id,
      branch: "modular",
      status: "selected",
      version: 2,
      votes: [nadia, raka, sari],
      history: [
        {
          version: 1,
          title: "Clay cooling cassettes",
          summary: "Small clay cassettes with a wet sand core.",
          attributes: [
            { label: "Core mechanism", value: "Evaporative cooling" },
            { label: "Materials", value: "Clay, sand" },
          ],
          savedAt: day(12),
          savedBy: raka,
          note: "First version",
        },
      ],
      updatedAt: day(6),
    },
  );
  t4.outputConceptIds.push(c5.id);

  project.transformations.push(t1, t2, t3, t4);
  project.concepts.push(c1, c2, c3, c4, c5);

  /* ---------------- tests & evidence ---------------- */
  const test1: TestPlan = {
    id: newId(),
    traceId: nextTraceId(project, "T"),
    title: "Cooling test: clay cassette vs. plain cooler box",
    hypothesis: "A wet clay cassette keeps bottled drinks at least 5°C below air temperature after 4 hours in shade.",
    method: "experiment",
    conceptId: c5.id,
    successCriteria: "At least 5°C below air temperature after 4 hours",
    status: "completed",
    participantsPlanned: undefined,
    startDate: undefined,
    createdBy: raka,
    createdAt: day(11),
    updatedAt: day(8),
  };
  const test2: TestPlan = {
    id: newId(),
    traceId: nextTraceId(project, "T"),
    title: "Vendor interviews about the daily routine",
    hypothesis: "Vendors will accept a morning refill step if it takes under five minutes.",
    method: "interview",
    conceptId: c5.id,
    successCriteria: "Most interviewed vendors say a 5-minute step is acceptable",
    status: "running",
    participantsPlanned: 8,
    participantsActual: 5,
    createdBy: raka,
    createdAt: day(10),
    updatedAt: day(3),
  };
  project.tests.push(test1, test2);

  const ev = (
    basis: Evidence["basis"],
    title: string,
    summary: string,
    stance: Evidence["stance"],
    collectedBy: ID,
    d: number,
    extra: Partial<Evidence> = {},
  ): Evidence => ({
    id: newId(),
    traceId: nextTraceId(project, "EV"),
    basis,
    title,
    summary,
    stance,
    conceptIds: [c5.id],
    collectedBy,
    collectedAt: day(d),
    origin: basis === "ai-assumption" ? "ai" : "human",
    ...extra,
  });
  const ev1 = ev(
    "measured",
    "Cassette stayed cooler than the air after 4 hours",
    "Sample measurement from three runs in shade. Illustrative numbers, not a real result.",
    "supports",
    raka,
    8,
    { testId: test1.id, metric: { name: "Below air temperature after 4 h", value: 6.5, unit: "°C", sampleSize: 3 }, sourceNote: "Thermometer log (sample)" },
  );
  const ev2 = ev(
    "user-feedback",
    "A morning refill is acceptable if it is quick",
    "Sample interview note from vendor interview 3.",
    "supports",
    raka,
    5,
    { testId: test2.id, quote: "I could wet it in the morning if it takes less than five minutes.", sourceNote: "Interview 3 (sample)" },
  );
  const ev3 = ev(
    "ai-assumption",
    "Clay may crack on rough roads",
    "AI assumption (demo): carts are pushed over uneven roads, which could crack clay parts. Not tested yet.",
    "challenges",
    nadia,
    7,
  );
  const ev4 = ev(
    "estimate",
    "Material cost estimate per cassette",
    "Rough estimate from asking one potter (sample). Not verified with suppliers.",
    "neutral",
    sari,
    6,
    { metric: { name: "Estimated cost per cassette", value: 150000, unit: "IDR" } },
  );
  project.evidence.push(ev1, ev2, ev3, ev4);

  /* ---------------- decisions & outcomes ---------------- */
  const dec = (
    title: string,
    rationale: string,
    outcome: Decision["outcome"],
    subjectId: ID,
    decidedBy: ID,
    d: number,
    alternativeIds: ID[] = [],
    evidenceIds: ID[] = [],
  ): Decision => ({
    id: newId(),
    traceId: nextTraceId(project, "DEC"),
    title,
    rationale,
    outcome,
    subject: { type: "concept", id: subjectId },
    alternativeIds,
    evidenceIds,
    decidedBy,
    decidedAt: day(d),
  });
  const d1 = dec(
    "Explore clay-based cooling first",
    "Potters nearby can make clay parts cheaply, so we can prototype within a week.",
    "approved",
    c1.id,
    nadia,
    16,
    [c2.id],
  );
  const d2 = dec(
    "Park the chimney canopy",
    "It makes the cart taller and harder to push in wind. Revisit after the first tests.",
    "parked",
    c2.id,
    nadia,
    14,
    [c1.id],
  );
  const d3 = dec(
    "Select modular clay cassettes for the pilot",
    "The cooling test met the target and vendors accepted a short morning routine. Cassettes also reduce the breakage risk of one large clay piece.",
    "selected",
    c5.id,
    raka,
    4,
    [c1.id, c3.id],
    [ev1.id, ev2.id],
  );
  c1.status = "parked";
  project.decisions.push(d1, d2, d3);

  project.outcomes.push({
    id: newId(),
    traceId: nextTraceId(project, "O"),
    title: "Modular cassettes chosen for a two-vendor pilot",
    description: "The team will build two cassette sets and lend them to two vendors for one week.",
    conceptId: c5.id,
    decisionId: d3.id,
    evidenceIds: [ev1.id, ev2.id],
    createdBy: raka,
    createdAt: day(4, 12),
  });

  /* ---------------- evaluation & risks ---------------- */
  const evaluation = (
    category: Project["evaluations"][number]["category"],
    assessment: Project["evaluations"][number]["assessment"],
    notes: string,
    basis: Project["evaluations"][number]["basis"],
    evidenceIds: ID[],
    authorId: ID,
    d: number,
    origin: "human" | "ai" = "human",
  ) => ({
    id: newId(),
    conceptId: c5.id,
    category,
    assessment,
    notes,
    basis,
    evidenceIds,
    origin,
    review: origin === "ai" ? ({ status: "proposed" } as const) : ({ status: "accepted", reviewedBy: authorId, reviewedAt: day(d) } as const),
    authorId,
    createdAt: day(d),
  });
  project.evaluations.push(
    evaluation("feasibility", "promising", "Sample test met the cooling target in shade. Not yet tested in direct sun.", "measured", [ev1.id], raka, 7),
    evaluation("desirability", "promising", "Interviewed vendors (sample) accept a short morning step.", "user-feedback", [ev2.id], raka, 5),
    evaluation("viability", "uncertain", "Cost per cassette is only a rough estimate from one potter.", "estimate", [ev4.id], sari, 6),
    evaluation("sustainability", "not-assessed", "", "reasoning", [], nadia, 6),
    evaluation(
      "impact",
      "uncertain",
      "AI assumption (demo): spending less on ice could lower vendors' daily costs. No data collected yet.",
      "ai-assumption",
      [],
      nadia,
      5,
      "ai",
    ),
  );

  const risk = (
    title: string,
    description: string,
    likelihood: Risk["likelihood"],
    impact: Risk["impact"],
    createdBy: ID,
    d: number,
    extra: Partial<Risk> = {},
  ): Risk => ({
    id: newId(),
    traceId: nextTraceId(project, "R"),
    title,
    description,
    likelihood,
    impact,
    status: "open",
    conceptId: c5.id,
    origin: "human",
    review: { status: "accepted", reviewedBy: createdBy, reviewedAt: day(d) },
    createdBy,
    createdAt: day(d),
    ...extra,
  });
  project.risks.push(
    risk("Clay breakage on rough roads", "Vibration from uneven roads could crack cassettes.", "medium", "high", nadia, 7, {
      origin: "ai",
      mitigation: "Rubber mounts and a protective frame; test on a rough route.",
    }),
    risk("Water access for the morning refill", "Some vendors may not have easy access to clean water at the start of the day.", "medium", "medium", raka, 5),
    risk("Hygiene of wet surfaces", "Damp sand and clay could grow mould if not dried and cleaned.", "unknown", "high", sari, 5, {
      mitigation: "Ask a food-safety advisor; design cassettes that can be removed and dried.",
    }),
  );

  /* ---------------- blueprint ---------------- */
  const setSection = (key: string, content: string, status: "draft" | "reviewed", by: ID, d: number) => {
    const section = project.blueprint.sections.find((s) => s.key === key);
    if (!section) return;
    section.content = content;
    section.status = status;
    section.lastEditedBy = by;
    section.updatedAt = day(d);
  };
  setSection(
    "description",
    "Cool Cart is a street-food cart with swappable clay cooling cassettes that keep drinks cool through evaporation — no electricity and less bought ice.",
    "reviewed",
    nadia,
    3,
  );
  setSection(
    "problem",
    "Street vendors pay for ice every day, and drinks warm up quickly in the afternoon. Carts have no access to electricity, so fridges are not an option.",
    "reviewed",
    nadia,
    3,
  );
  setSection(
    "target-users",
    "Primary: outdoor street-food and drink vendors. Secondary: the potters who would make and repair cassettes.",
    "draft",
    raka,
    3,
  );
  const impact = project.blueprint.sections.find((s) => s.key === "impact");
  if (impact) {
    impact.aiDraft = {
      content:
        "AI draft (demo): If cassettes keep drinks cool as in the sample test, vendors may buy less ice. This is an assumption until real pilot data is collected — measure ice spending before and during the pilot.",
      generatedAt: day(2),
      provider: "demo",
    };
  }
  project.blueprint.versions.push({
    id: newId(),
    version: 1,
    label: "First outline",
    createdAt: day(3, 16),
    createdBy: nadia,
    sections: cloneData(project.blueprint.sections).map((s) => ({ ...s, aiDraft: undefined })),
  });

  /* ---------------- comments ---------------- */
  project.comments.push(
    { id: newId(), entity: { type: "concept", id: c5.id }, authorId: sari, body: "I can ask the potter whether thinner walls still hold water well.", createdAt: day(9) },
    { id: newId(), entity: { type: "concept", id: c5.id }, authorId: raka, body: "Let's log air temperature next to each run so results are comparable.", createdAt: day(8, 15) },
    { id: newId(), entity: { type: "decision", id: d3.id }, authorId: nadia, body: "Agreed. We still need a rough-road test before the pilot.", createdAt: day(4, 14) },
  );

  /* ---------------- activity (newest first) ---------------- */
  const act = (d: number, h: number, userId: ID | "ai", verb: string, entity: Project["activity"][number]["entity"], summary: string) => ({
    id: newId(),
    at: day(d, h),
    actor: userId === "ai" ? ({ type: "ai", provider: "demo" } as const) : ({ type: "human", userId } as const),
    verb,
    entity,
    summary,
  });
  project.activity = [
    act(2, 11, "ai", "drafted", { type: "blueprint", id: project.id, label: "Impact analysis" }, "Drafted “Impact analysis” (awaiting review)"),
    act(3, 16, nadia, "saved", { type: "blueprint", id: project.id, label: project.blueprint.title }, "Saved blueprint version 1"),
    act(4, 12, raka, "recorded", { type: "outcome", id: project.outcomes[0].id, label: project.outcomes[0].title, traceId: project.outcomes[0].traceId }, `Recorded outcome ${project.outcomes[0].traceId}`),
    act(4, 10, raka, "decided", { type: "decision", id: d3.id, label: d3.title, traceId: d3.traceId }, `Recorded ${d3.traceId}: selected ${c5.traceId}`),
    act(5, 15, raka, "added", { type: "evidence", id: ev2.id, label: ev2.title, traceId: ev2.traceId }, `Added ${ev2.traceId} (user feedback)`),
    act(8, 17, raka, "added", { type: "evidence", id: ev1.id, label: ev1.title, traceId: ev1.traceId }, `Added ${ev1.traceId} (measured)`),
    act(11, 10, raka, "planned", { type: "test", id: test1.id, label: test1.title, traceId: test1.traceId }, `Planned test ${test1.traceId}`),
    act(12, 13, raka, "transformed", { type: "transformation", id: t4.id, label: t4.title, traceId: t4.traceId }, `Created ${t4.traceId} (remix) → ${c5.traceId}`),
    act(15, 14, nadia, "dismissed", { type: "concept", id: c4.id, label: c4.title, traceId: c4.traceId }, `Dismissed AI proposal ${c4.traceId}`),
    act(15, 14, nadia, "accepted", { type: "concept", id: c3.id, label: c3.title, traceId: c3.traceId }, `Accepted AI proposal ${c3.traceId}`),
    act(15, 13, "ai", "proposed", { type: "transformation", id: t3.id, label: t3.title, traceId: t3.traceId }, `Proposed ${t3.traceId} (what-if) → 2 concepts`),
    act(16, 11, nadia, "decided", { type: "decision", id: d1.id, label: d1.title, traceId: d1.traceId }, `Recorded ${d1.traceId}: approved ${c1.traceId}`),
    act(17, 10, nadia, "transformed", { type: "transformation", id: t1.id, label: t1.title, traceId: t1.traceId }, `Created ${t1.traceId} (combine) → ${c1.traceId}`),
    act(20, 9, nadia, "extracted", { type: "element", id: e1.id, label: e1.name, traceId: e1.traceId }, `Extracted ${e1.traceId} from ${r1.traceId}`),
    act(22, 9, nadia, "added", { type: "reference", id: r1.id, label: r1.title, traceId: r1.traceId }, `Added reference ${r1.traceId}`),
    act(23, 16, "ai", "analyzed", { type: "idea", id: project.id, label: "Idea" }, "Proposed an analysis with 8 insights (awaiting review)"),
    act(23, 15, nadia, "revised", { type: "idea", id: project.id, label: "Idea" }, "Saved idea v2 — Filled in problem, users and limits after the gap check"),
    act(24, 11, nadia, "wrote", { type: "idea", id: project.id, label: "Idea" }, "Wrote the initial idea (v1)"),
    act(24, 10, currentUserId, "created", { type: "project", id: project.id, label: project.title }, "Created the sample project “Cool Cart”"),
  ];

  /* ---------------- community (sample showcase) ---------------- */
  const community: CommunityEntry[] = [
    {
      id: "sample-entry-garden",
      title: "Rain-fed classroom garden kit",
      summary: "A stackable planter kit that collects roof rainwater so a class can grow herbs without daily watering.",
      authorId: SAMPLE_USERS.ayu,
      tags: ["education", "water", "gardening"],
      lookingFor: ["feedback", "testers"],
      snapshot: { references: 7, concepts: 4, decisions: 3, evidence: 2, stageLabel: "Testing" },
      feedback: [
        { id: "sample-fb-1", authorId: SAMPLE_USERS.dimas, type: "question", body: "How do you stop mosquitoes breeding in the stored water?", createdAt: day(3), helpfulBy: [SAMPLE_USERS.nadia] },
      ],
      saves: [SAMPLE_USERS.dimas],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(6),
    },
    {
      id: "sample-entry-flashcards",
      title: "Sign-language flashcards for siblings",
      summary: "Picture cards and a simple game that help children learn everyday signs with a deaf brother or sister.",
      authorId: SAMPLE_USERS.dimas,
      tags: ["accessibility", "learning", "family"],
      lookingFor: ["feedback", "collaborators"],
      snapshot: { references: 9, concepts: 3, decisions: 2, evidence: 5, stageLabel: "Evidence-based iteration" },
      feedback: [],
      saves: [],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(9),
    },
    {
      id: "sample-entry-bamboo",
      title: "Bamboo bike rack from workshop offcuts",
      summary: "A bike rack for a school yard built from bamboo offcuts, designed to be assembled by students in one afternoon.",
      authorId: SAMPLE_USERS.sari,
      tags: ["bamboo", "reuse", "school"],
      lookingFor: ["collaborators"],
      snapshot: { references: 5, concepts: 2, decisions: 2, evidence: 1, stageLabel: "Alternative exploration" },
      feedback: [
        { id: "sample-fb-2", authorId: SAMPLE_USERS.ayu, type: "suggestion", body: "Maybe test how it handles rain for a few weeks before finalising the joints.", createdAt: day(2), helpfulBy: [] },
      ],
      saves: [],
      reports: [],
      status: "published",
      isSample: true,
      createdAt: day(12),
    },
  ];

  /* ---------------- notifications ---------------- */
  const notifications: AppNotification[] = [
    {
      id: newId(),
      type: "comment",
      title: "Nadia Putri (sample) commented on DEC-03",
      body: "Agreed. We still need a rough-road test before the pilot.",
      href: `/projects/${project.id}/lineage?node=${d3.traceId}`,
      projectId: project.id,
      createdAt: day(4, 14),
      read: false,
    },
    {
      id: newId(),
      type: "ai",
      title: "An AI draft is waiting for review",
      body: "“Impact analysis” in the Cool Cart blueprint has a demo draft. It will not be applied unless you accept it.",
      href: `/projects/${project.id}/blueprint`,
      projectId: project.id,
      createdAt: day(2, 11),
      read: false,
    },
  ];

  return { users, project, community, notifications };
}
