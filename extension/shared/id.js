// ID and timestamp helpers. Pure, framework-agnostic.

export function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "uuid-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}

export function nowISO() {
  return new Date().toISOString();
}

// UTC calendar date string: "YYYY-MM-DD"
export function utcDateString(iso) {
  const d = iso instanceof Date ? iso : new Date(iso);
  return d.toISOString().slice(0, 10);
}
