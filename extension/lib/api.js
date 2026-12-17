// Thin client for YOUR Legal Ops Maestro Worker (see worker/ and the README).
//
// The Worker URL and access token live in chrome.storage.local under
// "lom:worker" and are set on the Settings page. Nothing is hard-coded: the
// default URL is the local dev server (`npm run dev` in worker/).

const CONFIG_KEY = "lom:worker";
export const DEFAULT_WORKER_URL = "http://localhost:8787";

export async function getWorkerConfig() {
  const res = await chrome.storage.local.get([CONFIG_KEY]);
  const cfg = res[CONFIG_KEY] || {};
  return {
    url: (cfg.url || DEFAULT_WORKER_URL).replace(/\/+$/, ""),
    token: cfg.token || "",
  };
}

export async function setWorkerConfig({ url, token }) {
  await chrome.storage.local.set({
    [CONFIG_KEY]: { url: String(url || "").trim().replace(/\/+$/, ""), token: String(token || "").trim() },
  });
}

async function workerFetch(path, init = {}) {
  const { url, token } = await getWorkerConfig();
  if (!token) {
    const err = new Error("Connect your Worker first: open Settings and paste your Worker URL and access token.");
    err.code = "not-configured";
    throw err;
  }
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) };
  try {
    return await fetch(url + path, { ...init, headers });
  } catch {
    const err = new Error(`Couldn't reach your Worker at ${url}. Is it running (npm run dev) or deployed?`);
    err.code = "unreachable";
    throw err;
  }
}

/** Settings -> Test connection. Resolves to { ok, message }. */
export async function pingWorker() {
  try {
    const res = await workerFetch("/api/ping", { method: "GET" });
    if (res.ok) return { ok: true, message: "Connected. Your Worker accepted the token." };
    const body = await res.json().catch(() => ({}));
    return { ok: false, message: `Worker answered ${res.status}: ${body.error || res.statusText}` };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

/** POST /api/ai/{feature}. Resolves to { ok, content, model }; throws Error with a readable message. */
export async function callAi(feature, inputs) {
  const res = await workerFetch(`/api/ai/${encodeURIComponent(feature)}`, {
    method: "POST",
    body: JSON.stringify(inputs),
  });
  if (res.ok) return res.json();
  const body = await res.json().catch(() => ({}));
  const err = new Error(body.error || `AI call failed (${res.status})`);
  err.status = res.status;
  throw err;
}
