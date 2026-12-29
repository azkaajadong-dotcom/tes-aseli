/**
 * Every page in the inventory.
 *
 * `app: true` routes need a signed-in backend session. Project routes use the
 * `{projectId}` placeholder — resolve it with `routePath(route, projectId)`
 * using the real backend project UUID (the connected app has no sample project).
 */
export interface RouteEntry {
  path: string;
  name: string;
  app: boolean;
}

const STATIC_ROUTES: RouteEntry[] = [
  { path: "/", name: "Landing", app: false },
  { path: "/about", name: "About", app: false },
  { path: "/how-it-works", name: "How it works", app: false },
  { path: "/features", name: "Features", app: false },
  { path: "/showcase", name: "Community showcase", app: false },
  { path: "/faq", name: "FAQ", app: false },
  { path: "/contact", name: "Contact", app: false },
  { path: "/privacy", name: "Privacy policy", app: false },
  { path: "/terms", name: "Terms of service", app: false },
  { path: "/sign-in", name: "Sign in", app: false },
  { path: "/sign-up", name: "Sign up", app: false },
  { path: "/forgot-password", name: "Forgot password", app: false },
  { path: "/design-system", name: "Design system", app: false },
  { path: "/dashboard", name: "Dashboard", app: true },
  { path: "/projects", name: "My projects", app: true },
  { path: "/projects/new", name: "Create project", app: true },
  { path: "/community", name: "Community feed", app: true },
  { path: "/community/sample-entry-garden", name: "Project showcase", app: true },
  { path: "/profile", name: "Profile", app: true },
  { path: "/notifications", name: "Notifications", app: true },
  { path: "/settings", name: "Settings", app: true },
  { path: "/search?q=clay", name: "Search results", app: true },
  { path: "/studio", name: "Module launcher", app: true },
];

const PROJECT_ROUTES: { segment: string; name: string }[] = [
  { segment: "", name: "Project overview" },
  { segment: "/idea", name: "Idea intelligence" },
  { segment: "/references", name: "Reference discovery" },
  { segment: "/references/board", name: "Reference board" },
  { segment: "/studio", name: "Innovation studio" },
  { segment: "/studio/compare", name: "Concept comparison" },
  { segment: "/lineage", name: "Creative lineage" },
  { segment: "/evaluation", name: "Evaluation" },
  { segment: "/testing", name: "Testing & evidence" },
  { segment: "/blueprint", name: "Blueprint" },
  { segment: "/team", name: "Team & activity" },
];

export const ROUTES: RouteEntry[] = [
  ...STATIC_ROUTES,
  ...PROJECT_ROUTES.map((r) => ({ path: `/projects/{projectId}${r.segment}`, name: r.name, app: true })),
];

/** Replace the `{projectId}` placeholder with a real backend project UUID. */
export function routePath(route: RouteEntry, projectId: string): string {
  return route.path.replace("{projectId}", projectId);
}

/** Viewports from the brief (Part 11). */
export const VIEWPORTS = {
  "mobile-360": { width: 360, height: 800 },
  "mobile-390": { width: 390, height: 844 },
  "mobile-430": { width: 430, height: 932 },
  "tablet-768": { width: 768, height: 1024 },
  "tablet-820": { width: 820, height: 1180 },
  "desktop-1280": { width: 1280, height: 800 },
  "desktop-1366": { width: 1366, height: 768 },
  "desktop-1440": { width: 1440, height: 900 },
  "desktop-1920": { width: 1920, height: 1080 },
} as const;
