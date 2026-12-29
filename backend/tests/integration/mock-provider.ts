import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Local OpenAI-compatible Chat Completions mock for integration tests.
 *
 * The built Next.js server is pointed at this mock via NEXROUTER_BASE_URL so
 * the real /api/ideas/[id]/analysis route, AI service, preflight, budget
 * reservation, attempt ledger and usage logging all run end to end — only the
 * remote provider is replaced.
 */

export interface MockChatResponse {
  status?: number;
  /** Assistant message content (string). */
  content?: string;
  /** Raw JSON body (used for error responses or custom payloads). */
  body?: unknown;
  /** Optional provider request id. */
  id?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  finish_reason?: string;
  /** Delay before responding (ms). */
  delayMs?: number;
  /** Custom headers (e.g. Retry-After). */
  headers?: Record<string, string>;
}

export interface MockChatRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  raw: Record<string, unknown>;
}

type Handler = (request: MockChatRequest) => MockChatResponse | Promise<MockChatResponse>;

export interface MockProvider {
  baseUrl: string;
  requests: MockChatRequest[];
  setHandler(handler: Handler): void;
  close(): Promise<void>;
}

function okCompletion(request: MockChatRequest, response: MockChatResponse) {
  const id = response.id ?? `chatcmpl-mock-${Math.random().toString(36).slice(2, 10)}`;
  return {
    id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: request.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: response.content ?? "" },
        finish_reason: response.finish_reason ?? "stop",
      },
    ],
    usage: {
      prompt_tokens: response.usage?.prompt_tokens ?? 100,
      completion_tokens: response.usage?.completion_tokens ?? 50,
      total_tokens: response.usage?.total_tokens ?? 150,
    },
  };
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export async function startMockProvider(initial: Handler): Promise<MockProvider> {
  let handler: Handler = initial;
  const requests: MockChatRequest[] = [];

  const server: Server = createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "not found", type: "invalid_request_error" } }));
        return;
      }
      const rawText = await readBody(req);
      let raw: Record<string, unknown> = {};
      try {
        raw = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "invalid json", type: "invalid_request_error" } }));
        return;
      }
      const request: MockChatRequest = {
        model: typeof raw.model === "string" ? raw.model : "",
        messages: Array.isArray(raw.messages)
          ? (raw.messages as Array<{ role: string; content: string }>)
          : [],
        raw,
      };
      requests.push(request);

      const response = await handler(request);
      if (response.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, response.delayMs));
      }
      const status = response.status ?? 200;
      res.writeHead(status, {
        "Content-Type": "application/json",
        ...(response.headers ?? {}),
      });
      if (status >= 400) {
        res.end(
          JSON.stringify(
            response.body ?? {
              error: { message: "provider error", type: "server_error", code: "mock_error" },
            },
          ),
        );
        return;
      }
      res.end(JSON.stringify(response.body ?? okCompletion(request, response)));
    } catch {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "mock provider failure" } }));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    requests,
    setHandler(next) {
      handler = next;
    },
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** A valid IdeaAnalysisOutput JSON string for the v2 prompt schema. */
export function validIdeaAnalysisJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    summary: "A backpack with solar panels that charges devices outdoors.",
    purpose: "Keep devices charged while hiking without mains power.",
    problemSpace: "Outdoor device battery depletion.",
    targetAudience: ["Hikers"],
    keyCharacteristics: ["Solar panel integrated into a backpack"],
    potentialStrengths: ["Charges devices outdoors"],
    assumptionsToValidate: ["Hikers carry devices that need recharging"],
    uncertainties: ["Charging efficiency is not specified"],
    explorationQuestions: ["What charging output is needed?"],
    provenance: {
      providedByUser: ["Solar backpack for charging devices outdoors"],
      aiInferences: ["Hiking context from the provided target users"],
      unknowns: ["Charging capacity and weight"],
      needsValidation: ["Real-world charging efficiency"],
    },
    ...overrides,
  });
}

