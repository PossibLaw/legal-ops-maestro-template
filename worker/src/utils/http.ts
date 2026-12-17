// Minimal HTTP response helpers. Zero dependencies.

const BASE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(body: unknown, status = 200, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, ...(extra as Record<string, string>) },
  });
}

export function notFound(message = "Not found"): Response {
  return json({ error: message }, 404);
}

export function badRequest(message: string, detail?: unknown): Response {
  return json({ error: message, detail }, 400);
}

export function unauthorized(message = "Unauthorized"): Response {
  return json({ error: message }, 401);
}

export function forbidden(message = "Forbidden", extra: Record<string, unknown> = {}): Response {
  return json({ error: message, ...extra }, 403);
}

export function tooManyRequests(message = "Rate limited"): Response {
  return json({ error: message }, 429);
}

/** Output failed validation against the declared shape. 422 = unprocessable entity. */
export function unprocessable(message: string, extra: Record<string, unknown> = {}): Response {
  return json({ error: message, ...extra }, 422);
}

export function serverError(message = "Internal error"): Response {
  return json({ error: message }, 500);
}

export function bearerToken(req: Request): string | null {
  const auth = req.headers.get("Authorization");
  if (!auth) return null;
  const m = /^Bearer\s+(.+)$/.exec(auth);
  return m ? m[1]?.trim() || null : null;
}

