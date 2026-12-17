// Single-user access token. The template runs in YOUR Cloudflare account for
// YOU, so instead of accounts, email sign-in and sessions, the Worker checks one
// shared secret that you also paste into the extension's Settings page.
//
// Fails closed: if ACCESS_TOKEN is not set, every protected route answers 503.

import type { Env } from "../env.js";
import { bearerToken } from "../utils/http.js";
import { constantTimeEquals, sha256Hex } from "../utils/hash.js";

export type AccessCheck = "ok" | "missing-config" | "denied";

export async function checkAccessToken(req: Request, env: Env): Promise<AccessCheck> {
  const expected = (env.ACCESS_TOKEN ?? "").trim();
  if (!expected) return "missing-config";
  const given = bearerToken(req);
  if (!given) return "denied";
  // Compare hashes so the comparison is constant-length and constant-time.
  const [a, b] = await Promise.all([sha256Hex(given), sha256Hex(expected)]);
  return constantTimeEquals(a, b) ? "ok" : "denied";
}
