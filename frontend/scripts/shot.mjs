#!/usr/bin/env node
/**
 * Screenshot + health check for one page, using its own Playwright browser
 * (safe to run from several agents at once).
 *
 *   node scripts/shot.mjs <path> [--theme light|dark] [--width 1440] [--height 900]
 *                         [--full] [--out .shots/name.png] [--base http://localhost:3000]
 *                         [--wait 600] [--seed]
 *
 * --seed  visits /dev/seed first so the sample workspace exists (local preview data).
 *
 * Prints JSON: { url, status, consoleErrors, pageErrors, horizontalOverflow, out }.
 * Requires the dev server (npm run dev) to be running.
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const args = process.argv.slice(2);
// Git Bash (MSYS) rewrites "/dashboard" into "C:/Program Files/Git/dashboard" — undo that.
const normalizePath = (p) => {
  const unmangled = p.replace(/^[A-Za-z]:[\\/].*?[\\/]Git(?=[\\/]|$)/, "").replace(/\\/g, "/");
  return unmangled.startsWith("/") ? unmangled : `/${unmangled}`;
};
const path = normalizePath(args.find((a) => !a.startsWith("--")) ?? "/");
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const base = opt("base", "http://localhost:3000");
const theme = opt("theme", "light");
const width = Number(opt("width", "1440"));
const height = Number(opt("height", "900"));
const wait = Number(opt("wait", "700"));
const safeName = path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home";
const out = opt("out", `.shots/${safeName}-${theme}-${width}.png`);

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height },
  colorScheme: theme === "dark" ? "dark" : "light",
  reducedMotion: "reduce",
});
// Force the theme through next-themes' storage key before any page script runs.
await context.addInitScript((t) => {
  try {
    window.localStorage.setItem("karsavena-theme", t);
  } catch {}
}, theme);

const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 400));
});
page.on("pageerror", (err) => pageErrors.push(String(err).slice(0, 400)));

let status = null;
try {
  if (flag("seed")) {
    await page.goto(`${base}/dev/seed`, { waitUntil: "networkidle", timeout: 60000 });
  }
  const res = await page.goto(`${base}${path}`, { waitUntil: "networkidle", timeout: 90000 });
  status = res?.status() ?? null;
  await page.waitForTimeout(wait);
  const horizontalOverflow = await page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement;
    return el.scrollWidth > window.innerWidth + 1 ? el.scrollWidth - window.innerWidth : 0;
  });
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, fullPage: flag("full") });
  console.log(
    JSON.stringify({ url: `${base}${path}`, status, theme, width, height, consoleErrors, pageErrors, horizontalOverflow, out }, null, 2),
  );
} catch (error) {
  console.log(JSON.stringify({ url: `${base}${path}`, status, error: String(error), consoleErrors, pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
