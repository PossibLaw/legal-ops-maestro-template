import { describe, expect, it } from "vitest";
import { anonId, rateLimit } from "./rate-limit.js";

// Minimal in-memory KV double implementing the get/put subset rateLimit uses.
function mockKV(): KVNamespace {
  const store = new Map<string, string>();
  return {
    async get(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    async put(k: string, v: string) {
      store.set(k, v);
    },
  } as unknown as KVNamespace;
}

describe("rateLimit", () => {
  it("allows up to the limit then blocks", async () => {
    const kv = mockKV();
    const key = "test:ip:1.2.3.4";
    for (let i = 0; i < 3; i++) {
      const r = await rateLimit(kv, key, 3, 3600);
      expect(r.allowed).toBe(true);
    }
    const blocked = await rateLimit(kv, key, 3, 3600);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("decrements remaining on each allowed call", async () => {
    const kv = mockKV();
    const first = await rateLimit(kv, "k", 5, 3600);
    expect(first.remaining).toBe(4);
    const second = await rateLimit(kv, "k", 5, 3600);
    expect(second.remaining).toBe(3);
  });

  it("keeps separate buckets independent", async () => {
    const kv = mockKV();
    await rateLimit(kv, "a", 1, 3600);
    const aBlocked = await rateLimit(kv, "a", 1, 3600);
    const bFresh = await rateLimit(kv, "b", 1, 3600);
    expect(aBlocked.allowed).toBe(false);
    expect(bFresh.allowed).toBe(true);
  });
});

describe("anonId", () => {
  it("is deterministic, salt-sensitive, and hex (no raw PII in the key)", async () => {
    const a = await anonId("1.2.3.4", "salt");
    const b = await anonId("1.2.3.4", "salt");
    const c = await anonId("1.2.3.4", "other-salt");
    expect(a).toBe(b);              // same input+salt → same bucket
    expect(a).not.toBe(c);          // salt changes the output
    expect(a).toMatch(/^[0-9a-f]{64}$/); // SHA-256 hex, not the raw value
    expect(a).not.toContain("1.2.3.4");
  });
});
