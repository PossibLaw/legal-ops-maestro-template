// POST /api/ai/:feature: the one AI endpoint the extension calls.
//
// Flow: access token (checked in index.ts) -> known feature -> build prompt ->
// block credential-looking input -> daily limit -> Workers AI -> validate the
// output shape -> log usage (no prompt text) -> respond.

import type { Env } from "../env.js";
import {
  badRequest,
  forbidden,
  json,
  tooManyRequests,
  unprocessable,
} from "../utils/http.js";
import { rateLimit } from "../utils/rate-limit.js";
import {
  callModel,
  promptResumeBullets,
  promptAnnualReview,
  promptWorkInsights,
  promptArchetypeNarrative,
  promptPersonalizedButtons,
  validatorFor,
} from "../ai/index.js";
import type { CallModelResult, ValidationResult } from "../ai/index.js";
import { scanPromptForCredentials } from "../utils/credential-scan.js";

// Max output tokens per feature. Adding a feature = add a prompt + validator in
// ai/prompts.ts, a case in buildPrompts below, and a line here.
const FEATURE_MAX_TOKENS: Record<string, number> = {
  "archetype-narrative": 200,
  "personalized-buttons": 700,
  "resume-bullets": 1200,
  "annual-review": 3000,
  "work-insights": 1500,
};

const MAX_BODY_CHARS = 20000;

export async function handleAiCall(req: Request, env: Env, feature: string): Promise<Response> {
  const maxTokens = FEATURE_MAX_TOKENS[feature];
  if (!maxTokens) return badRequest("Unknown AI feature", { feature });

  const body = await safeJson(req);
  if (!body) return badRequest("Invalid JSON body");
  if (JSON.stringify(body).length > MAX_BODY_CHARS) {
    return badRequest("Input is too large. Please shorten it and try again.");
  }

  const prompts = buildPrompts(feature, body);
  if (!prompts) return badRequest("Bad inputs for feature", { feature });

  // Never send something that looks like a password or API key to a model.
  const credFinding = scanPromptForCredentials(prompts.user);
  if (credFinding) {
    return forbidden(
      `Your input appears to contain a credential (${credFinding.kind}). Remove it and try again.`,
      { credential_kind: credFinding.kind }
    );
  }

  // Daily cap protects your Cloudflare bill if the token ever leaks.
  const limit = Math.max(1, parseInt(env.DAILY_AI_LIMIT || "50", 10) || 50);
  const lim = await rateLimit(env.KV, "ai:daily", limit, 86400);
  if (!lim.allowed) {
    return tooManyRequests(`Daily AI limit (${limit}) reached. Raise DAILY_AI_LIMIT in wrangler.toml or try tomorrow.`);
  }

  let result: CallModelResult;
  try {
    result = await callModel(env, { system: prompts.system, user: prompts.user, maxTokens });
  } catch (err) {
    console.error("[ai] model call failed", feature, err);
    return json({ error: "AI model call failed. Check `wrangler tail` (or the dev server log) for details." }, 502);
  }

  const validation = validatorFor(feature)(result.content);
  await logUsage(env, feature, result, validation.ok ? "ok" : `validation:${validation.reason}`);
  if (!validation.ok) return validationToResponse(validation);

  return json({
    ok: true,
    content: validation.cleaned ?? result.content,
    model: result.modelUsed,
  });
}

async function logUsage(env: Env, feature: string, result: CallModelResult, outcome: string): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO ai_usage (id, feature, model, outcome, input_tokens, output_tokens, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
    ).bind(
      crypto.randomUUID(),
      feature,
      result.modelUsed,
      outcome,
      result.inputTokens,
      result.outputTokens,
      new Date().toISOString()
    ).run();
  } catch (err) {
    // Usually means the D1 migration has not been applied yet. Don't fail the call.
    console.warn("[ai] usage log failed (did you run the D1 migration?)", err);
  }
}

function validationToResponse(validation: ValidationResult): Response {
  if (validation.reason === "refused") {
    return unprocessable(
      "The model declined this input. Remove any out-of-scope instructions and try again.",
      { reason: "refused" }
    );
  }
  if (validation.reason === "empty") {
    return unprocessable("The model returned an empty response. Please try again.", { reason: "empty" });
  }
  return unprocessable(
    "The model's output didn't match the expected format. Please try again.",
    { reason: validation.reason ?? "malformed", detail: validation.detail }
  );
}

async function safeJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function buildPrompts(feature: string, body: Record<string, unknown>): { system: string; user: string } | null {
  // The route accepts arbitrary JSON; each prompt builder validates its own
  // inputs and throws on missing fields, which is caught below.
  try {
    switch (feature) {
      case "resume-bullets":
        return promptResumeBullets(body as unknown as Parameters<typeof promptResumeBullets>[0]);
      case "annual-review":
        return promptAnnualReview(body as unknown as Parameters<typeof promptAnnualReview>[0]);
      case "work-insights":
        return promptWorkInsights(body as unknown as Parameters<typeof promptWorkInsights>[0]);
      case "archetype-narrative":
        return promptArchetypeNarrative(body as unknown as Parameters<typeof promptArchetypeNarrative>[0]);
      case "personalized-buttons":
        return promptPersonalizedButtons(body as unknown as Parameters<typeof promptPersonalizedButtons>[0]);
      default:
        return null;
    }
  } catch (err) {
    console.error("[ai] prompt build failed", feature, err);
    return null;
  }
}
