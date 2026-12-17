// Active timer state management. The service worker is the source of truth
// via chrome.storage.local; popup/dashboard read through storage.

import { uuid, nowISO } from "./utils.js";
import { getState, updateState } from "./storage.js";

// Start timer on a button. If a timer is already running, stop it first and
// save that segment as an entry.
export async function startTimer(button) {
  return updateState((s) => {
    // Stop current.
    if (s.active_timer) {
      const stopped = stopActiveTimerInState(s);
      // stopped may or may not have produced an entry; we already mutated s.
    }
    const t = {
      entry_id: uuid(),
      button_id: button.id,
      label_snapshot: button.label,
      cloc_weights_snapshot: { ...button.cloc_weights },
      color_token_snapshot: button.color_token || null,
      start_time: nowISO()
    };
    s.active_timer = t;
    return s;
  });
}

// Stop the active timer; save an entry if there was one.
export async function stopTimer() {
  return updateState((s) => {
    if (!s.active_timer) return s;
    stopActiveTimerInState(s);
    s.active_timer = null;
    return s;
  });
}

// Switch: equivalent to startTimer on a new button (which stops the old).
export async function switchTimer(button) {
  return startTimer(button);
}

// Internal helper: pushes the active-timer-as-entry into s.entries.
// Mutates s in place. Does not clear s.active_timer.
function stopActiveTimerInState(s) {
  const t = s.active_timer;
  if (!t) return null;
  const end = nowISO();
  const startMs = new Date(t.start_time).getTime();
  const endMs = new Date(end).getTime();
  const durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));

  // Guard: skip pathologically short segments (<2s) to avoid accidental spam.
  if (durationSec < 2) {
    return null;
  }

  const entry = {
    id: t.entry_id,
    button_id: t.button_id,
    label_snapshot: t.label_snapshot,
    cloc_weights_snapshot: t.cloc_weights_snapshot,
    color_token_snapshot: t.color_token_snapshot || null,
    start_time: t.start_time,
    end_time: end,
    duration_seconds: durationSec,
    note: null,
    source: "timer",
    created_at: nowISO(),
    updated_at: nowISO()
  };
  s.entries.push(entry);
  return entry;
}

// Quick log: create an instant 0-duration entry.
export async function quickLog(button, note = null) {
  return updateState((s) => {
    const now = nowISO();
    const entry = {
      id: uuid(),
      button_id: button.id,
      label_snapshot: button.label,
      cloc_weights_snapshot: { ...button.cloc_weights },
      color_token_snapshot: button.color_token || null,
      start_time: now,
      end_time: now,
      duration_seconds: 0,
      note,
      source: "quick_log",
      created_at: now,
      updated_at: now
    };
    s.entries.push(entry);
    return s;
  });
}

export function elapsedSeconds(timer) {
  if (!timer) return 0;
  const start = new Date(timer.start_time).getTime();
  return Math.max(0, Math.round((Date.now() - start) / 1000));
}

export async function getActiveTimer() {
  const s = await getState();
  return s.active_timer;
}
