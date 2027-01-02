import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

/**
 * Shared harness for HTTP API integration tests.
 *
 * Starts the built Next.js production server against the local Supabase stack
 * and provides a cookie-aware fetch helper plus a direct Postgres admin client
 * for fixture inspection/cleanup.
 */

export const REQUIRE_DB = process.env.KARSAVENA_REQUIRE_DB === "1";
export const SUPABASE_URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

async function supabaseAvailable(): Promise<boolean> {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function buildAvailable(): boolean {
  return existsSync(join(process.cwd(), ".next", "BUILD_ID"));
}

export async function requireApiPrerequisites(): Promise<void> {
  const supabaseOk = await supabaseAvailable();
  const buildOk = buildAvailable();
  if (REQUIRE_DB && !(supabaseOk && buildOk)) {
    throw new Error(
      `KARSAVENA_REQUIRE_DB=1 but API tests cannot run: ` +
        `Supabase reachable=${supabaseOk}, production build present=${buildOk}. ` +
        `Run "pnpm db:start" and "pnpm build" first.`,
    );
  }
}

export async function apiAvailable(): Promise<boolean> {
  return (await supabaseAvailable()) && buildAvailable();
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address === "object" && address) {
        const { port } = address;
        server.close(() => resolve(port));
      } else {
        reject(new Error("could not allocate a port"));
      }
    });
  });
}

async function waitForServer(baseUrl: string, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(1000) });
      if (response.status < 500) return;
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Next server did not become ready at ${baseUrl}`);
}

export class CookieJar {
  private cookies = new Map<string, string>();

  store(response: Response): void {
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      if (!pair) continue;
      const index = pair.indexOf("=");
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (/max-age=0/i.test(raw) || value === "") {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

export interface ApiResponse<T = unknown> {
  status: number;
  body: T;
  headers: Headers;
}

export interface ApiClient {
  baseUrl: string;
  api<T = unknown>(
    jar: CookieJar | null,
    method: string,
    path: string,
    body?: unknown,
    headers?: Record<string, string>,
  ): Promise<ApiResponse<T>>;
  stop(): Promise<void>;
}

function randomTestIp(): string {
  // Documentation range (TEST-NET-1/2/3) so every server instance gets its own
  // client-IP rate-limit bucket and parallel/repeated test runs stay isolated.
  const octet = (): number => 1 + Math.floor(Math.random() * 254);
  const blocks = ["192.0.2", "198.51.100", "203.0.113"];
  const block = blocks[Math.floor(Math.random() * blocks.length)]!;
  return `${block}.${octet()}`;
}

export async function startApiServer(
  extraEnv: Record<string, string> = {},
  options: { stdio?: "ignore" | "inherit" | "pipe" } = {},
): Promise<ApiClient> {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const defaultClientIp = randomTestIp();
  const child: ChildProcess = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
        NODE_ENV: "production",
        // Public origin for emailed confirmation/reset links. The built server
        // runs in production mode, where KARSAVENA_SITE_URL is required.
        KARSAVENA_SITE_URL: process.env.KARSAVENA_SITE_URL ?? "http://127.0.0.1:3000",
        ...extraEnv,
      },
      stdio: options.stdio ?? "ignore",
    },
  );
  if (options.stdio === "pipe") {
    child.stderr?.on("data", (chunk: Buffer) => process.stderr.write(`[next] ${chunk.toString()}`));
    child.stdout?.on("data", (chunk: Buffer) => process.stderr.write(`[next] ${chunk.toString()}`));
  }
  await waitForServer(baseUrl);

  return {
    baseUrl,
    async api<T>(
      jar: CookieJar | null,
      method: string,
      path: string,
      body?: unknown,
      extraHeaders: Record<string, string> = {},
    ) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        // Isolate the per-IP auth rate-limit bucket per server instance; tests
        // that exercise IP limits pass their own X-Forwarded-For explicitly.
        "X-Forwarded-For": defaultClientIp,
        ...extraHeaders,
      };
      const cookie = jar?.header();
      if (cookie) headers.Cookie = cookie;
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      jar?.store(response);
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed as T, headers: response.headers };
    },
    async stop() {
      child.kill("SIGTERM");
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
  };
}

export interface TestUser {
  jar: CookieJar;
  id: string;
  email: string;
}

export async function registerTestUser(
  client: ApiClient,
  label: string,
  createdEmails: string[],
  password = "karsavena-api-password-123",
): Promise<TestUser> {
  const jar = new CookieJar();
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  createdEmails.push(email);
  const result = await client.api<{ data: { user: { id: string } } }>(
    jar,
    "POST",
    "/api/auth/register",
    { email, password, displayName: label },
  );
  if (result.status !== 201) {
    throw new Error(`register failed: ${result.status} ${JSON.stringify(result.body)}`);
  }
  return { jar, id: result.body.data.user.id, email };
}

export async function createAdminClient(): Promise<Client> {
  const admin = new Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  return admin;
}

export async function cleanupUsers(admin: Client, emails: string[]): Promise<void> {
  if (emails.length > 0) {
    await admin.query("delete from auth.users where email = any($1::text[])", [emails]);
  }
}

/**
 * Read the local Supabase CLI's server-side env (API URL, anon key, service
 * role key) via `supabase status -o env`. The values stay in memory and are
 * never printed. Returns null if the CLI output is unavailable.
 */
export function localSupabaseEnv(): Record<string, string> | null {
  try {
    const output = execFileSync("supabase", ["status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const result: Record<string, string> = {};
    for (const line of output.split("\n")) {
      const idx = line.indexOf("=");
      if (idx <= 0) continue;
      let value = line.slice(idx + 1).trim();
      // `supabase status -o env` wraps values in double quotes; strip them.
      if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
      }
      result[line.slice(0, idx).trim()] = value;
    }
    return result;
  } catch {
    return null;
  }
}
