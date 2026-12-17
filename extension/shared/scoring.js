// Per-Core 12 scoring and tier logic.
// Hybrid score: hours, entries and sessions per Core 12 category, then tier thresholds.

import { CORE12_CATEGORIES } from "./cloc.js";
import { utcDateString } from "./id.js";

export const TIER_THRESHOLDS = [
  { name: "—",            min: 0 },
  { name: "Apprentice",   min: 10 },
  { name: "Practitioner", min: 50 },
  { name: "Expert",       min: 200 },
  { name: "Wizard",       min: 500 }
];

export function tierFor(score) {
  let out = TIER_THRESHOLDS[0];
  for (const t of TIER_THRESHOLDS) {
    if (score >= t.min) out = t;
  }
  return out;
}

export function nextTier(score) {
  for (const t of TIER_THRESHOLDS) {
    if (score < t.min) return t;
  }
  return null; // already at Wizard
}

export function progressToNextTier(score) {
  const current = tierFor(score);
  const next = nextTier(score);
  if (!next) return { current, next: null, pct: 100 };
  const span = next.min - current.min;
  const into = score - current.min;
  const pct = span > 0 ? Math.max(0, Math.min(100, (into / span) * 100)) : 100;
  return { current, next, pct };
}

// Returns a map: { core12_id: { hours, entries, sessions, score } }
// entries may have weights in percent (0-100) or fractions (0-1);
// we detect and normalize.
export function computeCore12Scores(entries) {
  const per = {};
  for (const c of CORE12_CATEGORIES) {
    per[c.id] = { hours: 0, entries: 0, sessions: 0, score: 0, _days: new Set() };
  }
  for (const e of entries || []) {
    const snapshot = e.cloc_weights_snapshot || {};
    // Detect scale: if any value > 1 we treat as percent.
    const values = Object.values(snapshot);
    const maxV = values.length ? Math.max(...values.map(Number)) : 0;
    const asFrac = (v) => (maxV > 1 ? Number(v) / 100 : Number(v));

    const hours = (Number(e.duration_seconds) || 0) / 3600;
    const date = utcDateString(e.start_time || e.created_at);

    for (const [id, raw] of Object.entries(snapshot)) {
      const cid = Number(id);
      const frac = asFrac(raw);
      if (!per[cid]) continue;
      per[cid].hours += hours * frac;
      per[cid].entries += frac;
      if (frac > 0) per[cid]._days.add(date);
    }
  }

  for (const cid of Object.keys(per)) {
    per[cid].sessions = per[cid]._days.size;
    delete per[cid]._days;
    per[cid].score =
      per[cid].hours * 1.0 +
      per[cid].entries * 0.25 +
      per[cid].sessions * 0.5;
  }
  return per;
}

// Overall mastery titles. Checked top-down; first match wins.
export function overallMasteryTitle(perCore12Scores) {
  let practitioner = 0, expert = 0, wizard = 0;
  for (const c of CORE12_CATEGORIES) {
    const s = perCore12Scores[c.id]?.score || 0;
    if (s >= 500) wizard++;
    if (s >= 200) expert++;
    if (s >= 50) practitioner++;
  }
  if (wizard >= 12) return { title: "Polymath", requirement: "All 12 categories at Wizard" };
  if (expert >= 10) return { title: "Grand Wizard", requirement: "10 of 12 categories at Expert" };
  if (practitioner >= 10) return { title: "Aspiring Polymath", requirement: "10 of 12 categories at Practitioner" };
  if (practitioner >= 7)  return { title: "Maestro", requirement: "7 of 12 categories at Practitioner" };
  return null;
}

// Aggregate totals.
export function aggregate(entries) {
  const totalSeconds = (entries || []).reduce((a, e) => a + (Number(e.duration_seconds) || 0), 0);
  const days = new Set();
  for (const e of entries || []) {
    if (e.start_time) days.add(utcDateString(e.start_time));
  }
  return {
    total_seconds: totalSeconds,
    total_hours: totalSeconds / 3600,
    total_entries: entries?.length || 0,
    tracked_days: days.size
  };
}

// Per-day aggregated seconds over last N days (for sparkline/bar chart).
export function dailyTotals(entries, days = 7) {
  const out = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayMs = 24 * 3600 * 1000;
  const buckets = {};
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * dayMs);
    const key = utcDateString(d);
    buckets[key] = 0;
  }
  for (const e of entries || []) {
    if (!e.start_time) continue;
    const key = utcDateString(e.start_time);
    if (key in buckets) buckets[key] += Number(e.duration_seconds) || 0;
  }
  for (const [date, seconds] of Object.entries(buckets)) {
    out.push({ date, seconds });
  }
  return out;
}
