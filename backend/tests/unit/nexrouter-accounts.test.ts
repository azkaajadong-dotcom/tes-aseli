import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resetServerEnvCache } from "@/lib/env/server";
import {
  getNexRouterAccountConfig,
  getNexRouterAccounts,
  getNexRouterConfig,
  parseNexRouterAccounts,
} from "@/lib/nexrouter/config";

const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
};

const LEGACY_KEY = "test-legacy-key-not-real";
const KEY_A = "test-account-a-key-not-real";
const KEY_B = "test-account-b-key-not-real";

describe("parseNexRouterAccounts (pure)", () => {
  it("falls back to the legacy NEXROUTER_API_KEY as account id 'default'", () => {
    const result = parseNexRouterAccounts({ NEXROUTER_API_KEY: LEGACY_KEY });
    expect(result.error).toBeNull();
    expect(result.accountsConfigured).toBe(false);
    expect(result.accounts).toEqual([{ id: "default", apiKey: LEGACY_KEY }]);
  });

  it("returns no accounts when neither source is set", () => {
    const result = parseNexRouterAccounts({});
    expect(result.error).toBeNull();
    expect(result.accountsConfigured).toBe(false);
    expect(result.accounts).toEqual([]);
  });

  it("parses a multi-account JSON list and keeps configured order", () => {
    const result = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([
        { id: "primary", apiKey: KEY_A, enabled: true },
        { id: "backup", apiKey: KEY_B },
      ]),
      NEXROUTER_API_KEY: LEGACY_KEY,
    });
    expect(result.error).toBeNull();
    expect(result.accountsConfigured).toBe(true);
    expect(result.accounts).toEqual([
      { id: "primary", apiKey: KEY_A },
      { id: "backup", apiKey: KEY_B },
    ]);
  });

  it("excludes disabled accounts from routing", () => {
    const result = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([
        { id: "primary", apiKey: KEY_A, enabled: false },
        { id: "backup", apiKey: KEY_B, enabled: true },
      ]),
    });
    expect(result.error).toBeNull();
    expect(result.accounts).toEqual([{ id: "backup", apiKey: KEY_B }]);
  });

  it("treats NEXROUTER_ACCOUNTS as authoritative over the legacy key", () => {
    const result = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([{ id: "primary", apiKey: KEY_A }]),
      NEXROUTER_API_KEY: LEGACY_KEY,
    });
    expect(result.accounts.map((a) => a.id)).toEqual(["primary"]);
    expect(result.accounts.some((a) => a.apiKey === LEGACY_KEY)).toBe(false);
  });

  it("rejects invalid JSON without echoing any value", () => {
    const raw = "{not json " + KEY_A;
    const result = parseNexRouterAccounts({ NEXROUTER_ACCOUNTS: raw });
    expect(result.accounts).toEqual([]);
    expect(result.accountsConfigured).toBe(true);
    expect(result.error).toContain("NEXROUTER_ACCOUNTS");
    expect(result.error).not.toContain(KEY_A);
  });

  it("rejects non-array JSON and invalid entries (naming only the field/index)", () => {
    expect(parseNexRouterAccounts({ NEXROUTER_ACCOUNTS: JSON.stringify({ id: "x" }) }).error).toContain(
      "NEXROUTER_ACCOUNTS",
    );
    const dup = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([
        { id: "primary", apiKey: KEY_A },
        { id: "primary", apiKey: KEY_B },
      ]),
    });
    expect(dup.accounts).toEqual([]);
    expect(dup.error).toContain("duplicate");
    expect(dup.error).not.toContain(KEY_A);
    expect(dup.error).not.toContain(KEY_B);

    const badId = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([{ id: "Bad ID!", apiKey: KEY_A }]),
    });
    expect(badId.error).toContain("NEXROUTER_ACCOUNTS[0].id");
    expect(badId.error).not.toContain(KEY_A);

    const missingKey = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([{ id: "primary", apiKey: "   " }]),
    });
    expect(missingKey.error).toContain("NEXROUTER_ACCOUNTS[0].apiKey");

    const badEnabled = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([{ id: "primary", apiKey: KEY_A, enabled: "yes" }]),
    });
    expect(badEnabled.error).toContain("NEXROUTER_ACCOUNTS[0].enabled");
  });

  it("returns no usable accounts when every entry is disabled", () => {
    const result = parseNexRouterAccounts({
      NEXROUTER_ACCOUNTS: JSON.stringify([{ id: "primary", apiKey: KEY_A, enabled: false }]),
    });
    expect(result.error).toBeNull();
    expect(result.accountsConfigured).toBe(true);
    expect(result.accounts).toEqual([]);
  });
});

describe("NexRouter account configuration (validated env)", () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetServerEnvCache();
    Object.assign(process.env, BASE_ENV);
    delete process.env.NEXROUTER_ACCOUNTS;
    delete process.env.NEXROUTER_API_KEY;
  });

  afterEach(() => {
    process.env = { ...original };
    resetServerEnvCache();
  });

  it("keeps getNexRouterConfig().apiKey populated from the legacy key", () => {
    process.env.NEXROUTER_API_KEY = LEGACY_KEY;
    const config = getNexRouterConfig();
    expect(config.apiKey).toBe(LEGACY_KEY);
    expect(config.accounts).toEqual([{ id: "default", apiKey: LEGACY_KEY }]);
  });

  it("fills getNexRouterConfig().apiKey from the first enabled account", () => {
    process.env.NEXROUTER_ACCOUNTS = JSON.stringify([
      { id: "primary", apiKey: KEY_A, enabled: false },
      { id: "backup", apiKey: KEY_B },
    ]);
    const config = getNexRouterConfig();
    expect(config.apiKey).toBe(KEY_B);
    expect(getNexRouterAccounts().map((a) => a.id)).toEqual(["backup"]);
    expect(getNexRouterAccountConfig().accountsConfigured).toBe(true);
  });

  it("treats blank NEXROUTER_ACCOUNTS as unset (legacy fallback applies)", () => {
    process.env.NEXROUTER_ACCOUNTS = "";
    process.env.NEXROUTER_API_KEY = LEGACY_KEY;
    expect(getNexRouterAccounts()).toEqual([{ id: "default", apiKey: LEGACY_KEY }]);
  });
});
