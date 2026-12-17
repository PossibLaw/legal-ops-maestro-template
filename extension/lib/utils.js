// Shared utilities for the extension.
// Pure helpers (id/timestamp/formatting/escapeHTML) re-exported from /shared/.
// Extension-internal helpers (clone) defined here.

export { uuid, nowISO, utcDateString } from "../shared/id.js";
export { formatDuration, formatDurationLong, formatHours, escapeHTML } from "../shared/format.js";

// Deep clone helper. structuredClone is available in modern Chrome.
export function clone(obj) {
  if (typeof structuredClone === "function") return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}
