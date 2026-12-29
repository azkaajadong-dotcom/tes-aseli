import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { collectErrors, horizontalOverflow, setTheme, settle } from "./helpers";
import { ROUTES, VIEWPORTS, routePath } from "./routes";

const SMOKE_VIEWPORTS = (process.env.E2E_VIEWPORTS?.split(",") ?? ["mobile-390", "tablet-768", "desktop-1440"]) as (keyof typeof VIEWPORTS)[];
const THEMES = (process.env.E2E_THEMES?.split(",") ?? ["light", "dark"]) as ("light" | "dark")[];

for (const theme of THEMES) {
  for (const vp of SMOKE_VIEWPORTS) {
    test.describe(`${theme} · ${vp}`, () => {
      test.use({ viewport: VIEWPORTS[vp], colorScheme: theme });

      test("every page renders without errors or overflow", async ({ authedPage: page, workerAccount }) => {
        test.setTimeout(240_000);
        const projectId = workerAccount.account.projectId;
        await setTheme(page, theme);
        for (const route of ROUTES) {
          const errors = collectErrors(page);
          const res = await page.goto(routePath(route, projectId));
          expect(res?.status(), `HTTP status ${route.path}`).toBeLessThan(400);
          await settle(page);
          await expect(page.locator("h1").first(), `${route.path} heading`).toBeVisible();
          expect(await horizontalOverflow(page), `horizontal overflow on ${route.path} (${vp})`).toBe(0);
          expect(errors, `console/page errors on ${route.path} (${theme} ${vp})`).toEqual([]);
        }
      });
    });
  }
}

for (const theme of THEMES) {
  test.describe(`accessibility (axe, WCAG 2.2 AA) · ${theme}`, () => {
    test.use({ colorScheme: theme });

    test("no serious axe violations", async ({ authedPage: page, workerAccount }) => {
      test.setTimeout(300_000);
      const projectId = workerAccount.account.projectId;
      await setTheme(page, theme);
      for (const route of ROUTES) {
        await page.goto(routePath(route, projectId));
        await settle(page);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .disableRules(["region"]) // dev overlay portals sit outside landmarks
          .exclude("nextjs-portal")
          .analyze();
        const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        const summary = serious.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} node(s) — ${v.nodes[0]?.target.join(" ")}`);
        expect(summary, `axe violations on ${route.path} (${theme})`).toEqual([]);
      }
    });
  });
}