/** A valid ProblemIdentificationOutput JSON string for the v2 prompt schema. */
export function validProblemIdentificationJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    coreProblem: "Devices run out of battery during outdoor trips without mains power.",
    problemStatement:
      "Hikers need to keep devices charged outdoors where mains power is unavailable.",
    problemContext: "Outdoor trips away from electrical outlets.",
    affectedGroups: [{ group: "Hikers", description: "People hiking for extended periods" }],
    painPoints: [
      {
        painPoint: "Battery depletion",
        affectedGroup: "Hikers",
        description: "Devices lose charge while away from power",
      },
    ],
    rootCauseHypotheses: [
      {
        hypothesis: "No power source is available outdoors",
        rationale: "The idea targets charging outdoors",
        confidence: "medium",
      },
    ],
    evidence: [
      {
        claim: "Hikers are the stated target users of the idea",
        source: null,
        supportStrength: "weak",
        notes: "Stated by the user, not independently verified",
      },
    ],
    assumptions: [
      { assumption: "Hikers carry devices that need charging", rationale: "Implied by the idea" },
    ],
    severity: { level: "medium", rationale: "Convenience problem, not safety-critical" },
    problemGaps: ["How often devices run out is unknown"],
    validationQuestions: ["How many hikers run out of battery on a typical trip?"],
    confidence: { level: "medium", rationale: "The idea states the problem and target users" },
    limitations: ["No user research was provided"],
    provenance: {
      providedByUser: ["Devices run out of battery outdoors", "Target users: Hikers"],
      aiInferences: ["Failure occurs while away from mains power"],
      unknowns: ["How often this happens"],
      needsValidation: ["Real-world battery depletion frequency"],
    },
    ...overrides,
  });
}

/** A valid IdeaDnaOutput JSON string for the v2 prompt schema. */
export function validIdeaDnaJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    corePurpose: "Let hikers charge devices outdoors without mains power.",
    fundamentalMechanism:
      "Solar panels mounted on a backpack convert sunlight to device charging.",
    keyAttributes: [
      { attribute: "Solar panel integration", description: "Panels are part of the backpack", basis: "user_provided" },
      { attribute: "Portable charging", description: "Likely designed for on-the-go use", basis: "ai_interpretation" },
    ],
    functionalCharacteristics: [
      { attribute: "Charges devices", description: "Stated purpose is charging devices", basis: "user_provided" },
    ],
    experientialCharacteristics: [],
    underlyingPrinciples: ["Harvest ambient solar energy"],
    differentiatingElements: [
      "Charging integrated into a backpack rather than a separate charger",
    ],
    constraints: ["Depends on sunlight availability"],
    dependencies: ["Solar panels", "Charging circuitry"],
    creativeOpportunities: ["Battery storage for night use"],
    transformationDirections: ["Add a battery bank", "Foldable panel variants"],
    provenance: {
      providedByUser: ["Backpack with solar panels for charging devices"],
      aiInferences: ["Portable charging use case"],
      unknowns: ["Charging capacity", "Weight impact"],
      needsValidation: ["Real-world charging efficiency"],
    },
    ...overrides,
  });
}

/** A valid ConceptGenerationOutput JSON string for the v2 prompt schema. */
export function validConceptGenerationJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    concepts: [
      {
        title: "Foldable solar backpack",
        description: "Backpack with foldable solar panels.",
        differences: "Panels fold instead of fixed.",
        benefits: "Packs smaller.",
        limitations: "More hinge points.",
        nextSteps: "Prototype folding hinge.",
        rationale: "Derived from the backpack-plus-solar-panels idea.",
        assumptions: ["Hikers will fold panels"],
        dependencies: ["Flexible solar cells"],
      },
      {
        title: "Solar charger pouch",
        description: "Detachable solar pouch clipped to a backpack.",
        differences: "Detachable module.",
        benefits: "Can be used separately.",
        limitations: "Needs a clip system.",
        nextSteps: "Specify the clip.",
        rationale: "Modular interpretation of the same elements.",
        assumptions: [],
        dependencies: [],
      },
    ],
    provenance: {
      providedByUser: ["Solar backpack"],
      aiInferences: ["Foldable panels"],
      unknowns: ["Efficiency"],
      needsValidation: ["Folding durability"],
    },
    ...overrides,
  });
}

/** A valid ProjectAssistantOutput JSON string for the v2 prompt schema. */
export function validAssistantJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    answer: "The project contains a solar backpack idea for charging devices outdoors.",
    citations: [],
    limitations: ["No user research is recorded in the project context."],
    confidence: { level: "medium", rationale: "Based only on the stored idea description." },
    ...overrides,
  });
}

/** A valid ElementExtractionOutput JSON string for the Phase 4C v2 schema. */
export function validElementExtractionJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    elements: [
      {
        label: "Flexible solar cell",
        elementType: "material",
        content: "The source describes a flexible thin-film solar cell laminated onto fabric.",
        rationale: "Could be adapted to a backpack surface.",
        sourceExcerpt: "flexible thin-film solar cell laminated directly onto fabric",
      },
    ],
    ...overrides,
  });
}

