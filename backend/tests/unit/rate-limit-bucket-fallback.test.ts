import { describe, expect, it, vi } from "vitest";
import { beforeEach } from "vitest";
import { resetServerEnvCache } from "@/lib/env/server";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import {
  enforceAuthAccountRateLimit,
  enforceAuthRecoveryIpRateLimit,
} from "@/lib/security/rate-limit";

/**
 * The rate limiter must keep working when the database has not yet applied
 * migration 0042 (which adds the auth_resend / auth_recovery buckets): the
 * RPC answers "invalid rate limit bucket" and the limiter retries with an
 * existing bucket name while the subject stays action-scoped.
 */

function rpcClient(
  handler: (bucket: string) => unknown,
): { client: AppSupabaseClient; calls: string[] } {
  const calls: string[] = [];
  const rpc = vi.fn(async (_name: string, params: { p_bucket: string }) => {
    calls.push(params.p_bucket);
    return handler(params.p_bucket);
  });
  return { client: { rpc } as unknown as AppSupabaseClient, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetServerEnvCache();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
  process.env.HTTP_RATE_LIMIT_PEPPER = "test-pepper-value";
});

describe("rate-limit bucket tolerance (pre-migration-0042 database)", () => {
  it("falls back to an existing bucket when auth_resend is rejected by the database", async () => {
    const { client, calls } = rpcClient((bucket) => {
      if (bucket === "auth_resend") {
        return { data: null, error: { code: "P0001", message: "invalid rate limit bucket" } };
      }
      return { data: [{ allowed: true, remaining: 9, retry_after_seconds: 0 }], error: null };
    });

    await expect(
      enforceAuthAccountRateLimit(client, { action: "resend", email: "user@example.test" }),
    ).resolves.toBeUndefined();
    expect(calls).toEqual(["auth_resend", "auth_register"]);
  });

  it("falls back to auth_ip for the recovery bucket used by confirm", async () => {
    const { client, calls } = rpcClient((bucket) => {
      if (bucket === "auth_recovery") {
        return { data: null, error: { code: "P0001", message: "invalid rate limit bucket" } };
      }
      return { data: [{ allowed: true, remaining: 9, retry_after_seconds: 0 }], error: null };
    });

    await expect(
      enforceAuthRecoveryIpRateLimit(client, new Request("http://localhost/api/auth/confirm")),
    ).resolves.toBeUndefined();
    expect(calls).toEqual(["auth_recovery", "auth_ip"]);
  });

  it("still enforces the limit when the fallback bucket rejects the request", async () => {
    const { client } = rpcClient((bucket) => {
      if (bucket === "auth_resend") {
        return { data: null, error: { code: "P0001", message: "invalid rate limit bucket" } };
      }
      return { data: [{ allowed: false, remaining: 0, retry_after_seconds: 120 }], error: null };
    });

    await expect(
      enforceAuthAccountRateLimit(client, { action: "resend", email: "user@example.test" }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });
  });

  it("does not retry unrelated RPC errors (fails closed)", async () => {
    const { client, calls } = rpcClient(() => ({
      data: null,
      error: { code: "XX000", message: "connection refused" },
    }));
    await expect(
      enforceAuthAccountRateLimit(client, { action: "recovery", email: "user@example.test" }),
    ).rejects.toMatchObject({ code: "AUTH_UNAVAILABLE" });
    expect(calls).toEqual(["auth_recovery"]);
  });

  it("does not fall back when the new bucket is accepted", async () => {
    const { client, calls } = rpcClient(() => ({
      data: [{ allowed: true, remaining: 4, retry_after_seconds: 0 }],
      error: null,
    }));
    await enforceAuthAccountRateLimit(client, { action: "resend", email: "user@example.test" });
    expect(calls).toEqual(["auth_resend"]);
  });
});
