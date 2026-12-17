// Workers AI client. The `AI` binding runs models inside your own Cloudflare
// account: no API key, no third-party provider.
//
// Want a different model provider? This is the one file to change. Add a
// function that calls that provider's HTTP API with a key read from `env`
// (stored with `wrangler secret put <NAME>`), then call it from `callModel`.
// The README has a ready-to-paste prompt for a coding agent.

import type { Env } from "../env.js";

export interface CallModelOptions {
  system: string;
  user: string;
  maxTokens?: number;
}

export interface CallModelResult {
  content: string;
  modelUsed: string;
  inputTokens: number;
  outputTokens: number;
}

/** Run AI_MODEL; if it throws, try AI_FALLBACK_MODEL (when set). */
export async function callModel(env: Env, opts: CallModelOptions): Promise<CallModelResult> {
  try {
    return await runWorkersAi(env, env.AI_MODEL, opts);
  } catch (err) {
    const fallback = (env.AI_FALLBACK_MODEL ?? "").trim();
    if (!fallback) throw err;
    console.warn(`[ai] ${env.AI_MODEL} failed; trying ${fallback}`, err);
    return await runWorkersAi(env, fallback, opts);
  }
}

async function runWorkersAi(env: Env, model: string, opts: CallModelOptions): Promise<CallModelResult> {
  const res = (await env.AI.run(
    model as Parameters<Ai["run"]>[0],
    {
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      max_tokens: opts.maxTokens ?? 400,
    } as unknown as AiTextGenerationInput
  )) as unknown as { response?: string; usage?: { prompt_tokens?: number; completion_tokens?: number } } | string;

  const content = typeof res === "string" ? res : (res?.response ?? "");
  const usage = typeof res === "string" ? undefined : res?.usage;
  return {
    content,
    modelUsed: model,
    inputTokens: usage?.prompt_tokens ?? 0,
    outputTokens: usage?.completion_tokens ?? 0,
  };
}
