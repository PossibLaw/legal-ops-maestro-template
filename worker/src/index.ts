// Router entry for the Legal Ops Maestro template Worker.
//
// Routes:
//   GET  /                 small status page
//   GET  /api/health       public liveness check
//   GET  /api/ping         checks your access token (used by Settings -> Test connection)
//   POST /api/ai/:feature  runs a Workers AI feature (access token required)

import type { Env } from "./env.js";
import { json, notFound, unauthorized } from "./utils/http.js";
import { checkAccessToken } from "./auth/access-token.js";
import { handleAiCall } from "./routes/ai.js";

const VERSION = "template-0.1.0";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    try {
      if (method === "GET" && pathname === "/") {
        return new Response(
          `<!doctype html><meta charset="utf-8"><title>Legal Ops Maestro Worker</title>` +
            `<h1>Legal Ops Maestro Worker is running</h1>` +
            `<p>Paste this URL and your access token into the extension's Settings page.</p>`,
          { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
        );
      }

      if (method === "GET" && pathname === "/api/health") {
        return json({ ok: true, version: VERSION });
      }

      const isPing = method === "GET" && pathname === "/api/ping";
      const aiMatch = method === "POST" ? pathname.match(/^\/api\/ai\/([a-z-]+)$/) : null;
      if (!isPing && !aiMatch) return notFound();

      const access = await checkAccessToken(request, env);
      if (access === "missing-config") {
        return json(
          { error: "ACCESS_TOKEN is not set on the Worker. Add it to worker/.dev.vars (local) or run `npx wrangler secret put ACCESS_TOKEN`." },
          503
        );
      }
      if (access === "denied") return unauthorized("Missing or wrong access token");

      if (isPing) return json({ ok: true });
      return await handleAiCall(request, env, aiMatch![1]!);
    } catch (err) {
      console.error("[worker] unhandled error", err);
      return json({ error: "Internal server error" }, 500);
    }
  },
};