/** A valid ReferenceDiscoveryOutput JSON string for the Phase 4C v1 schema. */
export function validReferenceDiscoveryJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    searchKeywords: ["flexible photovoltaic fabric", "portable solar charging"],
    suggestions: [
      {
        title: "Peer-reviewed studies on flexible thin-film photovoltaic materials",
        sourceType: "academic",
        relevanceExplanation:
          "Studies on flexible cells could indicate whether a backpack-mounted panel is feasible.",
        searchKeywords: ["flexible thin-film photovoltaic", "wearable solar"],
        whatToLookFor: "Measured efficiency, durability under bending and weight per watt.",
        verificationSteps: [
          "Confirm the journal exists in a library index",
          "Check the publication date and author affiliations",
        ],
      },
      {
        title: "Industry standards for portable solar chargers",
        sourceType: "standard",
        relevanceExplanation:
          "Standards documents could clarify safety and connector requirements for portable charging.",
        searchKeywords: ["portable solar charger standard", "USB power delivery outdoor"],
        whatToLookFor: "Scope, safety requirements and test methods.",
        verificationSteps: ["Verify the standards body catalogue entry"],
      },
    ],
    ...overrides,
  });
}

/** A valid TransformationOpportunityOutput JSON string for Phase 4C v1. */
export function validTransformationJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    originalCharacteristic: "A flexible thin-film solar cell laminated onto fabric.",
    proposedTransformation:
      "Adapt the laminated-cell principle into a foldable panel section sewn into a backpack flap, using a protective textile cover.",
    opportunities: [
      {
        title: "Foldable flap panel",
        description: "Panel folds with the backpack flap and is protected when closed.",
        rationale: "Keeps the flexible lamination idea while addressing portability.",
        exampleApplication: "Daypack with a top flap that unfolds into a charging surface.",
        risks: ["Hinge wear on the laminated layers"],
        constraints: "Requires a durable flexible encapsulant.",
      },
    ],
    risksAndLimitations: [
      "Charging performance depends on sunlight angle and weather.",
      "IP review is needed before copying any specific laminated structure.",
    ],
    constraints: "Avoid reproducing any patented lamination pattern; use the principle only.",
    couldInspireConcept: "A foldable solar flap on a backpack.",
    provenance: {
      providedByUser: ["Flexible solar cell"],
      aiInferences: ["Foldable flap application"],
      unknowns: ["Real-world efficiency", "Durability after repeated folding"],
      needsValidation: ["Prototype folding test"],
    },
    ...overrides,
  });
}

/** A valid BlueprintNarrativeOutput JSON string for the Phase 7 v1 schema. */
export function validBlueprintNarrativeJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    executiveSummary:
      "The project contains a solar backpack idea. No evaluation results or evidence are recorded yet.",
    valueProposition:
      "Charging devices outdoors using a backpack-mounted solar panel (from the stored idea description).",
    functionalOverview:
      "The stored idea describes a backpack with solar panels for charging devices outdoors.",
    technicalConsiderations:
      "No technical analysis is recorded; panel efficiency, weight and durability are not yet established.",
    risksAndLimitations: ["No technical validation has been recorded."],
    assumptions: ["Hikers carry devices that need charging."],
    unresolvedQuestions: ["What charging output is required?"],
    recommendedNextSteps: ["Define measurable evaluation criteria and run a feasibility test."],
    provenance: {
      providedByUser: ["Solar backpack idea text"],
      aiInferences: ["Executive summary restates stored idea"],
      unknowns: ["Charging capacity", "Weight"],
      needsValidation: ["Feasibility of the charging approach"],
    },
    ...overrides,
  });
}

/** A valid EvaluationSuggestionOutput JSON string for the Phase R3 v1 schema. */
export function validEvaluationSuggestionJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    suggestions: [
      {
        evaluationType: "feasibility",
        title: "Feasibility: charging output under typical sunlight",
        content:
          "The concept relies on a flexible solar cell laminated onto fabric. A controlled charging test under partial sunlight would show whether the approach is feasible; no measurement is recorded yet.",
        assumptions: ["The panel area fits a backpack flap"],
        limitations: ["No efficiency data is stored in the project"],
        questionsToValidate: ["What charging output is needed for a typical phone?"],
        confidence: { level: "medium", rationale: "The concept description names the mechanism but no test data exists." },
      },
      {
        evaluationType: "risk",
        title: "Risk: durability of the flexible cell under folding",
        content:
          "If the panel folds with the backpack flap, repeated folding may damage the laminated cell. A folding-cycle check would quantify this risk.",
        assumptions: ["The panel is folded regularly"],
        limitations: ["No durability evidence is recorded"],
        questionsToValidate: ["How many fold cycles should the panel survive?"],
        confidence: { level: "low", rationale: "Inferred from the concept description only." },
      },
    ],
    provenance: {
      providedByUser: ["Flexible solar cell laminated onto fabric"],
      aiInferences: ["Folding stress may affect durability"],
      unknowns: ["Charging efficiency", "Actual fold-cycle life"],
      needsValidation: ["Controlled charging test", "Folding durability test"],
    },
    ...overrides,
  });
}
