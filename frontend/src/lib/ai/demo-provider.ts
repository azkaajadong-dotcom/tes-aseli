/**
 * Offline demo AI provider.
 *
 * This is NOT a language model. It is a deterministic, rule-based engine that
 * works only from the user's own project data. It exists so every AI surface
 * of the UI is functional and honest in a local preview:
 * - outputs are always proposals that a person must review;
 * - it never invents sources, URLs, authors, licenses, numbers or results;
 * - anything resembling judgement is labeled as an assumption.
 * A real provider can implement the same `AIProvider` interface later.
 */

import { BLUEPRINT_SECTIONS } from "@/lib/store/core";
import { findGaps, stageSummary, type ProjectGap } from "@/lib/store/derive";
import type {
  Assessment,
  BlueprintSectionKey,
  Concept,
  ConceptAttribute,
  ElementKind,
  EvaluationCategory,
  ExtractedElement,
  ID,
  IdeaDnaStrand,
  IdeaFields,
  IdeaInsight,
  Project,
  Reference,
  ReferenceCategory,
  RiskLevel,
  UserProfile,
} from "@/lib/store/types";

/* ------------------------------------------------------------------ */
/* Locale                                                              */
/* ------------------------------------------------------------------ */

export type AiLocale = "en" | "id";
let aiLocale: AiLocale = "en";
export function setAiLocale(locale: string) {
  aiLocale = locale === "id" ? "id" : "en";
}
export function getAiLocale(): AiLocale {
  return aiLocale;
}
const L = (en: string, id: string) => (aiLocale === "id" ? id : en);

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export const DEMO_PROVIDER_LABEL = "Demo assistant (offline, rule-based)";
export const DEMO_PROVIDER_NOTE =
  "Runs on fixed rules over your own project data. It does not use a language model, browse the web or send data anywhere.";

const DEMO_PROVIDER_LABEL_ID = "Asisten demo (offline, berbasis aturan)";
const DEMO_PROVIDER_NOTE_ID =
  "Berjalan dengan aturan tetap atas data proyek Anda sendiri. Tidak memakai model bahasa, tidak menjelajahi web, dan tidak mengirim data ke mana pun.";

export function demoProviderLabel(): string {
  return L(DEMO_PROVIDER_LABEL, DEMO_PROVIDER_LABEL_ID);
}
export function demoProviderNote(): string {
  return L(DEMO_PROVIDER_NOTE, DEMO_PROVIDER_NOTE_ID);
}

export type InsightProposal = Omit<IdeaInsight, "id" | "traceId" | "review">;

export interface IdeaAnalysisResult {
  dna: IdeaDnaStrand[];
  insights: InsightProposal[];
}

export interface ReferenceSuggestion {
  title: string;
  description: string;
  category: ReferenceCategory;
  domain: string;
  tags: string[];
  /** Why the demo engine suggested it — shown to the user. */
  reason: string;
}

export interface ElementProposal {
  name: string;
  kind: ElementKind;
  description: string;
}

export interface ConceptProposal {
  title: string;
  summary: string;
  attributes: ConceptAttribute[];
  /** One sentence on what changed and why (becomes the transformation rationale). */
  rationale: string;
}

export type RemixFocus = "cost" | "usability" | "sustainability" | "novelty";

export interface FailurePattern {
  title: string;
  description: string;
  /** Why it might apply here — derived from project data. */
  signal: string;
  mitigation: string;
}

export interface EvaluationResult {
  assumptions: { category: EvaluationCategory; assessment: Assessment; notes: string }[];
  failurePatterns: FailurePattern[];
  risks: { title: string; description: string; likelihood: RiskLevel; impact: RiskLevel; mitigation: string }[];
}

export type AssistantIntent = "summarize" | "gaps" | "compare" | "explain" | "improve" | "blueprint" | "help";

export type AssistantProposal =
  | { id: string; kind: "blueprint-draft"; sectionKey: BlueprintSectionKey; title: string; content: string }
  | { id: string; kind: "idea-field"; field: keyof IdeaFields; title: string; content: string };

export interface AssistantReply {
  intent: AssistantIntent;
  /** Plain text with simple markdown-like bullets ("- ") and line breaks. */
  text: string;
  /** Changes the user may apply — never applied automatically. */
  proposals: AssistantProposal[];
  /** In-app links the answer refers to. */
  links: { label: string; segment: string }[];
}

export interface AIProvider {
  id: "demo";
  label: string;
  analyzeIdea(idea: IdeaFields): Promise<IdeaAnalysisResult>;
  suggestReferences(query: string, project: Project): Promise<ReferenceSuggestion[]>;
  classifyReference(input: { title: string; description: string }): Promise<{
    category: ReferenceCategory;
    domain: string;
    tags: string[];
  }>;
  extractElements(reference: Pick<Reference, "title" | "description" | "category">): Promise<ElementProposal[]>;
  remix(input: { concept: Concept; elements: ExtractedElement[]; focus: RemixFocus; bold: boolean }): Promise<ConceptProposal[]>;
  whatIf(input: { concept: Concept; question: string }): Promise<ConceptProposal[]>;
  crossIndustry(input: { concept: Concept; industry: string }): Promise<ConceptProposal[]>;
  evaluateConcept(input: { concept: Concept; project: Project }): Promise<EvaluationResult>;
  draftBlueprintSection(key: BlueprintSectionKey, project: Project, users: Record<ID, UserProfile>): Promise<string>;
  assistant(input: {
    message: string;
    project: Project;
    users: Record<ID, UserProfile>;
    intent?: AssistantIntent;
  }): Promise<AssistantReply>;
}

/* ------------------------------------------------------------------ */
/* Text helpers                                                        */
/* ------------------------------------------------------------------ */

const STOPWORDS = new Set(
  "a an and are as at be but by can could do does for from has have how i if in into is it its just like make more most my need no not of on or our so than that the their them then there these they this to too up us use used uses using very was we were what when where which who why will with without would you your all also any each few get got just many much other some such only own same should".split(
    " ",
  ),
);

