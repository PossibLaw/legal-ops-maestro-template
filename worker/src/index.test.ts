// Router tests for the template Worker. They run in plain Node (no Cloudflare
// account needed): the D1, KV and Workers AI bindings are small in-memory fakes.

import { describe, expect, it } from "vitest";
import worker from "./index.js";
import type { Env } from "./env.js";

const TOKEN = "test-access-token-0123456789abcdef";
const BASE = "http://localhost:8787";

interface FakeOptions {
  accessToken?: string;
  dailyLimit?: string;
  ai?: (model: string, input: unknown) => Promise<unknown>;
}

function fakeEnv(opts: FakeOptions = {}) {
  const kvStore = new Map<string, string>();
  const dbWrites: Array<{ sql: string; args: unknown[] }> = [];
  const aiCalls: string[] = [];
  const env: Env = {
    DB: {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                dbWrites.push({ sql, args });
                return { meta: { changes: 1 } };
              },
            };
          },
        };
      },
    } as unknown as D1Database,
    KV: {
      async get(k: string) {
        return kvStore.has(k) ? kvStore.get(k)! : null;
      },
      async put(k: string, v: string) {
        kvStore.set(k, v);
      },
    } as unknown as KVNamespace,
    AI: {
      async run(model: string, input: unknown) {
        aiCalls.push(model);
        if (opts.ai) return opts.ai(model, input);
        return { response: "You turn scattered requests into a calm, measurable legal operation." };
      },
    } as unknown as Ai,
    ENVIRONMENT: "test",
    AI_MODEL: "@cf/test/primary",
    AI_FALLBACK_MODEL: "@cf/test/fallback",
    DAILY_AI_LIMIT: opts.dailyLimit ?? "50",
    ACCESS_TOKEN: opts.accessToken === undefined ? TOKEN : opts.accessToken,
  };
  return { env, dbWrites, aiCalls };
}

function aiRequest(feature: string, body: unknown, token: string | null = TOKEN): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return new Request(`${BASE}/api/ai/${feature}`, { method: "POST", headers, body: JSON.stringify(body) });
}

const narrativeInput = {
  archetype_title: "Clause Cartographer",
  archetype_subtitle: "Maps the contract landscape",
  cloc_top3: ["Practice Operations", "Knowledge Management", "Technology"],
};

describe("public routes", () => {
  it("GET /api/health returns ok without a token", async () => {
    const { env } = fakeEnv();
    const res = await worker.fetch(new Request(`${BASE}/api/health`), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it("GET / returns a small HTML status page", async () => {
    const { env } = fakeEnv();
    const res = await worker.fetch(new Request(`${BASE}/`), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
  });

  it("removed hosted-product routes return 404", async () => {
    const { env } = fakeEnv();
    for (const [method, path] of [
      ["POST", "/api/checkout/show_off_bundle"],
      ["POST", "/api/webhook/payments"],
      ["GET", "/api/entitlement"],
      ["GET", "/api/billing/portal"],
      ["GET", "/purchase/success"],
      ["GET", "/admin"],
      ["GET", "/api/auth/me"],
    ] as const) {
      const res = await worker.fetch(new Request(`${BASE}${path}`, { method }), env);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
  });
});

describe("access token", () => {
  it("GET /api/ping returns 401 without a token and 200 with the right one", async () => {
    const { env } = fakeEnv();
    const noToken = await worker.fetch(new Request(`${BASE}/api/ping`), env);
    expect(noToken.status).toBe(401);
    const ok = await worker.fetch(
      new Request(`${BASE}/api/ping`, { headers: { Authorization: `Bearer ${TOKEN}` } }),
      env
    );
    expect(ok.status).toBe(200);
  });

  it("rejects a missing or wrong token before calling the model", async () => {
    const { env, aiCalls } = fakeEnv();
    expect((await worker.fetch(aiRequest("archetype-narrative", narrativeInput, null), env)).status).toBe(401);
    expect((await worker.fetch(aiRequest("archetype-narrative", narrativeInput, "wrong-token"), env)).status).toBe(401);
    expect(aiCalls).toHaveLength(0);
  });

  it("fails closed with 503 when ACCESS_TOKEN is not configured", async () => {
    const { env, aiCalls } = fakeEnv({ accessToken: "" });
    const res = await worker.fetch(aiRequest("archetype-narrative", narrativeInput, "anything"), env);
    expect(res.status).toBe(503);
    expect(aiCalls).toHaveLength(0);
  });
});

describe("POST /api/ai/:feature", () => {
  it("happy path: runs Workers AI, returns content, logs usage without the prompt", async () => {
    const { env, aiCalls, dbWrites } = fakeEnv();
    const res = await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; content: string; model: string };
    expect(body.ok).toBe(true);
    expect(body.content).toMatch(/legal operation/);
    expect(body.model).toBe("@cf/test/primary");
    expect(aiCalls).toEqual(["@cf/test/primary"]);
    expect(dbWrites).toHaveLength(1);
    expect(dbWrites[0]!.sql).toContain("INSERT INTO ai_usage");
    expect(JSON.stringify(dbWrites[0]!.args)).not.toContain("Clause Cartographer");
  });

  it("falls back to AI_FALLBACK_MODEL when the primary model throws", async () => {
    const { env, aiCalls } = fakeEnv({
      ai: async (model) => {
        if (model === "@cf/test/primary") throw new Error("model unavailable");
        return { response: "A steady hand that turns contract chaos into a clear map." };
      },
    });
    const res = await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { model: string }).model).toBe("@cf/test/fallback");
    expect(aiCalls).toEqual(["@cf/test/primary", "@cf/test/fallback"]);
  });

  it("returns 502 when both models fail", async () => {
    const { env } = fakeEnv({
      ai: async () => {
        throw new Error("down");
      },
    });
    const res = await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env);
    expect(res.status).toBe(502);
  });

  it("returns 422 when the model output fails validation", async () => {
    const { env } = fakeEnv({ ai: async () => ({ response: "__LOM_OUT_OF_SCOPE__" }) });
    const res = await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env);
    expect(res.status).toBe(422);
  });

  it("returns 400 for an unknown feature", async () => {
    const { env, aiCalls } = fakeEnv();
    const res = await worker.fetch(aiRequest("write-my-brief", { x: 1 }), env);
    expect(res.status).toBe(400);
    expect(aiCalls).toHaveLength(0);
  });

  it("returns 400 for a non-JSON body", async () => {
    const { env } = fakeEnv();
    const req = new Request(`${BASE}/api/ai/archetype-narrative`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: "not json",
    });
    expect((await worker.fetch(req, env)).status).toBe(400);
  });

  it("blocks input that looks like a credential (403) without calling the model", async () => {
    const { env, aiCalls } = fakeEnv();
    const res = await worker.fetch(
      aiRequest("archetype-narrative", {
        ...narrativeInput,
        archetype_subtitle: "my key is sk-ant-" + "a".repeat(40),
      }),
      env
    );
    expect(res.status).toBe(403);
    expect(aiCalls).toHaveLength(0);
  });

  it("enforces DAILY_AI_LIMIT with 429", async () => {
    const { env } = fakeEnv({ dailyLimit: "1" });
    expect((await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env)).status).toBe(200);
    expect((await worker.fetch(aiRequest("archetype-narrative", narrativeInput), env)).status).toBe(429);
  });
});
