// chrome.storage.local wrapper.
// All app state lives under the key "lom:v1".

import { nowISO } from "./utils.js";

export const ROOT_KEY = "lom:v1";
export const SCHEMA_VERSION = 1;

export function defaultState() {
  return {
    schema_version: SCHEMA_VERSION,
    profile: {
      display_name: null,
      target_job: null,
      industries: [],
      // Career stage self-report. One of: "apprentice" | "operator" | "virtuoso" | "architect"
      // (matches archetype.js LEVELS keys). Acts as a floor for the displayed level —
      // tracking can promote you above it but never demote you below it.
      self_reported_level: null,
      resume_text: null,
      linkedin_text: null,
      created_at: null,
      updated_at: null
    },
    settings: {
      quick_log_mode: false,
      shortcut_enabled: true
    },
    work_buttons: [],
    entries: [],
    active_timer: null,
    onboarding: {
      completed: false,
      completed_at: null
    }
  };
}

export async function getState() {
  return new Promise((resolve) => {
    chrome.storage.local.get([ROOT_KEY], (res) => {
      const state = res[ROOT_KEY];
      if (!state) {
        resolve(defaultState());
      } else {
        // Merge with default to tolerate missing fields after upgrades.
        resolve({ ...defaultState(), ...state });
      }
    });
  });
}

export async function setState(state) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [ROOT_KEY]: state }, () => resolve());
  });
}

// Read-modify-write helper. fn receives a draft copy of state; return the new state.
export async function updateState(fn) {
  const current = await getState();
  const next = fn(current) || current;
  await setState(next);
  return next;
}

// Convenience helpers used across surfaces.

export async function patchProfile(patch) {
  return updateState((s) => {
    s.profile = {
      ...s.profile,
      ...patch,
      updated_at: nowISO(),
      created_at: s.profile.created_at || nowISO()
    };
    return s;
  });
}

export async function patchSettings(patch) {
  return updateState((s) => {
    s.settings = { ...s.settings, ...patch };
    return s;
  });
}

export async function addEntry(entry) {
  return updateState((s) => {
    s.entries.push(entry);
    return s;
  });
}

export async function updateEntry(id, patch) {
  return updateState((s) => {
    const idx = s.entries.findIndex((e) => e.id === id);
    if (idx >= 0) {
      s.entries[idx] = { ...s.entries[idx], ...patch, updated_at: nowISO() };
    }
    return s;
  });
}

export async function deleteEntry(id) {
  return updateState((s) => {
    s.entries = s.entries.filter((e) => e.id !== id);
    return s;
  });
}

export async function setActiveTimer(timer) {
  return updateState((s) => {
    s.active_timer = timer;
    return s;
  });
}

export async function upsertButton(btn) {
  return updateState((s) => {
    const idx = s.work_buttons.findIndex((b) => b.id === btn.id);
    if (idx >= 0) s.work_buttons[idx] = btn;
    else s.work_buttons.push(btn);
    return s;
  });
}

export async function deleteButton(id) {
  return updateState((s) => {
    s.work_buttons = s.work_buttons.filter((b) => b.id !== id);
    return s;
  });
}

export async function clearAll() {
  return setState(defaultState());
}
