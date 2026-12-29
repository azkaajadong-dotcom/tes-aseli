/**
 * AI entry point. Today only the offline demo provider exists; every surface
 * that shows its output must label it ("AI suggestion · Demo") and require review.
 */
import { demoProvider, type AIProvider } from "./demo-provider";

export const ai: AIProvider = demoProvider;

export * from "./demo-provider";