function words(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function keywords(text: string, limit = 5) {
  const counts = new Map<string, number>();
  for (const w of words(text)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([w]) => w);
}

const has = (text: string, ...needles: string[]) => {
  const t = text.toLowerCase();
  return needles.some((n) => t.includes(n));
};

function sentenceCase(text: string) {
  const t = text.trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function lowerFirst(text: string) {
  const t = text.trim();
  return t ? t[0].toLowerCase() + t.slice(1) : t;
}

function stripEnd(text: string) {
  return text.trim().replace(/[.!?\s]+$/, "");
}

function clip(text: string, max = 90) {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}

function signalOf(text: string): IdeaDnaStrand["signal"] {
  const t = text.trim();
  if (!t) return "missing";
  return t.split(/\s+/).length >= 8 ? "clear" : "partial";
}

function hashOf(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 33 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Simulated latency so loading states are visible; deterministic per input. */
function think(seed: string, base = 450) {
  const ms = base + (hashOf(seed) % 5) * 110;
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

const CONTEXTS: [string[], string, string][] = [
  [["school", "class", "student", "teacher", "pupil", "sekolah", "kelas", "siswa", "murid", "guru"], "Schools and classrooms", "Sekolah dan ruang kelas"],
  [["campus", "university", "college", "kampus", "kuliah", "mahasiswa"], "Campuses", "Kampus"],
  [["street", "vendor", "market", "stall", "cart", "jalan", "pasar", "gerobak", "pedagang", "lapak"], "Streets and markets", "Jalan dan pasar"],
  [["home", "house", "family", "kitchen", "household", "rumah", "keluarga", "dapur"], "Homes and families", "Rumah dan keluarga"],
  [["farm", "crop", "harvest", "garden", "plant", "petani", "ladang", "panen", "kebun", "tanaman"], "Farms and gardens", "Lahan dan kebun"],
  [["hospital", "clinic", "health", "patient", "elderly", "rumah sakit", "klinik", "kesehatan", "pasien", "lansia"], "Health and care settings", "Layanan kesehatan dan perawatan"],
  [["village", "rural", "remote", "kampung", "pedesaan", "terpencil"], "Rural communities", "Masyarakat desa"],
  [["city", "urban", "commute", "traffic", "di kota", "kota besar", "perkotaan", "macet"], "Cities", "Kota"],
  [["app", "online", "digital", "website", "platform", "aplikasi", "situs", "platform digital"], "Digital products", "Produk digital"],
  [["office", "workplace", "team", "company", "kantor", "perusahaan", "tempat kerja"], "Workplaces", "Tempat kerja"],
];

function inferContext(text: string) {
  for (const [needles, en, id] of CONTEXTS) if (has(text, ...needles)) return L(en, id);
  return "";
}

function inferMechanism(rawIdea: string) {
  const match = rawIdea.match(/\b(?:that|which|by|using|uses|through|with|yang|dengan|pakai|memakai|supaya)\b\s+(.+)/i);
  if (match) return sentenceCase(clip(stripEnd(match[1]), 110));
  const kws = keywords(rawIdea, 3);
  return kws.length ? L(`Built around: ${kws.join(", ")}`, `Dibangun di sekitar: ${kws.join(", ")}`) : "";
}

/* ------------------------------------------------------------------ */
/* Idea analysis                                                       */
/* ------------------------------------------------------------------ */

async function analyzeIdea(idea: IdeaFields): Promise<IdeaAnalysisResult> {
  const all = Object.values(idea).join(" ");
  await think(all, 700);

  const mechanism = inferMechanism(idea.rawIdea);
  const context = inferContext(all);
  const notDescribed = L("Not described yet", "Belum dijelaskan");
  const dna: IdeaDnaStrand[] = [
    { label: L("Problem", "Masalah"), value: idea.problem.trim() || notDescribed, source: "user-input", signal: signalOf(idea.problem) },
    { label: L("Audience", "Pengguna"), value: idea.targetUsers.trim() || notDescribed, source: "user-input", signal: signalOf(idea.targetUsers) },
    { label: L("Mechanism", "Mekanisme"), value: mechanism || L("Not clear yet — how does it work?", "Belum jelas — bagaimana cara kerjanya?"), source: "ai-inference", signal: mechanism ? "partial" : "missing" },
    { label: L("Value", "Nilai"), value: idea.expectedOutcome.trim() || notDescribed, source: "user-input", signal: signalOf(idea.expectedOutcome) },
    { label: L("Context", "Konteks"), value: context || L("Not specified — where will this be used?", "Belum disebutkan — di mana ini akan dipakai?"), source: "ai-inference", signal: context ? "partial" : "missing" },
    { label: L("Constraint", "Batasan"), value: idea.limitations.trim() || notDescribed, source: "user-input", signal: signalOf(idea.limitations) },
  ];

  const insights: InsightProposal[] = [];

  // Problem framing
  if (idea.problem.trim()) {
    insights.push({
      kind: "problem",
      title: L(`How might we ${lowerFirst(clip(stripEnd(idea.problem), 110))}?`, `Bagaimana kita bisa ${lowerFirst(clip(stripEnd(idea.problem), 110))}?`),
      detail: L(
        "Reframing the problem as a question keeps the goal open to more than one solution.",
        "Merumuskan ulang masalah sebagai pertanyaan membuka tujuan pada lebih dari satu solusi.",
      ),
      basis: L("Based on your problem statement", "Berdasarkan rumusan masalah Anda"),
    });
  }

  // Target users
  if (idea.targetUsers.trim()) {
    if (has(idea.targetUsers, "everyone", "people", "anyone", "users", "public", "semua orang", "orang banyak", "siapa saja", "pengguna umum", "publik")) {
      insights.push({
        kind: "target-user",
        title: L("Narrow the audience to one specific person", "Persempit sasaran ke satu orang yang spesifik"),
        detail: L(
          "Broad audiences are hard to test. Describe one person: their age, setting and what they do today.",
          "Sasaran yang luas sulit diuji. Jelaskan satu orang: usianya, tempatnya, dan apa yang ia lakukan sekarang.",
        ),
        basis: L("Your target users are described broadly", "Pengguna sasaran Anda dijelaskan secara luas"),
      });
    }
    insights.push({
      kind: "target-user",
      title: L("Consider who else is affected", "Pertimbangkan siapa lagi yang terdampak"),
      detail: L(
        "People who pay for, maintain, supervise or supply the solution often decide whether it is used.",
        "Orang yang membayar, merawat, mengawasi, atau memasok solusi sering menentukan apakah solusi itu dipakai.",
      ),
      basis: L("Your target users mention only the primary group", "Pengguna sasaran Anda hanya menyebut kelompok utama"),
    });
  }

  // Goals & functions
  if (idea.expectedOutcome.trim()) {
    insights.push({
      kind: "goal",
      title: L("Make the expected outcome measurable", "Buat hasil yang diharapkan bisa diukur"),
      detail: L(
        `Turn “${clip(stripEnd(idea.expectedOutcome), 80)}” into something you can count or measure — time, cost, temperature, number of people.`,
        `Ubah “${clip(stripEnd(idea.expectedOutcome), 80)}” menjadi sesuatu yang bisa dihitung atau diukur — waktu, biaya, suhu, jumlah orang.`,
      ),
      basis: L("Based on your expected outcome", "Berdasarkan hasil yang diharapkan"),
    });
  }
  const clauses = idea.rawIdea
    .split(/,|\band\b|\bwithout\b|\bso that\b|\bdan\b|\btanpa\b|\bsupaya\b|;/i)
    .map((c) => stripEnd(c))
    .filter((c) => c.split(/\s+/).length >= 3)
    .slice(0, 3);
  for (const clause of clauses) {
    insights.push({
      kind: "function",
      title: L(`Function: ${lowerFirst(clip(clause, 80))}`, `Fungsi: ${lowerFirst(clip(clause, 80))}`),
      detail: L(
        "A function implied by your idea. Check that each function serves the problem.",
        "Fungsi yang tersirat dari ide Anda. Pastikan setiap fungsi melayani masalahnya.",
      ),
      basis: L("Inferred from your raw idea", "Disimpulkan dari ide mentah Anda"),
    });
  }

  // Creative gap detector
  const gapQuestions: [keyof IdeaFields, string, string][] = [
    ["problem", L("What problem does this solve, and for whom?", "Masalah apa yang diselesaikan, dan untuk siapa?"), L("The problem field is empty or very short", "Kolom masalah kosong atau sangat singkat")],
    ["targetUsers", L("Who experiences this problem most?", "Siapa yang paling sering mengalami masalah ini?"), L("The target users field is empty or very short", "Kolom pengguna sasaran kosong atau sangat singkat")],
    ["expectedOutcome", L("What will be different if it works?", "Apa yang akan berbeda jika ini berhasil?"), L("The expected outcome field is empty or very short", "Kolom hasil yang diharapkan kosong atau sangat singkat")],
    ["limitations", L("What limits do you have — budget, time, materials, skills?", "Apa batasan Anda — anggaran, waktu, bahan, keterampilan?"), L("The limitations field is empty or very short", "Kolom batasan kosong atau sangat singkat")],
  ];
  for (const [field, question, basis] of gapQuestions) {
    if (signalOf(idea[field]) !== "clear") {
      insights.push({
        kind: "gap",
        title: question,
        detail: L("Answering this makes the rest of the analysis more useful.", "Menjawab ini membuat sisa analisis lebih berguna."),
        basis,
      });
    }
  }
  if (!/\d/.test(all)) {
    insights.push({
      kind: "gap",
      title: L("Add at least one number", "Tambahkan setidaknya satu angka"),
      detail: L(
        "How many people, how much money, how long, how far? Numbers make the idea testable.",
        "Berapa orang, berapa uang, berapa lama, berapa jauh? Angka membuat ide bisa diuji.",
      ),
      basis: L("No numbers appear in your idea", "Tidak ada angka dalam ide Anda"),
    });
  }
  if (!context) {
    insights.push({
      kind: "gap",
      title: L("Where will this be used?", "Di mana ini akan dipakai?"),
      detail: L(
        "The setting changes what is practical: indoors or outdoors, at home or in public.",
        "Tempat pemakaian mengubah apa yang praktis: di dalam atau di luar ruangan, di rumah atau di ruang publik.",
      ),
      basis: L("No setting could be identified", "Tidak ada tempat yang bisa dikenali"),
    });
  }

  // Development suggestions
  insights.push({
    kind: "suggestion",
    title: L("Find references from a different field", "Cari referensi dari bidang lain"),
    detail: L(
      "Look at how nature, traditional practices or another industry solve the same function.",
      "Lihat bagaimana alam, praktik tradisional, atau industri lain menyelesaikan fungsi yang sama.",
    ),
    basis: L("General development practice", "Praktik pengembangan umum"),
  });
  insights.push({
    kind: "suggestion",
    title: L("Write your riskiest assumption as a test", "Tulis asumsi paling berisiko sebagai pengujian"),
    detail: L(
      "Which belief, if wrong, would sink the idea? Plan the smallest test that could prove it wrong.",
      "Keyakinan mana yang, jika keliru, bisa menenggelamkan ide ini? Rencanakan uji terkecil yang bisa membuktikannya salah.",
    ),
    basis: L("General development practice", "Praktik pengembangan umum"),
  });
  if (has(all, "child", "kid", "student", "school", "teen", "young", "anak", "bocah", "remaja", "siswa", "sekolah")) {
    insights.push({
      kind: "suggestion",
      title: L("Plan consent and safety for testing with young people", "Rencanakan izin dan keselamatan untuk pengujian dengan anak muda"),
      detail: L(
        "Testing with minors usually needs guardian consent and an adult present.",
        "Pengujian dengan anak di bawah umur biasanya memerlukan izin orang tua atau wali dan kehadiran orang dewasa.",
      ),
      basis: L("Your idea mentions young people", "Ide Anda menyebut anak muda"),
    });
  }
  if (has(all, "cheap", "low-cost", "low cost", "afford", "budget", "price", "cost", "murah", "hemat", "biaya", "anggaran", "harga")) {
    insights.push({
      kind: "suggestion",
      title: L("Set a target cost and check it early", "Tetapkan target biaya dan periksa lebih awal"),
      detail: L(
        "Write down the maximum cost you can accept and compare it with real supplier prices.",
        "Tuliskan biaya maksimum yang bisa Anda terima dan bandingkan dengan harga pemasok sebenarnya.",
      ),
      basis: L("Your idea mentions cost", "Ide Anda menyebut biaya"),
    });
  }
  if (has(all, "app", "website", "online", "digital", "aplikasi", "situs", "platform digital")) {
    insights.push({
      kind: "suggestion",
      title: L("Sketch the core screen on paper first", "Sketsa layar inti di kertas terlebih dahulu"),
      detail: L(
        "Test the main task with paper sketches before building anything.",
        "Uji tugas utama dengan sketsa kertas sebelum membangun apa pun.",
      ),
      basis: L("Your idea is a digital product", "Ide Anda adalah produk digital"),
    });
  }
  if (has(all, "plastic", "waste", "energy", "environment", "eco", "recycl", "sustainab", "plastik", "sampah", "energi", "lingkungan", "daur ulang")) {
    insights.push({
      kind: "suggestion",
      title: L("Check the full life cycle", "Periksa seluruh siklus hidup"),
      detail: L(
        "Consider materials, use, repair and disposal — not only the moment of use.",
        "Pertimbangkan bahan, pemakaian, perbaikan, dan pembuangan — bukan hanya saat dipakai.",
      ),
      basis: L("Your idea mentions environmental goals", "Ide Anda menyebut tujuan lingkungan"),
    });
  }

  return { dna, insights };
}

/* ------------------------------------------------------------------ */
/* References                                                          */
/* ------------------------------------------------------------------ */

/** Built per call so `L(...)` follows the active locale instead of the import-time locale. */
const analogies = (): { keys: string[]; title: string; description: string; category: ReferenceCategory; domain: string }[] => [
  { keys: ["cool", "heat", "hot", "temperature", "cold", "dingin", "panas", "suhu", "sejuk"], title: L("Evaporative cooling in traditional architecture", "Pendinginan evaporatif dalam arsitektur tradisional"), description: L("Many hot regions use wet surfaces, shade and airflow to cool spaces without power.", "Banyak daerah panas memakai permukaan basah, naungan, dan aliran udara untuk mendinginkan ruang tanpa listrik."), category: "culture", domain: L("Architecture", "Arsitektur") },
  { keys: ["cool", "heat", "hot", "temperature", "dingin", "panas", "suhu"], title: L("How animals shed or keep heat", "Cara hewan melepas atau menjaga panas"), description: L("Animals regulate temperature through body shape, surface area, colour and behaviour.", "Hewan mengatur suhu lewat bentuk tubuh, luas permukaan, warna, dan perilaku."), category: "nature", domain: L("Biology", "Biologi") },
  { keys: ["water", "rain", "dry", "drought", "irrigat", "air minum", "air bersih", "air hujan", "kekeringan", "irigasi"], title: L("Fog and dew harvesting", "Pemanenan kabut dan embun"), description: L("Some plants, animals and nets collect water from humid air.", "Sebagian tumbuhan, hewan, dan jaring menampung air dari udara lembap."), category: "nature", domain: L("Biology / engineering", "Biologi / teknik") },
  { keys: ["water", "filter", "clean", "dirty", "air kotor", "air keruh", "menyaring", "saringan", "bersih", "kotor", "jernih"], title: L("Natural filtration in wetlands", "Penyaringan alami di lahan basah"), description: L("Wetlands slow water down and filter it through layers of soil, roots and microbes.", "Lahan basah memperlambat air dan menyaringnya lewat lapisan tanah, akar, dan mikroba."), category: "nature", domain: L("Ecology", "Ekologi") },
  { keys: ["store", "storage", "keep", "fresh", "food", "spoil", "simpan", "segar", "makanan", "kedaluwarsa", "awet"], title: L("Traditional food preservation", "Pengawetan makanan tradisional"), description: L("Drying, fermenting, salting and cool storage keep food usable without refrigeration.", "Pengeringan, fermentasi, pengasinan, dan penyimpanan dingin membuat makanan tetap awet tanpa lemari es."), category: "culture", domain: L("Food", "Pangan") },
  { keys: ["carry", "transport", "move", "push", "bike", "travel", "delivery", "angkut", "bawa", "dorong", "mengantar", "sepeda"], title: L("Modular containers in logistics", "Kontainer modular dalam logistik"), description: L("Standard, stackable units make goods easier to move, swap and repair.", "Unit standar yang bisa ditumpuk memudahkan barang dipindahkan, ditukar, dan diperbaiki."), category: "process", domain: L("Logistics", "Logistik") },
  { keys: ["learn", "student", "teach", "school", "study", "lesson", "belajar", "siswa", "murid", "mengajar", "sekolah", "pelajaran"], title: L("Feedback loops in game design", "Umpan balik berulang dalam desain permainan"), description: L("Games show progress, give fast feedback and raise difficulty gradually.", "Permainan menunjukkan kemajuan, memberi umpan balik cepat, dan menaikkan tingkat kesulitan secara bertahap."), category: "art-design", domain: L("Game design", "Desain permainan") },
  { keys: ["habit", "remember", "routine", "motivat", "daily", "kebiasaan", "ingat", "rutin", "harian"], title: L("Habit cues in everyday products", "Pemicu kebiasaan dalam produk sehari-hari"), description: L("Products tie a new behaviour to an existing routine and a visible cue.", "Produk mengikat perilaku baru pada rutinitas yang sudah ada dan pemicu yang terlihat."), category: "product", domain: L("Behaviour design", "Desain perilaku") },
  { keys: ["safe", "safety", "danger", "accident", "risk", "keselamatan", "bahaya", "kecelakaan", "risiko"], title: L("Checklists in aviation and surgery", "Daftar periksa dalam penerbangan dan bedah"), description: L("Short checklists catch simple mistakes in high-stakes routines.", "Daftar periksa singkat menangkap kesalahan sederhana dalam rutinitas berisiko tinggi."), category: "process", domain: L("Safety", "Keselamatan") },
  { keys: ["light", "dark", "night", "lamp", "cahaya", "gelap", "malam", "lampu"], title: L("Bioluminescence and light guides", "Bioluminesensi dan pemandu cahaya"), description: L("Some organisms and materials guide or produce light very efficiently.", "Sebagian organisme dan bahan memandu atau menghasilkan cahaya dengan sangat efisien."), category: "nature", domain: L("Biology / optics", "Biologi / optik") },
  { keys: ["shade", "sun", "shelter", "roof", "tent", "teduh", "naungan", "matahari", "atap", "tenda"], title: L("Tensile shade structures", "Struktur naungan tarik"), description: L("Fabric stretched over light frames provides shade with little material.", "Kain yang direntangkan di atas rangka ringan memberi naungan dengan sedikit bahan."), category: "technology", domain: L("Architecture", "Arsitektur") },
  { keys: ["waste", "plastic", "recycl", "reuse", "trash", "sampah", "plastik", "daur ulang", "pakai ulang"], title: L("Deposit-return systems", "Sistem titip-kembali"), description: L("A small refundable deposit encourages people to return containers.", "Uang jaminan kecil yang bisa dikembalikan mendorong orang mengembalikan wadah."), category: "service", domain: L("Circular economy", "Ekonomi sirkular") },
  { keys: ["energy", "power", "electric", "battery", "solar", "energi", "listrik", "baterai", "surya"], title: L("Passive design before active power", "Desain pasif sebelum daya aktif"), description: L("Reduce the energy need first (shade, insulation, orientation), then add power.", "Kurangi kebutuhan energi dulu (naungan, isolasi, orientasi), baru tambahkan daya."), category: "technology", domain: L("Energy", "Energi") },
  { keys: ["access", "disab", "blind", "deaf", "wheelchair", "elderly", "disabilitas", "tunanetra", "tunarungu", "kursi roda", "lansia"], title: L("Universal design principles", "Prinsip desain universal"), description: L("Design that works for people with disabilities often works better for everyone.", "Desain yang bekerja untuk penyandang disabilitas sering kali lebih baik untuk semua orang."), category: "research", domain: L("Accessibility", "Aksesibilitas") },
  { keys: ["community", "share", "neighbour", "neighbor", "together", "local", "komunitas", "berbagi", "tetangga", "bersama", "warga"], title: L("Tool libraries and sharing schemes", "Perpustakaan alat dan skema berbagi"), description: L("Communities share rarely used items through simple lending systems.", "Komunitas berbagi barang yang jarang dipakai lewat sistem peminjaman sederhana."), category: "service", domain: L("Community", "Komunitas") },
  { keys: ["health", "sick", "monitor", "patient", "care", "sehat", "sakit", "pasien", "perawatan", "kesehatan"], title: L("Low-cost diagnostics in field medicine", "Diagnostik murah dalam kedokteran lapangan"), description: L("Simple, robust tools designed for places without labs or power.", "Alat sederhana dan tahan banting yang dirancang untuk tempat tanpa laboratorium atau listrik."), category: "research", domain: L("Health", "Kesehatan") },
  { keys: ["grow", "plant", "garden", "farm", "seed", "tumbuh", "tanam", "kebun", "petani", "bertani", "benih"], title: L("Companion planting", "Penanaman pendamping"), description: L("Some plants protect or feed each other when grown together.", "Sebagian tanaman saling melindungi atau memberi nutrisi saat ditanam bersama."), category: "nature", domain: L("Agriculture", "Pertanian") },
  { keys: ["pay", "money", "price", "trust", "sell", "buy", "bayar", "uang", "harga", "percaya", "jual", "membeli"], title: L("Rotating savings groups", "Kelompok simpanan bergilir"), description: L("Members contribute regularly and take turns receiving the pool — trust built by routine.", "Anggota menyetor rutin dan bergiliran menerima kumpulan dana — kepercayaan yang dibangun lewat kebiasaan."), category: "culture", domain: L("Finance", "Keuangan") },
  { keys: ["repair", "fix", "broken", "maintain", "perbaiki", "memperbaiki", "rusak", "rawat"], title: L("Design for repair in modular electronics", "Desain untuk perbaikan pada elektronik modular"), description: L("Parts that can be swapped with simple tools extend product life.", "Bagian yang bisa diganti dengan alat sederhana memperpanjang umur produk."), category: "product", domain: L("Electronics", "Elektronik") },
  { keys: ["pack", "package", "wrap", "box", "kemas", "bungkus", "kotak"], title: L("Origami-based folding", "Lipatan berbasis origami"), description: L("Folding patterns let flat sheets become strong, compact 3D shapes.", "Pola lipatan memungkinkan lembaran datar menjadi bentuk 3D yang kuat dan ringkas."), category: "art-design", domain: L("Design / engineering", "Desain / teknik") },
];

async function suggestReferences(query: string, project: Project): Promise<ReferenceSuggestion[]> {
  const text = `${query} ${project.idea.rawIdea} ${project.idea.problem}`;
  await think(text, 650);
  const existing = new Set(project.references.map((r) => r.title.toLowerCase()));
  const titleOf = (a: { title: string }) => L(`Search direction: ${a.title}`, `Arah pencarian: ${a.title}`);
  // Check both locales so a direction kept in English is not offered again in Indonesian (and vice versa).
  const isExisting = (a: { title: string }) =>
    existing.has(`search direction: ${a.title}`.toLowerCase()) || existing.has(`arah pencarian: ${a.title}`.toLowerCase());
  const scored = analogies().map((a) => ({ a, score: a.keys.filter((k) => has(text, k)).length }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  const picked = scored
    .map((x) => x.a)
    .filter((a) => !isExisting(a))
    .slice(0, 4);
  const kws = keywords(query || project.idea.rawIdea, 2);
  const topic = kws[0] ?? L("the core function", "fungsi inti");
  const suggestions: ReferenceSuggestion[] = picked.map((a) => ({
    title: titleOf(a),
    description: a.description,
    category: a.category,
    domain: a.domain,
    tags: a.keys.slice(0, 3),
    reason: L(
      `Your text mentions ${a.keys.filter((k) => has(text, k)).slice(0, 2).map((k) => `“${k}”`).join(" and ")}.`,
      `Teks Anda menyebut ${a.keys.filter((k) => has(text, k)).slice(0, 2).map((k) => `“${k}”`).join(", ")}.`,
    ),
  }));
  if (suggestions.length < 3) {
    suggestions.push(
      {
        title: L(`Search direction: how nature handles ${topic}`, `Arah pencarian: bagaimana alam menangani ${topic}`),
        description: L(
          `Look for organisms or ecosystems that solve a problem similar to “${topic}”.`,
          `Cari organisme atau ekosistem yang menyelesaikan masalah serupa dengan “${topic}”.`,
        ),
        category: "nature",
        domain: L("Biomimicry", "Biomimikri"),
        tags: [topic, "biomimicry"],
        reason: L(
          "Cross-industry discovery: nature is a common source of transferable mechanisms.",
          "Penemuan lintas industri: alam adalah sumber umum mekanisme yang bisa ditransfer.",
        ),
      },
      {
        title: L(`Search direction: a traditional craft related to ${topic}`, `Arah pencarian: kerajinan tradisional yang terkait dengan ${topic}`),
        description: L(
          "Traditional practices often solve everyday problems with local materials.",
          "Praktik tradisional sering menyelesaikan masalah sehari-hari dengan bahan lokal.",
        ),
        category: "culture",
        domain: L("Craft and tradition", "Kerajinan dan tradisi"),
        tags: [topic, "tradition"],
        reason: L(
          "Cross-industry discovery: traditional solutions are often low-cost.",
          "Penemuan lintas industri: solusi tradisional sering kali berbiaya rendah.",
        ),
      },
    );
  }
  return suggestions.slice(0, 5);
}

const CATEGORY_RULES: [ReferenceCategory, string[]][] = [
  ["nature", ["animal", "plant", "insect", "bird", "fish", "termite", "leaf", "biolog", "nature", "ecosystem", "mound", "coral", "hewan", "tumbuhan", "serangga", "burung", "ikan", "rayap", "daunnya", "ekosistem", "karang"]],
  ["research", ["study", "paper", "journal", "research", "experiment", "survey", "trial", "data", "studi", "penelitian", "riset", "eksperimen", "survei", "jurnal", "makalah"]],
  ["culture", ["tradition", "traditional", "craft", "ritual", "heritage", "folk", "local practice", "jar", "pottery", "tradisi", "kerajinan", "warisan", "rakyat", "gerabah", "tembikar", "periuk"]],
  ["art-design", ["art", "design", "illustration", "pattern", "aesthetic", "origami", "graphic", "game", "desain", "ilustrasi", "estetika", "grafis", "permainan"]],
  ["service", ["service", "subscription", "delivery", "lending", "booking", "membership", "layanan", "langganan", "peminjaman", "keanggotaan"]],
  ["process", ["process", "method", "workflow", "checklist", "procedure", "routine", "system", "proses", "metode", "alur kerja", "daftar periksa", "prosedur", "rutinitas", "sistem"]],
  ["technology", ["technology", "sensor", "coating", "engine", "circuit", "material", "evaporat", "solar", "motor", "teknologi", "lapisan", "mesin", "rangkaian", "penguapan"]],
  ["product", ["product", "device", "tool", "backpack", "bottle", "box", "kit", "app", "cart", "produk", "perangkat", "botol", "kotak", "aplikasi", "gerobak"]],
];

async function classifyReference(input: { title: string; description: string }) {
  const text = `${input.title} ${input.description}`;
  await think(text, 350);
  let best: ReferenceCategory = "other";
  let bestScore = 0;
  for (const [category, needles] of CATEGORY_RULES) {
    const score = needles.filter((n) => has(text, n)).length;
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  const domain =
    inferContext(text) ||
    (best === "nature" ? L("Biology", "Biologi") : best === "culture" ? L("Craft and tradition", "Kerajinan dan tradisi") : L("General", "Umum"));
  return { category: best, domain, tags: keywords(text, 3) };
}

const KIND_RULES: [ElementKind, string[]][] = [
  ["material", ["clay", "wood", "bamboo", "metal", "plastic", "fabric", "foam", "paper", "glass", "sand", "coating", "material", "fibre", "fiber", "tanah liat", "kayu", "bambu", "logam", "kain", "kertas", "kaca", "pasir"]],
  ["mechanism", ["evaporat", "airflow", "air ", "pressure", "gravity", "heat", "cool", "flow", "pump", "filter", "rotat", "spring", "drive", "pull", "absorb", "penguapan", "aliran udara", "tekanan", "gravitasi", "panas", "dingin", "pompa", "menyaring", "putar", "pegas", "tarik", "serap"]],
  ["form", ["shape", "nested", "layer", "modular", "fold", "stack", "container", "frame", "compartment", "box", "structure", "bentuk", "bersarang", "lapis", "lipat", "tumpuk", "wadah", "rangka", "sekat", "kotak", "struktur"]],
  ["interaction", ["user", "tap", "press", "swipe", "hold", "refill", "share", "touch", "open", "carry", "pengguna", "tekan", "geser", "tahan", "isi ulang", "sentuh", "buka", "membawa"]],
  ["business-model", ["deposit", "subscription", "price", "pay", "rent", "lend", "sell", "titip", "langganan", "harga", "bayar", "menyewa", "meminjam", "menjual"]],
  ["aesthetic", ["colour", "color", "texture", "beautiful", "style", "look", "warna", "tekstur", "indah", "gaya", "tampilan"]],
  ["function", ["keep", "store", "protect", "collect", "measure", "show", "guide", "simpan", "melindungi", "mengumpulkan", "mengukur", "menunjukkan", "memandu"]],
];

function kindFor(text: string): ElementKind {
  for (const [kind, needles] of KIND_RULES) if (has(text, ...needles)) return kind;
  return "principle";
}

async function extractElements(reference: Pick<Reference, "title" | "description" | "category">): Promise<ElementProposal[]> {
  const text = `${reference.title}. ${reference.description}`;
  await think(text, 550);
  const clauses = reference.description
    .split(/[.;]|,\s(?:and|while|so)\s|\bwhich\b|\bthat\b|\byang\b/i)
    .map((c) => stripEnd(c))
    .filter((c) => c.split(/\s+/).length >= 4)
    .slice(0, 3);
  const out: ElementProposal[] = clauses.map((clause) => {
    const name = sentenceCase(clip(clause.split(/\s+/).slice(0, 7).join(" "), 60));
    return { name, kind: kindFor(clause), description: sentenceCase(stripEnd(clause)) + "." };
  });
  if (out.length === 0) {
    out.push({
      name: L(`Core idea of ${clip(reference.title, 40)}`, `Ide inti dari ${clip(reference.title, 40)}`),
      kind: kindFor(text),
      description: L(
        "Describe in your own words what makes this reference work.",
        "Jelaskan dengan kata-kata Anda sendiri apa yang membuat referensi ini berhasil.",
      ),
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

function withAttribute(attrs: ConceptAttribute[], label: string, value: string) {
  const next = attrs.filter((a) => a.label !== label);
  next.push({ label, value });
  return next;
}

const FOCUS_LABELS: Record<RemixFocus, [string, string]> = {
  cost: ["cost", "biaya"],
  usability: ["usability", "kemudahan pemakaian"],
  sustainability: ["sustainability", "keberlanjutan"],
  novelty: ["novelty", "kebaruan"],
};

const focusCopy = (): Record<RemixFocus, { prefix: string; suffix: string; change: string; attr: [string, string] }> => ({
  cost: {
    prefix: L("Lower-cost", "Biaya lebih rendah"),
    suffix: L("", "berbiaya lebih rendah"),
    change: L("replaces costly parts with cheaper, locally available ones", "mengganti bagian mahal dengan bagian yang lebih murah dan tersedia secara lokal"),
    attr: [L("Cost driver", "Pendorong biaya"), L("Local, low-cost materials", "Bahan lokal berbiaya rendah")],
  },
  usability: {
    prefix: L("Easier-to-use", "Lebih mudah dipakai"),
    suffix: L("", "lebih mudah dipakai"),
    change: L("removes steps so a first-time user succeeds without help", "menghapus langkah agar pengguna baru berhasil tanpa bantuan"),
    attr: [L("Ease of use", "Kemudahan pemakaian"), L("Fewer steps for the user", "Lebih sedikit langkah bagi pengguna")],
  },
  sustainability: {
    prefix: L("Repairable", "Bisa diperbaiki"),
    suffix: L("", "bisa diperbaiki"),
    change: L("uses parts that can be repaired, reused or composted", "memakai bagian yang bisa diperbaiki, dipakai ulang, atau dikomposkan"),
    attr: [L("End of life", "Akhir masa pakai"), L("Repair or reuse parts", "Bagian yang bisa diperbaiki atau dipakai ulang")],
  },
  novelty: {
    prefix: L("Unexpected", "Tak terduga"),
    suffix: L("", "tak terduga"),
    change: L("pushes the core mechanism into an unusual form", "mendorong mekanisme inti ke bentuk yang tidak biasa"),
    attr: [L("Novelty", "Kebaruan"), L("Unusual form of the core mechanism", "Bentuk tidak biasa dari mekanisme inti")],
  },
});

// Prefixes/suffixes produced by earlier remix runs in either locale — stripped before re-prefixing.
const REMIX_PREFIX_RE = /^(Lower-cost|Easier-to-use|Repairable|Unexpected|Biaya lebih rendah|Lebih mudah dipakai|Bisa diperbaiki|Tak terduga)\s+/i;
const REMIX_SUFFIX_RE = /\s+(berbiaya lebih rendah|lebih mudah dipakai|bisa diperbaiki|tak terduga)$/i;

async function remix(input: { concept: Concept; elements: ExtractedElement[]; focus: RemixFocus; bold: boolean }): Promise<ConceptProposal[]> {
  const { concept, elements, focus, bold } = input;
  await think(`${concept.id}${focus}${bold}`, 800);
  const copy = focusCopy()[focus];
  const base = concept.title.replace(REMIX_PREFIX_RE, "").replace(REMIX_SUFFIX_RE, "");
  const proposals: ConceptProposal[] = [
    {
      title: L(`${copy.prefix} ${lowerFirst(base)}`, `${base} ${copy.suffix}`),
      summary: L(
        `A variant of ${concept.traceId} that ${copy.change}.`,
        `Varian dari ${concept.traceId} yang ${copy.change}.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), copy.attr[0], copy.attr[1]),
      rationale: L(
        `Remix of ${concept.traceId} focused on ${focus}: ${copy.change}.`,
        `Remix dari ${concept.traceId} yang berfokus pada ${labelOf(FOCUS_LABELS, focus)}: ${copy.change}.`,
      ),
    },
  ];
  for (const el of elements.slice(0, bold ? 2 : 1)) {
    proposals.push({
      title: L(`${base} with ${lowerFirst(el.name)}`, `${base} dengan ${lowerFirst(el.name)}`),
      summary: L(
        `Combines ${concept.traceId} with ${el.traceId} (${lowerFirst(el.name)}): ${lowerFirst(stripEnd(el.description))}.`,
        `Menggabungkan ${concept.traceId} dengan ${el.traceId} (${lowerFirst(el.name)}): ${lowerFirst(stripEnd(el.description))}.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Added element", "Elemen tambahan"), `${el.traceId} — ${el.name}`),
      rationale: L(
        `Remix of ${concept.traceId} adding ${el.traceId}${bold ? " (bold remix)" : ""}.`,
        `Remix dari ${concept.traceId} yang menambahkan ${el.traceId}${bold ? " (remix berani)" : ""}.`,
      ),
    });
  }
  if (bold) {
    proposals.push({
      title: L(`${base}, reversed`, `${base}, dibalik`),
      summary: L(
        `Flips the main assumption of ${concept.traceId}: what if the user did the opposite of today?`,
        `Membalik asumsi utama ${concept.traceId}: bagaimana jika pengguna melakukan kebalikan dari hari ini?`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Changed assumption", "Asumsi yang diubah"), L("Main step reversed", "Langkah utama dibalik")),
      rationale: L(
        `Bold remix of ${concept.traceId}: inverts its main assumption.`,
        `Remix berani dari ${concept.traceId}: membalik asumsi utamanya.`,
      ),
    });
  }
  return proposals;
}

async function whatIf(input: { concept: Concept; question: string }): Promise<ConceptProposal[]> {
  const { concept, question } = input;
  await think(question, 800);
  const q = stripEnd(question.replace(/^(?:what if|bagaimana jika)\s*/i, ""));
  const without = q.match(/(?:without|tanpa)\s+(.+)/i)?.[1];
  const whatIfRationale = (variant?: "minimal" | "bold") =>
    L(
      `What-if on ${concept.traceId}${variant === "minimal" ? " (minimal variant)" : variant === "bold" ? " (bold variant)" : ""}: ${q}.`,
      `What-if pada ${concept.traceId}${variant === "minimal" ? " (varian minimal)" : variant === "bold" ? " (varian berani)" : ""}: ${q}.`,
    );
  const proposals: ConceptProposal[] = [];
  if (without) {
    proposals.push({
      title: L(`${concept.title} without ${lowerFirst(clip(without, 40))}`, `${concept.title} tanpa ${lowerFirst(clip(without, 40))}`),
      summary: L(
        `Keeps the goal of ${concept.traceId} but removes the need for ${lowerFirst(without)}.`,
        `Menjaga tujuan ${concept.traceId} tetapi menghilangkan kebutuhan akan ${lowerFirst(without)}.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Removed dependency", "Ketergantungan yang dihapus"), sentenceCase(without)),
      rationale: whatIfRationale(),
    });
  }
  if (has(q, "cheap", "cost", "money", "budget", "murah", "hemat", "biaya", "uang", "anggaran")) {
    proposals.push({
      title: L(`Budget ${lowerFirst(concept.title)}`, `${lowerFirst(concept.title)} versi hemat`),
      summary: L(
        `A stripped-down ${concept.traceId} that keeps only the parts needed for the core function.`,
        `${concept.traceId} versi sederhana yang hanya menyimpan bagian yang diperlukan untuk fungsi inti.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Cost driver", "Pendorong biaya"), L("Only essential parts", "Hanya bagian penting")),
      rationale: whatIfRationale(),
    });
  }
  if (has(q, "child", "kid", "young", "student", "anak", "bocah", "remaja", "siswa", "murid")) {
    proposals.push({
      title: L(`${concept.title} for younger users`, `${concept.title} untuk pengguna yang lebih muda`),
      summary: L(
        `Adapts ${concept.traceId} so children can use it safely with little help.`,
        `Menyesuaikan ${concept.traceId} agar anak-anak bisa memakainya dengan aman dan sedikit bantuan.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Audience", "Pengguna"), L("Younger users", "Pengguna yang lebih muda")),
      rationale: whatIfRationale(),
    });
  }
  if (has(q, "bigger", "scale", "many", "city", "everyone", "lebih besar", "skala", "banyak", "di kota", "semua orang")) {
    proposals.push({
      title: L(`${concept.title} at larger scale`, `${concept.title} pada skala lebih besar`),
      summary: L(
        `Explores how ${concept.traceId} could serve many more people at once.`,
        `Menjelajahi bagaimana ${concept.traceId} bisa melayani jauh lebih banyak orang sekaligus.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Scale", "Skala"), L("Many users at once", "Banyak pengguna sekaligus")),
      rationale: whatIfRationale(),
    });
  }
  if (has(q, "smaller", "portable", "pocket", "carry", "lighter", "lebih kecil", "portabel", "saku", "bawa", "ringan")) {
    proposals.push({
      title: L(`Portable ${lowerFirst(concept.title)}`, `${lowerFirst(concept.title)} versi portabel`),
      summary: L(
        `A smaller, lighter ${concept.traceId} that one person can carry.`,
        `${concept.traceId} yang lebih kecil dan ringan sehingga bisa dibawa satu orang.`,
      ),
      attributes: withAttribute(structuredClone(concept.attributes), L("Size", "Ukuran"), L("Portable", "Portabel")),
      rationale: whatIfRationale(),
    });
  }
  const whatIfValue = sentenceCase(clip(q, 80));
  if (proposals.length < 2) {
    proposals.push(
      {
        title: L(`${concept.title} — small change`, `${concept.title} — perubahan kecil`),
        summary: L(
          `The smallest change to ${concept.traceId} that would make “${clip(q, 70)}” true.`,
          `Perubahan terkecil pada ${concept.traceId} yang akan membuat “${clip(q, 70)}” menjadi benar.`,
        ),
        attributes: withAttribute(structuredClone(concept.attributes), L("What if", "Bagaimana jika"), whatIfValue),
        rationale: whatIfRationale("minimal"),
      },
      {
        title: L(`${concept.title} — rethought`, `${concept.title} — dipikirkan ulang`),
        summary: L(
          `Starts again from the problem, treating “${clip(q, 70)}” as a fixed rule.`,
          `Memulai lagi dari masalahnya, dengan menganggap “${clip(q, 70)}” sebagai aturan tetap.`,
        ),
        attributes: withAttribute(structuredClone(concept.attributes), L("What if", "Bagaimana jika"), whatIfValue),
        rationale: whatIfRationale("bold"),
      },
    );
  }
  return proposals.slice(0, 3);
}

const industryPractices = (): Record<string, string> => ({
  healthcare: L("checklists and easy-to-clean, single-purpose parts", "daftar periksa dan bagian sekali pakai yang mudah dibersihkan"),
  aviation: L("redundant safety checks before each use", "pemeriksaan keselamatan berlapis sebelum setiap pemakaian"),
  gaming: L("visible progress, quick feedback and small rewards", "kemajuan yang terlihat, umpan balik cepat, dan hadiah kecil"),
  logistics: L("standard modular containers that stack and swap", "kontainer modular standar yang bisa ditumpuk dan ditukar"),
  hospitality: L("small service rituals that make people feel cared for", "ritual layanan kecil yang membuat orang merasa diperhatikan"),
  agriculture: L("seasonal cycles, rotation and working with local climate", "siklus musiman, rotasi, dan bekerja dengan iklim setempat"),
  fashion: L("modular sizing and seasonal variations", "ukuran modular dan variasi musiman"),
  automotive: L("tolerance and vibration testing for rough use", "uji toleransi dan getaran untuk pemakaian kasar"),
  education: L("scaffolded steps that build skill gradually", "langkah bertahap yang membangun keterampilan perlahan"),
  architecture: L("passive design: orientation, shade and airflow", "desain pasif: orientasi, naungan, dan aliran udara"),
  retail: L("clear displays and fast, familiar checkout steps", "pajangan yang jelas dan langkah pembayaran cepat yang familier"),
});

const industryNames = (): Record<string, string> => ({
  healthcare: L("Healthcare", "Kesehatan"),
  aviation: L("Aviation", "Penerbangan"),
  gaming: L("Gaming", "Permainan"),
  logistics: L("Logistics", "Logistik"),
  hospitality: L("Hospitality", "Perhotelan"),
  agriculture: L("Agriculture", "Pertanian"),
  fashion: L("Fashion", "Fesyen"),
  automotive: L("Automotive", "Otomotif"),
  education: L("Education", "Pendidikan"),
  architecture: L("Architecture", "Arsitektur"),
  retail: L("Retail", "Ritel"),
});

// Indonesian industry values accepted as aliases for the English keys used by the UI.
const INDUSTRY_ALIASES: Record<string, string> = {
  kesehatan: "healthcare",
  penerbangan: "aviation",
  permainan: "gaming",
  gim: "gaming",
  logistik: "logistics",
  perhotelan: "hospitality",
  pertanian: "agriculture",
  fesyen: "fashion",
  otomotif: "automotive",
  pendidikan: "education",
  arsitektur: "architecture",
  ritel: "retail",
};

async function crossIndustry(input: { concept: Concept; industry: string }): Promise<ConceptProposal[]> {
  const { concept, industry } = input;
  await think(industry + concept.id, 750);
  const rawKey = industry.toLowerCase().trim();
  const key = INDUSTRY_ALIASES[rawKey] ?? rawKey;
  const practice = industryPractices()[key] ?? L(`a common ${key} practice`, `praktik umum di ${key}`);
  const name = industryNames()[key] ?? sentenceCase(key);
  const nameLower = name.toLowerCase();
  return [
    {
      title: L(`${concept.title}, ${key}-inspired`, `${concept.title}, terinspirasi ${nameLower}`),
      summary: L(`Applies ${practice} from ${key} to ${concept.traceId}.`, `Menerapkan ${practice} dari ${nameLower} ke ${concept.traceId}.`),
      attributes: withAttribute(structuredClone(concept.attributes), L("Borrowed from", "Dipinjam dari"), `${name}: ${practice}`),
      rationale: L(`Cross-industry bridge from ${key} to ${concept.traceId}.`, `Jembatan lintas industri dari ${nameLower} ke ${concept.traceId}.`),
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

async function evaluateConcept(input: { concept: Concept; project: Project }): Promise<EvaluationResult> {
  const { concept, project } = input;
  await think(concept.id + "eval", 900);
  const attrs = concept.attributes.map((a) => `${a.label}: ${a.value}`).join(" ");
  const text = `${concept.title} ${concept.summary} ${attrs}`;
  const conceptEvidence = project.evidence.filter((e) => e.conceptIds.includes(concept.id));
  const userFeedback = conceptEvidence.filter((e) => e.basis === "user-feedback").length;
  const measured = conceptEvidence.filter((e) => e.basis === "measured").length;
  const weakPoint = concept.attributes.find((a) => /weak|lemah/i.test(a.label))?.value;

  const assumptions: EvaluationResult["assumptions"] = [
    {
      category: "feasibility",
      assessment: "uncertain",
      notes: weakPoint
        ? L(
            `AI assumption: the stated weak point (“${weakPoint}”) is the main feasibility question. ${measured ? "Some measured evidence exists — check whether it covers this weak point." : "No measured evidence yet."}`,
            `Asumsi AI: titik lemah yang disebutkan (“${weakPoint}”) adalah pertanyaan utama kelayakan. ${measured ? "Sudah ada bukti terukur — periksa apakah itu mencakup titik lemah ini." : "Belum ada bukti terukur."}`,
          )
        : L(
            `AI assumption: feasibility depends on whether the core mechanism works outside ideal conditions. ${measured ? "" : "No measured evidence yet."}`,
            `Asumsi AI: kelayakan bergantung pada apakah mekanisme inti bekerja di luar kondisi ideal. ${measured ? "" : "Belum ada bukti terukur."}`,
          ),
    },
    {
      category: "desirability",
      assessment: "uncertain",
      notes: userFeedback
        ? L(
            `AI assumption: ${userFeedback} user feedback item${userFeedback === 1 ? "" : "s"} exist — check whether they come from the intended users, not friends.`,
            `Asumsi AI: sudah ada ${userFeedback} butir umpan balik pengguna — periksa apakah itu berasal dari pengguna sasaran, bukan teman.`,
          )
        : L(
            "AI assumption: there is no user feedback yet, so desirability is unknown.",
            "Asumsi AI: belum ada umpan balik pengguna, jadi keinginan pengguna belum diketahui.",
          ),
    },
    {
      category: "viability",
      assessment: "uncertain",
      notes: has(text, "daily", "refill", "clean", "every", "harian", "isi ulang", "bersih", "setiap")
        ? L(
            "AI assumption: a daily upkeep step may decide whether people keep using it.",
            "Asumsi AI: langkah perawatan harian bisa menentukan apakah orang tetap memakainya.",
          )
        : L(
            "AI assumption: running costs and upkeep are not described yet.",
            "Asumsi AI: biaya operasional dan perawatan belum dijelaskan.",
          ),
    },
  ];

  const failurePatterns: FailurePattern[] = [];
  if (!userFeedback)
    failurePatterns.push({
      title: L("Building before checking demand", "Membangun sebelum memeriksa kebutuhan"),
      description: L(
        "Many projects fail because the intended users did not want or need the solution.",
        "Banyak proyek gagal karena pengguna sasaran tidak menginginkan atau membutuhkan solusi itu.",
      ),
      signal: L("No user feedback is linked to this concept.", "Belum ada umpan balik pengguna yang ditautkan ke konsep ini."),
      mitigation: L("Talk to five intended users before building more.", "Bicaralah dengan lima pengguna sasaran sebelum membangun lebih jauh."),
    });
  if (has(text, "daily", "refill", "clean", "wet", "charge", "every morning", "harian", "isi ulang", "bersih", "setiap pagi"))
    failurePatterns.push({
      title: L("Underestimating upkeep", "Meremehkan perawatan"),
      description: L(
        "Solutions that need regular care are often abandoned when the routine becomes a burden.",
        "Solusi yang perlu perawatan rutin sering ditinggalkan saat rutinitasnya jadi beban.",
      ),
      signal: L("The concept mentions a recurring upkeep step.", "Konsep menyebut langkah perawatan yang berulang."),
      mitigation: L("Measure how long the routine takes in real conditions.", "Ukur berapa lama rutinitas itu di kondisi nyata."),
    });
  if (has(text, "clay", "glass", "ceramic", "paper", "fragile", "tanah liat", "kaca", "keramik", "kertas", "rapuh", "mudah pecah"))
    failurePatterns.push({
      title: L("Fragile parts in rough conditions", "Bagian rapuh di kondisi kasar"),
      description: L(
        "Parts that work in a workshop can break during transport or daily use.",
        "Bagian yang bekerja di bengkel bisa rusak saat diangkut atau dipakai sehari-hari.",
      ),
      signal: L("The concept uses materials that can crack or tear.", "Konsep memakai bahan yang bisa retak atau sobek."),
      mitigation: L("Run a rough-use test (drops, vibration, weather).", "Lakukan uji pemakaian kasar (terjatuh, getaran, cuaca)."),
    });
  if (!project.evidence.some((e) => e.basis === "estimate" || e.metric?.unit?.match(/IDR|Rp|USD|\$|EUR/)))
    failurePatterns.push({
      title: L("Cost creep", "Pembengkakan biaya"),
      description: L("Real material and labour costs often exceed early guesses.", "Biaya bahan dan tenaga kerja nyata sering melebihi perkiraan awal."),
      signal: L("No cost estimate or price evidence is recorded.", "Belum ada perkiraan biaya atau bukti harga yang dicatat."),
      mitigation: L("Ask two suppliers for real prices.", "Minta harga nyata dari dua pemasok."),
    });
  const smallTests = project.tests.filter((t) => t.conceptId === concept.id && (t.participantsActual ?? 0) > 0 && (t.participantsActual ?? 0) < 5);
  if (smallTests.length)
    failurePatterns.push({
      title: L("Testing with too few people", "Pengujian dengan terlalu sedikit orang"),
      description: L("Small samples can make a weak idea look strong.", "Sampel kecil bisa membuat ide lemah terlihat kuat."),
      signal: L(
        `${smallTests.map((t) => t.traceId).join(", ")} ${smallTests.length === 1 ? "has" : "have"} fewer than five participants so far.`,
        `${smallTests.map((t) => t.traceId).join(", ")} baru punya kurang dari lima peserta sejauh ini.`,
      ),
      mitigation: L("Treat early results as signals, not proof; widen the test.", "Perlakukan hasil awal sebagai sinyal, bukan bukti; perluas pengujiannya."),
    });

  const risks = failurePatterns.slice(0, 2).map((p) => ({
    title: p.title,
    description: `${p.signal} ${p.description}`,
    likelihood: "unknown" as RiskLevel,
    impact: "medium" as RiskLevel,
    mitigation: p.mitigation,
  }));

  return { assumptions, failurePatterns, risks };
}

/* ------------------------------------------------------------------ */
/* Blueprint drafting — assembled from stored project data              */
/* ------------------------------------------------------------------ */

const draftFooter = () =>
  L(
    "\n\n(Drafted from project data by the demo assistant. Review and edit before sharing.)",
    "\n\n(Disusun dari data proyek oleh asisten demo. Tinjau dan edit sebelum dibagikan.)",
  );

function nameOf(users: Record<ID, UserProfile>, id: ID) {
  const u = users[id];
  return u ? `${u.name}${u.isSample ? L(" (sample)", " (contoh)") : ""}` : L("a team member", "anggota tim");
}

// Human-readable labels for enum values written into draft text (in the usual order when the app shows them).
const RISK_LABELS: Record<string, [string, string]> = {
  low: ["low", "rendah"],
  medium: ["medium", "sedang"],
  high: ["high", "tinggi"],
  unknown: ["unknown", "tidak diketahui"],
};
const TEST_STATUS_LABELS: Record<string, [string, string]> = {
  planned: ["planned", "direncanakan"],
  running: ["running", "berjalan"],
  completed: ["completed", "selesai"],
  cancelled: ["cancelled", "dibatalkan"],
};
const OUTCOME_LABELS: Record<string, [string, string]> = {
  selected: ["selected", "dipilih"],
  approved: ["approved", "disetujui untuk dijelajahi"],
  parked: ["parked", "ditunda"],
  rejected: ["rejected", "ditolak"],
  "changed-direction": ["changed direction", "ganti arah"],
};
const BASIS_LABELS: Record<string, [string, string]> = {
  measured: ["measured", "terukur"],
  "user-feedback": ["user feedback", "umpan balik pengguna"],
  "ai-assumption": ["ai assumption", "asumsi AI"],
  estimate: ["estimate", "perkiraan"],
  reasoning: ["reasoning", "penalaran"],
};
const TYPE_LABELS: Record<string, [string, string]> = {
  remix: ["remix", "remix"],
  "what-if": ["what-if", "what-if"],
  "cross-industry": ["cross-industry", "lintas industri"],
  combine: ["combine", "kombinasi"],
  adapt: ["adapt", "adaptasi"],
  simplify: ["simplify", "penyederhanaan"],
  invert: ["invert", "pembalikan"],
  scale: ["scale", "skala"],
};
const REUSE_LABELS: Record<string, [string, string]> = {
  unknown: ["unknown", "belum diketahui"],
  allowed: ["allowed", "diizinkan"],
  conditional: ["conditional", "bersyarat"],
  "not-allowed": ["not-allowed", "tidak diizinkan"],
};
const CONCEPT_STATUS_LABELS: Record<string, [string, string]> = {
  proposed: ["proposed", "diusulkan"],
  exploring: ["exploring", "sedang dijelajahi"],
  selected: ["selected", "dipilih"],
  parked: ["parked", "ditunda"],
  rejected: ["rejected", "ditolak"],
};
const STAGE_LABELS: Record<string, [string, string]> = {
  "raw-idea": ["Raw idea", "Ide mentah"],
  analysis: ["Idea analysis", "Analisis ide"],
  references: ["Reference discovery", "Penemuan referensi"],
  extraction: ["Element extraction", "Ekstraksi elemen"],
  transformation: ["Creative transformation", "Transformasi kreatif"],
  alternatives: ["Alternative exploration", "Eksplorasi alternatif"],
  decisions: ["Human decisions", "Keputusan manusia"],
  testing: ["Real-world testing", "Pengujian nyata"],
  iteration: ["Evidence-based iteration", "Iterasi berbasis bukti"],
  blueprint: ["Innovation blueprint", "Innovation blueprint"],
};
const SECTION_LABELS: Record<string, [string, string]> = {
  description: ["Project description", "Deskripsi proyek"],
  problem: ["Problem background", "Latar belakang masalah"],
  "target-users": ["Target users", "Pengguna sasaran"],
  references: ["References", "Referensi"],
  transformations: ["Transformations", "Transformasi"],
  decisions: ["Decision history", "Riwayat keputusan"],
  testing: ["Testing results", "Hasil pengujian"],
  impact: ["Impact analysis", "Analisis dampak"],
  implementation: ["Implementation plan", "Rencana implementasi"],
  risks: ["Risks and limitations", "Risiko dan keterbatasan"],
};
const SEGMENT_LABELS: Record<string, [string, string]> = {
  idea: ["Idea Intelligence", "Idea Intelligence"],
  references: ["References", "Referensi"],
  studio: ["Innovation Studio", "Innovation Studio"],
  "studio/compare": ["concept comparison", "perbandingan konsep"],
  lineage: ["Creative Lineage", "Creative Lineage"],
  evaluation: ["Evaluation", "Evaluasi"],
  testing: ["Testing & Evidence", "Pengujian & Bukti"],
  blueprint: ["Blueprint", "Blueprint"],
  team: ["Team & Activity", "Tim & Aktivitas"],
};
const labelOf = (map: Record<string, [string, string]>, value: string) => {
  const pair = map[value];
  return pair ? L(pair[0], pair[1]) : value.replace("-", " ");
};

const sectionTitleOf = (key: BlueprintSectionKey, fallback: string) => {
  const pair = SECTION_LABELS[key];
  return aiLocale === "id" && pair ? pair[1] : (BLUEPRINT_SECTIONS.find((b) => b.key === key)?.title ?? fallback);
};

/**
 * The gap list comes from `findGaps` (not owned by this file). In Indonesian,
 * re-render the known gap shapes from their data so the assistant reply is not
 * half English; unknown shapes fall through unchanged.
 */
function localizeGap(g: ProjectGap, project: Project): ProjectGap {
  if (aiLocale !== "id") return g;
  const ideaField: Record<string, string> = {
    "idea-rawIdea": "ide awal",
    "idea-problem": "masalah",
    "idea-targetUsers": "pengguna sasaran",
    "idea-expectedOutcome": "hasil yang diharapkan",
    "idea-limitations": "batasan",
  };
  if (ideaField[g.id]) {
    return {
      ...g,
      title: `Jelaskan ${ideaField[g.id]}`,
      detail: `Kolom ${ideaField[g.id]} pada ide masih kosong.`,
    };
  }
  if (g.id === "ref-source") {
    const kept = project.references.filter((r) => r.review.status === "accepted");
    const noSource = kept.filter((r) => !r.source.url && !r.source.name && !r.source.author);
    return {
      ...g,
      title: `${noSource.length} referensi belum punya sumber`,
      detail: `Tambahkan dari mana ${noSource.map((r) => r.traceId).join(", ")} berasal sebelum mengandalkannya.`,
    };
  }
  if (g.id === "ref-license") {
    const n = project.references.filter((r) => r.review.status === "accepted" && r.license.reuse === "unknown").length;
    return {
      ...g,
      title: `Izin pakai ulang belum diketahui untuk ${n} referensi`,
      detail: "Periksa lisensinya sebelum memakai ulang materi — melihat referensi tidak sama dengan izin memakainya ulang.",
    };
  }
  if (g.id.startsWith("concept-evidence-")) {
    const c = project.concepts.find((x) => `concept-evidence-${x.id}` === g.id);
    return c
      ? {
          ...g,
          title: `${c.traceId} dipilih tanpa bukti nyata`,
          detail: "Rencanakan pengujian atau tambahkan umpan balik pengguna untuk konsep yang dipilih.",
        }
      : g;
  }
  if (g.id.startsWith("test-evidence-")) {
    const t = project.tests.find((x) => `test-evidence-${x.id}` === g.id);
    return t
      ? {
          ...g,
          title: `${t.traceId} sudah selesai tetapi belum punya bukti`,
          detail: "Catat apa yang ditunjukkan pengujian — termasuk hasil yang tidak mendukung hipotesis.",
        }
      : g;
  }
  if (g.id === "ai-assumptions") {
    const n = project.evidence.filter((e) => e.basis === "ai-assumption" && e.stance === "challenges").length;
    return {
      ...g,
      title: `${n} asumsi AI belum diuji`,
      detail: "Asumsi AI bukan bukti. Uji asumsi itu atau tandai sebagai risiko yang diterima.",
    };
  }
  if (g.id === "blueprint-empty") {
    const empty = project.blueprint.sections.filter((s) => !s.content.trim());
    const titles = empty.slice(0, 4).map((s) => sectionTitleOf(s.key, s.title)).join(", ") + (empty.length > 4 ? "…" : "");
    return {
      ...g,
      title: `${empty.length} bagian blueprint masih kosong`,
      detail: titles,
    };
  }
  return g;
}

async function draftBlueprintSection(key: BlueprintSectionKey, project: Project, users: Record<ID, UserProfile>): Promise<string> {
  await think(key + project.id, 750);
  const selected = project.concepts.find((c) => c.status === "selected") ?? project.concepts.find((c) => c.status === "exploring");
  const lines: string[] = [];
  const idea = project.idea;
  switch (key) {
    case "description":
      lines.push(
        selected
          ? L(
              `${project.title} is ${lowerFirst(stripEnd(selected.summary))} (${selected.traceId}).`,
              `${project.title} adalah ${lowerFirst(stripEnd(selected.summary))} (${selected.traceId}).`,
            )
          : L(
              `${project.title}: ${stripEnd(idea.rawIdea) || "the idea is not written yet"}.`,
              `${project.title}: ${stripEnd(idea.rawIdea) || "idenya belum ditulis"}.`,
            ),
      );
      if (idea.expectedOutcome) lines.push(L(`Intended result: ${lowerFirst(stripEnd(idea.expectedOutcome))}.`, `Hasil yang dituju: ${lowerFirst(stripEnd(idea.expectedOutcome))}.`));
      break;
    case "problem": {
      if (idea.problem) lines.push(sentenceCase(stripEnd(idea.problem)) + ".");
      const hmw = project.analyses.flatMap((a) => a.insights).filter((i) => i.kind === "problem" && i.review.status === "accepted");
      for (const i of hmw) lines.push(L(`Framing (${i.traceId}): ${i.title}`, `Rumusan (${i.traceId}): ${i.title}`));
      if (!lines.length) lines.push(L("The problem has not been described yet.", "Masalahnya belum dijelaskan."));
      break;
    }
    case "target-users": {
      if (idea.targetUsers) lines.push(L(`Primary users: ${lowerFirst(stripEnd(idea.targetUsers))}.`, `Pengguna utama: ${lowerFirst(stripEnd(idea.targetUsers))}.`));
      const extra = project.analyses.flatMap((a) => a.insights).filter((i) => i.kind === "target-user" && i.review.status === "accepted");
      for (const i of extra) lines.push(L(`Also consider (${i.traceId}): ${lowerFirst(i.title)}.`, `Pertimbangkan juga (${i.traceId}): ${lowerFirst(i.title)}.`));
      if (!lines.length) lines.push(L("Target users have not been described yet.", "Pengguna sasaran belum dijelaskan."));
      break;
    }
    case "references": {
      const kept = project.references.filter((r) => r.review.status === "accepted");
      lines.push(L(`The concept draws on ${kept.length} reference${kept.length === 1 ? "" : "s"}:`, `Konsep ini mengacu pada ${kept.length} referensi:`));
      for (const r of kept) {
        const source = r.source.name || r.source.url || r.source.author ? [r.source.author, r.source.name, r.source.url].filter(Boolean).join(", ") : L("source not provided", "sumber belum diisi");
        lines.push(
          L(
            `- ${r.traceId} ${r.title} — ${source}; reuse permission: ${r.license.reuse}.`,
            `- ${r.traceId} ${r.title} — ${source}; izin pakai ulang: ${labelOf(REUSE_LABELS, r.license.reuse)}.`,
          ),
        );
      }
      break;
    }
    case "transformations":
      if (!project.transformations.length) lines.push(L("No transformations are recorded yet.", "Belum ada transformasi yang dicatat."));
      for (const t of project.transformations) {
        const outs = t.outputConceptIds.map((id) => project.concepts.find((c) => c.id === id)?.traceId).filter(Boolean).join(", ");
        lines.push(
          L(
            `- ${t.traceId} (${t.type}${t.origin === "ai" ? ", AI-proposed" : ""}): ${t.title}. ${stripEnd(t.rationale)}.${outs ? ` Produced ${outs}.` : ""}`,
            `- ${t.traceId} (${labelOf(TYPE_LABELS, t.type)}${t.origin === "ai" ? ", diusulkan AI" : ""}): ${t.title}. ${stripEnd(t.rationale)}.${outs ? ` Menghasilkan ${outs}.` : ""}`,
          ),
        );
      }
      break;
    case "decisions":
      if (!project.decisions.length) lines.push(L("No decisions are recorded yet.", "Belum ada keputusan yang dicatat."));
      for (const d of project.decisions) {
        lines.push(
          L(
            `- ${d.traceId} ${d.title} — ${d.outcome.replace("-", " ")} by ${nameOf(users, d.decidedBy)}. Why: ${lowerFirst(stripEnd(d.rationale))}.`,
            `- ${d.traceId} ${d.title} — ${labelOf(OUTCOME_LABELS, d.outcome)} oleh ${nameOf(users, d.decidedBy)}. Alasan: ${lowerFirst(stripEnd(d.rationale))}.`,
          ),
        );
      }
      break;
    case "testing":
      if (!project.tests.length) lines.push(L("No tests are planned yet.", "Belum ada pengujian yang direncanakan."));
      for (const t of project.tests) {
        const ev = project.evidence.filter((e) => e.testId === t.id);
        lines.push(
          L(
            `- ${t.traceId} ${t.title} (${t.status}). Hypothesis: ${lowerFirst(stripEnd(t.hypothesis))}.`,
            `- ${t.traceId} ${t.title} (${labelOf(TEST_STATUS_LABELS, t.status)}). Hipotesis: ${lowerFirst(stripEnd(t.hypothesis))}.`,
          ),
        );
        for (const e of ev) lines.push(`  - ${e.traceId} [${labelOf(BASIS_LABELS, e.basis)}] ${e.title}`);
      }
      break;
    case "impact": {
      const measured = project.evidence.filter((e) => e.basis === "measured");
      const assumed = project.evidence.filter((e) => e.basis === "ai-assumption" || e.basis === "estimate");
      lines.push(L("Measured so far:", "Terukur sejauh ini:"));
      lines.push(...(measured.length ? measured.map((e) => `- ${e.traceId} ${e.title}`) : [L("- Nothing measured yet.", "- Belum ada yang terukur.")]));
      lines.push(L("Assumed, not verified:", "Diasumsikan, belum diverifikasi:"));
      lines.push(
        ...(assumed.length
          ? assumed.map((e) => `- ${e.traceId} ${e.title} (${labelOf(BASIS_LABELS, e.basis)})`)
          : [L("- No assumptions recorded.", "- Belum ada asumsi yang dicatat.")]),
      );
      break;
    }
    case "implementation": {
      const open = project.tests.filter((t) => t.status === "planned" || t.status === "running");
      const risks = project.risks.filter((r) => r.status === "open" && r.review.status !== "dismissed");
      lines.push(
        L(
          `1. Build a first working version of ${selected ? `${selected.traceId} ${selected.title}` : "the chosen concept"}.`,
          `1. Buat versi kerja pertama dari ${selected ? `${selected.traceId} ${selected.title}` : "konsep yang dipilih"}.`,
        ),
      );
      if (open.length) lines.push(L(`2. Finish open tests: ${open.map((t) => t.traceId).join(", ")}.`, `2. Selesaikan pengujian yang terbuka: ${open.map((t) => t.traceId).join(", ")}.`));
      else lines.push(L("2. Plan a test with intended users.", "2. Rencanakan pengujian dengan pengguna sasaran."));
      if (risks.length)
        lines.push(
          L(
            `3. Address open risks: ${risks.map((r) => `${r.traceId} ${r.title}`).join("; ")}.`,
            `3. Tangani risiko yang terbuka: ${risks.map((r) => `${r.traceId} ${r.title}`).join("; ")}.`,
          ),
        );
      lines.push(
        L(
          `${risks.length ? 4 : 3}. Review results together and record the next decision.`,
          `${risks.length ? 4 : 3}. Tinjau hasilnya bersama dan catat keputusan berikutnya.`,
        ),
      );
      break;
    }
    case "risks": {
      const risks = project.risks.filter((r) => r.review.status !== "dismissed");
      if (!risks.length) lines.push(L("No risks are recorded yet.", "Belum ada risiko yang dicatat."));
      for (const r of risks) {
        lines.push(
          L(
            `- ${r.traceId} ${r.title} — likelihood ${r.likelihood}, impact ${r.impact}${r.mitigation ? `. Mitigation: ${lowerFirst(stripEnd(r.mitigation))}` : ""}.`,
            `- ${r.traceId} ${r.title} — kemungkinan ${labelOf(RISK_LABELS, r.likelihood)}, dampak ${labelOf(RISK_LABELS, r.impact)}${r.mitigation ? `. Mitigasi: ${lowerFirst(stripEnd(r.mitigation))}` : ""}.`,
          ),
        );
      }
      if (idea.limitations)
        lines.push(L(`Known limitations: ${lowerFirst(stripEnd(idea.limitations))}.`, `Batasan yang diketahui: ${lowerFirst(stripEnd(idea.limitations))}.`));
      break;
    }
  }
  return lines.join("\n") + draftFooter();
}

/* ------------------------------------------------------------------ */
/* Contextual assistant                                                */
/* ------------------------------------------------------------------ */

function detectIntent(message: string): AssistantIntent {
  const m = message.toLowerCase();
  if (has(m, "summar", "recap", "so far", "evolution", "history", "story", "ringkas", "evolusi", "riwayat", "histori", "sejauh ini")) return "summarize";
  if (has(m, "missing", "gap", "incomplete", "next step", "what next", "todo", "to do", "what should", "kurang", "hilang", "belum ada", "celah", "langkah berikut", "selanjutnya")) return "gaps";
  if (has(m, "compare", "alternative", "difference", "versus", " vs", "which concept", "options", "bandingkan", "perbandingan", "alternatif", "beda", "perbedaan", "pilihan")) return "compare";
  if (has(m, "blueprint", "document", "draft", "write up", "report", "dokumen", "draf", "laporan", "susun")) return "blueprint";
  if (has(m, "improve", "suggest", "better", "idea for", "ideas", "saran", "perbaiki", "lebih baik", "ide untuk")) return "improve";
  if (has(m, "explain", "what is", "describe", "understand", "about the idea", "jelaskan", "apa itu", "apa yang dimaksud", "tentang ide")) return "explain";
  return "help";
}

async function assistant(input: {
  message: string;
  project: Project;
  users: Record<ID, UserProfile>;
  intent?: AssistantIntent;
}): Promise<AssistantReply> {
  const { message, project, users } = input;
  const intent = input.intent ?? detectIntent(message);
  await think(message + intent, 650);
  const links: AssistantReply["links"] = [];
  const proposals: AssistantProposal[] = [];
  let text = "";

  switch (intent) {
    case "summarize": {
      const { done, total, current } = stageSummary(project);
      const selected = project.concepts.filter((c) => c.status === "selected");
      const measured = project.evidence.filter((e) => e.basis === "measured").length;
      const feedback = project.evidence.filter((e) => e.basis === "user-feedback").length;
      const assumed = project.evidence.filter((e) => e.basis === "ai-assumption").length;
      const currentStage = current ? (STAGE_LABELS[current.key] ? L(STAGE_LABELS[current.key][0], STAGE_LABELS[current.key][1]) : current.label) : "";
      text = [
        L(`Here is how “${project.title}” has evolved, based on what is recorded:`, `Berikut evolusi “${project.title}” berdasarkan apa yang tercatat:`),
        L(
          `- Idea: version ${project.ideaVersions.at(-1)?.version ?? 0}${project.ideaVersions.length > 1 ? `, revised ${project.ideaVersions.length - 1} time(s)` : ""}.`,
          `- Ide: versi ${project.ideaVersions.at(-1)?.version ?? 0}${project.ideaVersions.length > 1 ? `, direvisi ${project.ideaVersions.length - 1} kali` : ""}.`,
        ),
        L(
          `- ${project.references.filter((r) => r.review.status === "accepted").length} references kept, ${project.elements.filter((e) => e.review.status === "accepted").length} elements extracted.`,
          `- ${project.references.filter((r) => r.review.status === "accepted").length} referensi disimpan, ${project.elements.filter((e) => e.review.status === "accepted").length} elemen diekstrak.`,
        ),
        L(
          `- ${project.transformations.length} transformations produced ${project.concepts.length} concepts${selected.length ? `; selected: ${selected.map((c) => `${c.traceId} ${c.title}`).join(", ")}` : ""}.`,
          `- ${project.transformations.length} transformasi menghasilkan ${project.concepts.length} konsep${selected.length ? `; dipilih: ${selected.map((c) => `${c.traceId} ${c.title}`).join(", ")}` : ""}.`,
        ),
        L(
          `- ${project.decisions.length} decisions recorded${project.decisions.at(-1) ? `, most recently ${project.decisions.at(-1)!.traceId} “${project.decisions.at(-1)!.title}”` : ""}.`,
          `- ${project.decisions.length} keputusan tercatat${project.decisions.at(-1) ? `, terbaru ${project.decisions.at(-1)!.traceId} “${project.decisions.at(-1)!.title}”` : ""}.`,
        ),
        L(
          `- Evidence: ${measured} measured, ${feedback} user feedback, ${assumed} AI assumptions (unverified).`,
          `- Bukti: ${measured} terukur, ${feedback} umpan balik pengguna, ${assumed} asumsi AI (belum terverifikasi).`,
        ),
        L(
          `- Evolution Track: ${done} of ${total} stages complete${current ? `; next: ${currentStage}` : ""}.`,
          `- Evolution Track: ${done} dari ${total} tahap selesai${current ? `; berikutnya: ${currentStage}` : ""}.`,
        ),
      ].join("\n");
      links.push({ label: L("Open Creative Lineage", "Buka Creative Lineage"), segment: "lineage" });
      break;
    }
    case "gaps": {
      const gaps = findGaps(project).map((g) => localizeGap(g, project));
      text = gaps.length
        ? [
            L(
              "These items are missing or need attention (checked against your project data):",
              "Hal-hal berikut belum ada atau perlu perhatian (diperiksa terhadap data proyek Anda):",
            ),
            ...gaps.slice(0, 7).map((g) => `- ${g.title}. ${g.detail}`),
          ].join("\n")
        : L(
            "I could not find missing information with my checks. Consider asking teammates or testers what is unclear.",
            "Saya tidak menemukan informasi yang hilang lewat pemeriksaan saya. Pertimbangkan bertanya ke rekan tim atau penguji apa yang masih belum jelas.",
          );
      for (const segment of [...new Set(gaps.slice(0, 3).map((g) => g.segment))])
        links.push({ label: L(`Go to ${segment}`, `Buka ${labelOf(SEGMENT_LABELS, segment)}`), segment });
      break;
    }
    case "compare": {
      const live = project.concepts.filter((c) => c.status !== "rejected" && c.review.status !== "dismissed");
      if (live.length < 2) {
        text = L(
          "There are fewer than two active concepts to compare. Create alternatives in the Innovation Studio first.",
          "Ada kurang dari dua konsep aktif untuk dibandingkan. Buat alternatif di Innovation Studio terlebih dahulu.",
        );
        links.push({ label: L("Open Innovation Studio", "Buka Innovation Studio"), segment: "studio" });
        break;
      }
      text = [
        L("Side by side (from recorded data only):", "Berdampingan (hanya dari data yang tercatat):"),
        ...live.slice(0, 4).map((c) => {
          const ev = project.evidence.filter((e) => e.conceptIds.includes(c.id));
          const weak = c.attributes.find((a) => /weak|lemah/i.test(a.label))?.value;
          return L(
            `- ${c.traceId} ${c.title} — ${c.status}; ${ev.length} evidence item(s); ${c.votes.length} vote(s)${weak ? `; weak point: ${lowerFirst(weak)}` : ""}.`,
            `- ${c.traceId} ${c.title} — ${labelOf(CONCEPT_STATUS_LABELS, c.status)}; ${ev.length} bukti; ${c.votes.length} suara${weak ? `; titik lemah: ${lowerFirst(weak)}` : ""}.`,
          );
        }),
        L(
          "I do not rank concepts — the decision is yours. Record it with a rationale so it stays traceable.",
          "Saya tidak memberi peringkat pada konsep — keputusannya ada pada Anda. Catat keputusan itu beserta alasannya agar tetap bisa ditelusuri.",
        ),
      ].join("\n");
      links.push({ label: L("Open concept comparison", "Buka perbandingan konsep"), segment: "studio/compare" });
      break;
    }
    case "explain": {
      const idea = project.idea;
      text = [
        idea.rawIdea
          ? L(`In your words: “${stripEnd(idea.rawIdea)}.”`, `Dengan kata-kata Anda: “${stripEnd(idea.rawIdea)}.”`)
          : L("The idea has not been written down yet.", "Idenya belum dituliskan."),
        idea.problem ? L(`It addresses: ${lowerFirst(stripEnd(idea.problem))}.`, `Ini menjawab: ${lowerFirst(stripEnd(idea.problem))}.`) : "",
        idea.targetUsers ? L(`For: ${lowerFirst(stripEnd(idea.targetUsers))}.`, `Untuk: ${lowerFirst(stripEnd(idea.targetUsers))}.`) : "",
        idea.expectedOutcome ? L(`If it works: ${lowerFirst(stripEnd(idea.expectedOutcome))}.`, `Jika berhasil: ${lowerFirst(stripEnd(idea.expectedOutcome))}.`) : "",
        idea.limitations ? L(`Within these limits: ${lowerFirst(stripEnd(idea.limitations))}.`, `Dalam batasan ini: ${lowerFirst(stripEnd(idea.limitations))}.`) : "",
      ]
        .filter(Boolean)
        .join("\n");
      links.push({ label: L("Open Idea Intelligence", "Buka Idea Intelligence"), segment: "idea" });
      break;
    }
    case "improve": {
      const result = await analyzeIdea(project.idea);
      const suggestions = result.insights.filter((i) => i.kind === "suggestion" || i.kind === "gap").slice(0, 5);
      text = [
        L(
          "Suggestions based on rules applied to your idea (not a judgement of quality):",
          "Saran berdasarkan aturan yang diterapkan pada ide Anda (bukan penilaian kualitas):",
        ),
        ...suggestions.map((s) =>
          aiLocale === "id"
            ? `- ${s.title}${/[?!]$/.test(s.title) ? "" : "."} ${s.detail}`
            : `- ${s.title}. ${s.detail}`,
        ),
      ].join("\n");
      links.push({ label: L("Run a full idea analysis", "Jalankan analisis ide lengkap"), segment: "idea" });
      break;
    }
    case "blueprint": {
      const empty = project.blueprint.sections.filter((s) => !s.content.trim() && !s.aiDraft);
      if (!empty.length) {
        text = L(
          "Every blueprint section has content or a pending draft. Review drafts in the Blueprint, then save a version.",
          "Semua bagian blueprint sudah berisi konten atau draf yang menunggu. Tinjau drafnya di Blueprint, lalu simpan versi.",
        );
      } else {
        const first = empty[0];
        const content = await draftBlueprintSection(first.key, project, users);
        const title = sectionTitleOf(first.key, first.title);
        const emptyTitles = empty.map((s) => sectionTitleOf(s.key, s.title)).join(", ");
        text = L(
          `${empty.length} section(s) are empty: ${empty.map((s) => s.title).join(", ")}. I drafted “${title}” from your project data — review it below. Nothing changes unless you apply it.`,
          `${empty.length} bagian masih kosong: ${emptyTitles}. Saya menyusun draf “${title}” dari data proyek Anda — tinjau di bawah. Tidak ada yang berubah kecuali Anda menerapkannya.`,
        );
        proposals.push({ id: `draft-${first.key}`, kind: "blueprint-draft", sectionKey: first.key, title: L(`Draft for “${title}”`, `Draf untuk “${title}”`), content });
      }
      links.push({ label: L("Open Blueprint", "Buka Blueprint"), segment: "blueprint" });
      break;
    }
    default:
      text = [
        L("I can help with this project using its recorded data:", "Saya bisa membantu proyek ini memakai data yang tercatat:"),
        L("- “Summarize the project's evolution”", "- “Ringkas evolusi proyek”"),
        L("- “What information is missing?”", "- “Informasi apa yang masih kurang?”"),
        L("- “Compare the alternatives”", "- “Bandingkan alternatifnya”"),
        L("- “Explain the idea”", "- “Jelaskan idenya”"),
        L("- “Suggest improvements”", "- “Sarankan perbaikan”"),
        L("- “Help me draft the blueprint”", "- “Bantu saya menyusun draf blueprint”"),
        demoProviderNote(),
      ].join("\n");
  }

  return { intent, text, proposals, links };
}

export const demoProvider: AIProvider = {
  id: "demo",
  get label() {
    return demoProviderLabel();
  },
  analyzeIdea,
  suggestReferences,
  classifyReference,
  extractElements,
  remix,
  whatIf,
  crossIndustry,
  evaluateConcept,
  draftBlueprintSection,
  assistant,
};
