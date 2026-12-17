// Settings page.

import {
  getState,
  patchProfile,
  upsertButton,
  setState,
  clearAll,
  defaultState
} from "./lib/storage.js";
import { CORE12_CATEGORIES, core12Name, core12Color } from "./lib/cloc.js";
import { validateWeights } from "./lib/buttons.js";
import { escapeHTML, uuid, nowISO } from "./lib/utils.js";
import { getWorkerConfig, setWorkerConfig, pingWorker } from "./lib/api.js";

// Map each Core 12 hex color to the closest popup CSS color token so a
// new "Add Core 12" button matches the dashboard color scheme out of the
// box. Tokens come from extension/popup.css/.tone-* variants.
const CORE12_COLOR_TOKEN = {
  1:  "indigo",   // BI #4f46e5
  2:  "emerald",  // Finance #059669
  3:  "amber",    // Vendors #d97706
  4:  "violet",   // Info Gov #7c3aed
  5:  "cyan",     // KM #0891b2
  6:  "pink",     // Org Health #be185d
  7:  "rose",     // Practice Ops #dc2626
  8:  "amber",    // PM #ea580c
  9:  "emerald",  // Service Delivery #16a34a
  10: "sky",      // Strategy #0369a1
  11: "indigo",   // Tech #6366f1
  12: "pink",     // Training #db2777
};

const $ = (id) => document.getElementById(id);
const $all = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let state = null;

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
}

async function load() {
  state = await getState();
  renderProfile();
  renderButtons();
  renderWorkerConfig();
}

// --- Worker connection (AI features) ---

async function renderWorkerConfig() {
  const { url, token } = await getWorkerConfig();
  $("worker-url").value = url;
  $("worker-token").value = token;
}

function setWorkerMsg(text, kind) {
  const el = $("worker-msg");
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
  el.style.color = kind === "ok" ? "#15803d" : kind === "err" ? "#b91c1c" : "";
}

function renderProfile() {
  $("profile-name").value = state.profile.display_name || "";
  $("profile-target").value = state.profile.target_job || "";
  $("profile-career-stage").value = state.profile.self_reported_level || "";
  $("profile-industries").value = (state.profile.industries || []).join(", ");
  $("profile-resume").value = state.profile.resume_text || "";
  $("profile-linkedin").value = state.profile.linkedin_text || "";
}

$("save-profile").addEventListener("click", async () => {
  const industries = $("profile-industries").value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  await patchProfile({
    display_name: $("profile-name").value.trim() || null,
    target_job: $("profile-target").value.trim() || null,
    self_reported_level: $("profile-career-stage").value || null,
    industries,
    resume_text: $("profile-resume").value.trim() || null,
    linkedin_text: $("profile-linkedin").value.trim() || null
  });
  state = await getState();
  showToast("Profile saved");
});

// --- Buttons editor ---

function renderButtons() {
  const wrap = $("buttons-editor");
  const buttons = [...(state.work_buttons || [])].sort(
    (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
  );
  if (!buttons.length) {
    wrap.innerHTML = `<div class="muted small">No buttons yet. Click "+ Add button" to create one.</div>`;
    return;
  }
  wrap.innerHTML = buttons.map((b) => {
    const weightPills = Object.entries(b.cloc_weights || {})
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, v]) => {
        const c = CORE12_CATEGORIES.find((x) => x.id === Number(id));
        return c ? `${c.short} ${v}%` : `? ${v}%`;
      }).join(" · ");
    return `
      <div class="be-row ${b.is_archived ? "archived" : ""}" data-id="${escapeHTML(b.id)}">
        <span class="swatch" style="background: var(--${String(b.color_token || "indigo").replace(/[^a-z]/g, "") || "indigo"})"></span>
        <div>
          <div><strong>${escapeHTML(b.label)}</strong>${b.is_archived ? " <span class=\"small muted\">(archived)</span>" : ""}</div>
          <div class="be-meta">${escapeHTML(weightPills)}</div>
        </div>
        <button class="be-edit">Edit</button>
      </div>
    `;
  }).join("");
  $all(".be-edit", wrap).forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.closest(".be-row").dataset.id;
      openButtonEditor(id);
    });
  });
}

$("add-button").addEventListener("click", () => openButtonEditor(null));

// --- Core 12 quick-add: 12 tiles, click one to create a 100%-weight button ---

$("add-core12-button").addEventListener("click", () => openCore12Picker());
$("core12-cancel").addEventListener("click", () => $("core12-modal").classList.remove("open"));

function openCore12Picker() {
  const grid = $("core12-grid");
  grid.innerHTML = CORE12_CATEGORIES.map((c) => `
    <button class="core12-tile" data-core12-id="${c.id}" type="button"
            title="Adds a button weighted 100% to ${escapeHTML(c.name)}">
      <span class="core12-swatch" style="background:${c.color}"></span>
      <div class="core12-tile-body">
        <div class="core12-tile-title">${c.id}. ${escapeHTML(c.name)}</div>
        <div class="core12-tile-desc">${escapeHTML(c.description)}</div>
      </div>
    </button>
  `).join("");
  $all(".core12-tile", grid).forEach((el) => {
    el.addEventListener("click", () => addCore12Button(Number(el.dataset.core12Id)));
  });
  $("core12-modal").classList.add("open");
}

async function addCore12Button(core12Id) {
  const newBtn = {
    id: uuid(),
    label: core12Name(core12Id),
    color_token: CORE12_COLOR_TOKEN[core12Id] || "indigo",
    cloc_weights: { [core12Id]: 100 },
    sort_order: (state.work_buttons?.length || 0),
    is_archived: false,
    created_at: nowISO(),
  };
  await upsertButton(newBtn);
  state = await getState();
  renderButtons();
  $("core12-modal").classList.remove("open");
  showToast(`Added "${newBtn.label}"`);
}

