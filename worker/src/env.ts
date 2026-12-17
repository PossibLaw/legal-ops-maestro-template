// Cloudflare Worker bindings and runtime vars. Keep in sync with wrangler.toml.

export interface Env {
  // Bindings (created in YOUR Cloudflare account; see README "Set up the Worker").
  DB: D1Database;   // usage log (no prompt text is stored)
  KV: KVNamespace;  // daily call counter
  AI: Ai;           // Workers AI: runs the models, no API key needed

  // Non-secret vars (wrangler.toml [vars])
  ENVIRONMENT: string;
  AI_MODEL: string;          // Workers AI model id, e.g. "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
  AI_FALLBACK_MODEL: string; // tried when AI_MODEL fails; "" to disable
  DAILY_AI_LIMIT: string;    // max AI calls per UTC day, e.g. "50"

  // Secret (`wrangler secret put ACCESS_TOKEN`, or `.dev.vars` for local dev).
  // The extension sends it as `Authorization: Bearer <token>`.
  ACCESS_TOKEN: string;
}