let editingButtonId = null;
function openButtonEditor(id) {
  editingButtonId = id;
  const existing = id ? state.work_buttons.find((b) => b.id === id) : null;
  $("button-modal-title").textContent = existing ? "Edit button" : "Add button";
  $("b-label").value = existing?.label || "";
  $("b-color").value = existing?.color_token || "indigo";
  const weights = existing?.cloc_weights || {};
  $("b-weights").innerHTML = CORE12_CATEGORIES.map((c) => `
    <label>${c.id}. ${escapeHTML(c.name)}</label>
    <input type="number" min="0" max="100" data-core12="${c.id}" value="${weights[c.id] || 0}" />
  `).join("");
  updateSum();
  $all("#b-weights input").forEach((i) => i.addEventListener("input", updateSum));
  $("b-archive").style.display = existing ? "inline-flex" : "none";
  $("button-modal").classList.add("open");
}

function updateSum() {
  let sum = 0;
  $all("#b-weights input").forEach((i) => (sum += Number(i.value) || 0));
  const el = $("b-sum");
  el.querySelector("span").textContent = sum;
  el.classList.toggle("bad", sum !== 100);
  el.classList.toggle("good", sum === 100);
  $("b-save").disabled = sum !== 100;
}

$("b-cancel").addEventListener("click", () => $("button-modal").classList.remove("open"));
$("b-save").addEventListener("click", async () => {
  const label = $("b-label").value.trim();
  if (!label) return showToast("Label required");
  const color = $("b-color").value;
  const weights = {};
  $all("#b-weights input").forEach((i) => {
    const v = Number(i.value) || 0;
    if (v > 0) weights[Number(i.dataset.core12)] = v;
  });
  if (!validateWeights(weights)) return showToast("Weights must sum to 100");
  const existing = editingButtonId ? state.work_buttons.find((b) => b.id === editingButtonId) : null;
  const btn = existing
    ? { ...existing, label, color_token: color, cloc_weights: weights }
    : {
        id: uuid(),
        label,
        color_token: color,
        cloc_weights: weights,
        sort_order: (state.work_buttons?.length || 0),
        is_archived: false,
        created_at: nowISO()
      };
  await upsertButton(btn);
  state = await getState();
  renderButtons();
  $("button-modal").classList.remove("open");
  showToast("Button saved");
});
$("b-archive").addEventListener("click", async () => {
  if (!editingButtonId) return;
  const existing = state.work_buttons.find((b) => b.id === editingButtonId);
  if (!existing) return;
  await upsertButton({ ...existing, is_archived: !existing.is_archived });
  state = await getState();
  renderButtons();
  $("button-modal").classList.remove("open");
});

// --- Data management ---

$("import-btn").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  try {
    const data = JSON.parse(text);
    // Minimal schema validation.
    const valid = data && typeof data === "object" &&
      Array.isArray(data.entries) &&
      Array.isArray(data.work_buttons) &&
      data.schema_version === 1;
    if (!valid) throw new Error("Not a valid Legal Ops Maestro export.");
    // Merge only recognized top-level keys (allowlist) with basic type checks and
    // size caps, instead of spreading the whole parsed file into state. Prevents a
    // crafted import from injecting unexpected fields.
    const base = defaultState();
    const merged = {
      ...base,
      schema_version: 1,
      profile: (data.profile && typeof data.profile === "object") ? { ...base.profile, ...data.profile } : base.profile,
      settings: (data.settings && typeof data.settings === "object") ? { ...base.settings, ...data.settings } : base.settings,
      work_buttons: Array.isArray(data.work_buttons) ? data.work_buttons.slice(0, 500) : base.work_buttons,
      entries: Array.isArray(data.entries) ? data.entries.slice(0, 50000) : base.entries,
      active_timer: (data.active_timer && typeof data.active_timer === "object") ? data.active_timer : null,
      onboarding: (data.onboarding && typeof data.onboarding === "object") ? { ...base.onboarding, ...data.onboarding } : base.onboarding,
    };
    await setState(merged);
    state = await getState();
    renderProfile();
    renderButtons();
    showToast("Imported");
  } catch (err) {
    showToast("Import failed: " + err.message);
  }
  e.target.value = "";
});

$("delete-all").addEventListener("click", () => {
  $("delete-confirm").value = "";
  $("delete-ok").disabled = true;
  $("delete-modal").classList.add("open");
});
$("delete-confirm").addEventListener("input", (e) => {
  $("delete-ok").disabled = e.target.value !== "DELETE";
});
$("delete-cancel").addEventListener("click", () => $("delete-modal").classList.remove("open"));
$("delete-ok").addEventListener("click", async () => {
  await clearAll();
  $("delete-modal").classList.remove("open");
  showToast("All data deleted");
  state = await getState();
  renderProfile();
  renderButtons();
});

$("worker-save")?.addEventListener("click", async () => {
  const url = $("worker-url").value.trim();
  if (!/^https?:\/\/.+/.test(url)) {
    setWorkerMsg("Enter a URL starting with http:// or https://", "err");
    return;
  }
  await setWorkerConfig({ url, token: $("worker-token").value });
  setWorkerMsg("Saved. Click Test connection to check it.", "ok");
});

$("worker-test")?.addEventListener("click", async () => {
  const btn = $("worker-test");
  btn.disabled = true;
  setWorkerMsg("Testing...", "");
  await setWorkerConfig({ url: $("worker-url").value, token: $("worker-token").value });
  const res = await pingWorker();
  setWorkerMsg(res.message, res.ok ? "ok" : "err");
  btn.disabled = false;
});

// options.html#worker scrolls the Worker card into view.
if (location.hash === "#worker") {
  setTimeout(() => $("worker-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}

load();
