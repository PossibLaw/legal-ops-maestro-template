// Dashboard: Core 12 breakdown, badge, entries, exports, AI actions.

import { getState, updateEntry, deleteEntry } from "./lib/storage.js";
import { CORE12_CATEGORIES, core12Name, core12Color, core12Short } from "./lib/cloc.js";
import {
  computeCore12Scores,
  tierFor,
  progressToNextTier,
  overallMasteryTitle,
  aggregate,
  dailyTotals
} from "./lib/scoring.js";
import { selectArchetype, levelFor, resolveLevel } from "./lib/archetype.js";
import { ARCHETYPES } from "./shared/archetype.js";
import {
  renderArchetypeCard,
  renderArchetypeCardToCanvas,
  makeAiPrompt,
} from "./shared/archetype-card.js";
import { patchProfile } from "./lib/storage.js";
import { callAi, getWorkerConfig } from "./lib/api.js";
import { escapeHTML, formatDurationLong, formatHours, utcDateString, nowISO } from "./lib/utils.js";

const $ = (id) => document.getElementById(id);
const $all = (sel, root = document) => Array.from(root.querySelectorAll(sel));

let state = null;
let perCore12Scores = null;
let agg = null;
let archetypeResult = null;
let narrativeOverride = null;

function showToast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 1800);
}

async function load() {
  state = await getState();
  if (!state.onboarding?.completed) {
    chrome.tabs.update({ url: chrome.runtime.getURL("onboarding.html") });
    return;
  }
  compute();
  render();
}

function compute() {
  perCore12Scores = computeCore12Scores(state.entries || []);
  agg = aggregate(state.entries || []);
  archetypeResult = selectArchetype(perCore12Scores, agg);
}

function render() {
  renderBadgeSection();
  renderStats();
  renderWeekly();
  renderCore12Grid();
  renderEntries();
}

function renderBadgeSection() {
  const titleEl = $("archetype-title");
  const subEl = $("archetype-subtitle");
  const levelEl = $("level-chip");
  const evEl = $("evidence-line");
  const narEl = $("narrative-line");
  const masteryEl = $("mastery-chip");

  // Resolve level: self-reported is a floor; tracking can promote, never demote.
  const expertCount = Object.values(perCore12Scores).filter((s) => (s?.score || 0) >= 200).length;
  const trackedLevel = levelFor({
    tracked_days: agg.tracked_days,
    total_hours: agg.total_hours,
    expert_core12_count: expertCount
  });
  const displayLevel = resolveLevel(trackedLevel, state.profile?.self_reported_level);

  if (archetypeResult) {
    // Tracking earned an archetype; level is the higher of self vs tracked.
    titleEl.textContent = archetypeResult.archetype.title;
    subEl.textContent = archetypeResult.archetype.subtitle;
    levelEl.textContent = displayLevel.name;
    evEl.textContent = archetypeResult.evidence;
  } else if (displayLevel) {
    // Self-reported but not yet enough tracked variety for an archetype.
    titleEl.textContent = displayLevel.name;
    subEl.textContent = "Archetype emerges as you log work";
    levelEl.textContent = displayLevel.name;
    evEl.textContent = "Log a few entries across the Core 12 categories to see which archetype fits your patterns.";
  } else {
    // No self-report and no tracking — original Pre-Apprentice path.
    const daysNeeded = Math.max(0, 5 - agg.tracked_days);
    const hoursNeeded = Math.max(0, 10 - agg.total_hours);
    titleEl.textContent = "Unranked";
    subEl.textContent = "No archetype assigned yet";
    levelEl.textContent = "Pre-Apprentice";
    evEl.textContent =
      daysNeeded === 0 && hoursNeeded === 0
        ? "You're at the threshold. Keep going."
        : `Track ${Math.ceil(hoursNeeded)} more hour${hoursNeeded === 1 ? "" : "s"} on ${daysNeeded} more day${daysNeeded === 1 ? "" : "s"} to unlock your first badge.`;
  }

  const mastery = overallMasteryTitle(perCore12Scores);
  if (mastery) {
    masteryEl.hidden = false;
    masteryEl.textContent = mastery.title;
    masteryEl.title = mastery.requirement;
  } else {
    masteryEl.hidden = true;
  }

  if (narrativeOverride) {
    narEl.hidden = false;
    narEl.textContent = `"${narrativeOverride}"`;
  } else {
    narEl.hidden = true;
  }

  drawBadgeRing();
}

function drawBadgeRing() {
  const canvas = $("badge-ring");
  const ctx = canvas.getContext("2d");
  const s = canvas.width;
  ctx.clearRect(0, 0, s, s);
  const cx = s / 2, cy = s / 2, radius = s / 2 - 24;

  ctx.lineWidth = 24;
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  const entries = Object.entries(perCore12Scores).map(([id, s]) => ({ id: Number(id), score: s.score }));
  const total = entries.reduce((a, e) => a + e.score, 0) || 1;
  let angle = -Math.PI / 2;
  for (const e of entries) {
    const frac = e.score / total;
    const sweep = frac * Math.PI * 2;
    if (sweep <= 0) continue;
    ctx.strokeStyle = core12Color(e.id);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, angle, angle + sweep);
    ctx.stroke();
    angle += sweep;
  }

  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 28px -apple-system, Segoe UI, sans-serif";
  ctx.fillText(`${agg.total_hours.toFixed(agg.total_hours >= 10 ? 0 : 1)}h`, cx, cy - 6);
  ctx.font = "400 12px -apple-system, Segoe UI, sans-serif";
  ctx.fillStyle = "#94a3b8";
  ctx.fillText("tracked", cx, cy + 14);
  ctx.textBaseline = "alphabetic";
}

function renderStats() {
  $("stat-hours").textContent = agg.total_hours.toFixed(1);
  $("stat-days").textContent = agg.tracked_days;
  $("stat-entries").textContent = agg.total_entries;

  // This week (Mon-Sun UTC)
  const weekSec = dailyTotals(state.entries, 7).reduce((a, d) => a + d.seconds, 0);
  $("stat-week").textContent = formatDurationLong(weekSec);

  // Today (UTC date match against entry start_time)
  const todayKey = utcDateString(new Date());
  const todaysSec = (state.entries || [])
    .filter((e) => e.start_time && utcDateString(e.start_time) === todayKey)
    .reduce((a, e) => a + (Number(e.duration_seconds) || 0), 0);
  $("stat-today").textContent = formatDurationLong(todaysSec);
}

function renderWeekly() {
  const days = dailyTotals(state.entries, 7);
  const maxSec = Math.max(1, ...days.map((d) => d.seconds));
  const wrap = $("weekly-bars");
  wrap.innerHTML = days.map((d) => {
    const pct = Math.max(2, (d.seconds / maxSec) * 100);
    const label = new Date(d.date + "T00:00:00Z").toLocaleDateString(undefined, { weekday: "short" });
    const hours = (d.seconds / 3600).toFixed(1);
    return `
      <div class="wb">
        <div class="bar-val">${d.seconds ? hours + "h" : ""}</div>
        <div class="bar-col ${d.seconds ? "" : "empty"}" style="height:${pct}%"></div>
        <div class="bar-label">${label}</div>
      </div>
    `;
  }).join("");
}

function renderCore12Grid() {
  const grid = $("core12-grid");
  grid.innerHTML = CORE12_CATEGORIES.map((c) => {
    const s = perCore12Scores[c.id] || { hours: 0, sessions: 0, entries: 0, score: 0 };
    const prog = progressToNextTier(s.score);
    const barPct = prog.pct.toFixed(0);
    const tierName = prog.current.name;
    const nextText = prog.next ? `${Math.max(0, prog.next.min - s.score).toFixed(1)} pts to ${prog.next.name}` : "Max tier";
    return `
      <div class="core12-item" style="border-left-color: ${c.color}">
        <div class="name">${escapeHTML(c.name)}</div>
        <div class="tier ${tierName === "—" ? "none" : ""}">${tierName === "—" ? "Not yet" : tierName}</div>
        <div class="bar" aria-label="Progress"><div style="width:${barPct}%"></div></div>
        <div class="score-line" style="margin-top:8px;">
          <span>${s.hours.toFixed(1)}h · ${s.sessions} session${s.sessions === 1 ? "" : "s"}</span>
          <span>${nextText}</span>
        </div>
      </div>
    `;
  }).join("");
}

function renderEntries() {
  const list = $("entries-list");
  const entries = [...(state.entries || [])]
    .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime())
    .slice(0, 50);

  if (!entries.length) {
    list.innerHTML = `<div class="muted small" style="padding:12px;">No entries yet. Open the popup and click a work button to start.</div>`;
    return;
  }

  list.innerHTML = entries.map((e) => {
    const ts = new Date(e.start_time).toLocaleString(undefined, {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
    });
    const dur = e.duration_seconds > 0 ? formatDurationLong(e.duration_seconds) : "instant";
    const note = e.note ? escapeHTML(e.note) : "";
    return `
      <div class="entry" data-id="${escapeHTML(e.id)}">
        <span class="ts">${ts}</span>
        <span class="lbl">${escapeHTML(e.label_snapshot)} ${note ? `<span class="note">— ${note}</span>` : ""}</span>
        <span class="kind"><span class="src">${e.source === "quick_log" ? "quick log" : "timer"}</span></span>
        <span class="dur">${dur}</span>
        <button class="edit-btn">Edit</button>
      </div>
    `;
  }).join("");

  $all(".entry .edit-btn", list).forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.closest(".entry").dataset.id;
      openEntryEditor(id);
    });
  });
}

// ---- Entry editor ----

let editingId = null;
function openEntryEditor(id) {
  const e = state.entries.find((x) => x.id === id);
  if (!e) return;
  editingId = id;
  $("entry-label").value = e.label_snapshot || "";
  const start = new Date(e.start_time);
  // datetime-local needs local string without Z.
  const pad = (n) => String(n).padStart(2, "0");
  const local = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}`;
  $("entry-start").value = local;
  $("entry-duration").value = Math.round((e.duration_seconds || 0) / 60);
  $("entry-note").value = e.note || "";
  $("entry-modal").classList.add("open");
}

$("entry-cancel").addEventListener("click", () => { $("entry-modal").classList.remove("open"); editingId = null; });
$("entry-save").addEventListener("click", async () => {
  if (!editingId) return;
  const label = $("entry-label").value.trim();
  const startLocal = $("entry-start").value;
  const durationMin = Math.max(0, Number($("entry-duration").value) || 0);
  const note = $("entry-note").value.trim() || null;
  const startISO = startLocal ? new Date(startLocal).toISOString() : null;
  const durationSec = durationMin * 60;
  const endISO = startISO ? new Date(new Date(startISO).getTime() + durationSec * 1000).toISOString() : null;
  await updateEntry(editingId, {
    label_snapshot: label,
    start_time: startISO || undefined,
    end_time: endISO || undefined,
    duration_seconds: durationSec,
    note
  });
  $("entry-modal").classList.remove("open");
  editingId = null;
  state = await getState();
  compute();
  render();
  showToast("Entry updated");
});
$("entry-delete").addEventListener("click", async () => {
  if (!editingId) return;
  if (!confirm("Delete this entry? This cannot be undone.")) return;
  await deleteEntry(editingId);
  $("entry-modal").classList.remove("open");
  editingId = null;
  state = await getState();
  compute();
  render();
  showToast("Entry deleted");
});

// ---- Export ----

$("export-json").addEventListener("click", async () => {
  const data = JSON.stringify(state, null, 2);
  downloadBlob(new Blob([data], { type: "application/json" }), `legal-ops-maestro-${Date.now()}.json`);
});

$("export-csv").addEventListener("click", () => {
  const rows = [
    ["id", "start_time", "end_time", "duration_seconds", "label_snapshot", "source", "note", "cloc_weights_snapshot"]
  ];
  for (const e of state.entries || []) {
    rows.push([
      e.id,
      e.start_time,
      e.end_time || "",
      e.duration_seconds,
      e.label_snapshot,
      e.source,
      e.note || "",
      JSON.stringify(e.cloc_weights_snapshot || {})
    ]);
  }
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  downloadBlob(new Blob([csv], { type: "text/csv" }), `legal-ops-maestro-entries-${Date.now()}.csv`);
});

function csvCell(v) {
  let s = String(v == null ? "" : v);
  // Neutralize spreadsheet formula injection: a leading =, +, -, @, tab, or CR
  // makes Excel/Sheets evaluate the cell as a formula. Prefix with a single quote.
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return '"' + s.replaceAll('"', '""') + '"';
  }
  return s;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

// ---- Consent ----

function showConsent({ payload }) {
  return new Promise((resolve) => {
    const modal = $("consent-modal");
    $("consent-payload").textContent = JSON.stringify(payload, null, 2);
    getWorkerConfig().then(({ url }) => { $("consent-worker-url").textContent = url; });
    modal.classList.add("open");
    const onCancel = () => { cleanup(); resolve(false); };
    const onSend = () => { cleanup(); resolve(true); };
    function cleanup() {
      modal.classList.remove("open");
      $("consent-cancel").removeEventListener("click", onCancel);
      $("consent-send").removeEventListener("click", onSend);
    }
    $("consent-cancel").addEventListener("click", onCancel);
    $("consent-send").addEventListener("click", onSend);
  });
}

// ---- AI: archetype narrative ----

$("ai-narrative-btn").addEventListener("click", async () => {
  if (!archetypeResult) return showToast("Unlock a badge first");
  const top3 = Object.entries(perCore12Scores)
    .map(([id, s]) => ({ id: Number(id), score: s.score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => core12Name(c.id));
  const inputs = {
    archetype_title: archetypeResult.archetype.title,
    archetype_subtitle: archetypeResult.archetype.subtitle,
    cloc_top3: top3
  };
  const ok = await showConsent({ payload: inputs });
  if (!ok) return;
  const btn = $("ai-narrative-btn");
  btn.disabled = true; const orig = btn.textContent; btn.textContent = "Generating…";
  try {
    const result = await callAi("archetype-narrative", inputs);
    if (!result || !result.content) {
      openResultsModal("AI unavailable",
        `<p class="muted">The model returned an empty answer. Try again in a moment.</p>`);
      return;
    }
    narrativeOverride = result.content.trim();
    render();
    showToast("Flavor line added");
  } catch (e) {
    openResultsModal("AI error", `<p>${escapeHTML(e.message || String(e))}</p>`);
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
});

// ---- AI inputs helper (the three longer features share most of the input shape) ----

function aiInputs() {
  const top3 = Object.entries(perCore12Scores)
    .map(([id, s]) => ({ id: Number(id), score: s.score, hours: s.hours || 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const totalHours = Object.values(perCore12Scores).reduce((sum, s) => sum + (s.hours || 0), 0);
  const trackedDays = new Set(
    (state.entries || []).map((e) => (e.start_at || "").slice(0, 10)).filter(Boolean)
  ).size;
  return {
    role: state.profile.target_job || "Legal Operations Specialist",
    cloc_top3: top3,
    totalHours: Math.round(totalHours * 10) / 10,
    trackedDays,
  };
}

// ---- AI: Generate narrative (annual-review) ----

$("ai-review-btn").addEventListener("click", async () => {
  if (!archetypeResult) {
    openResultsModal("Unlock a badge first",
      `<p class="muted">Track work until your first badge unlocks, then these outputs become available.</p>`);
    return;
  }
  const base = aiInputs();
  const inputs = {
    role: base.role,
    cloc_top3: base.cloc_top3.map((c) => ({ name: core12Name(c.id), hours: Math.round(c.hours * 10) / 10, score: Math.round(c.score * 10) / 10 })),
    archetype_title: archetypeResult.archetype.title,
    level_name: archetypeResult.level?.name || "Apprentice",
    tracked_days: base.trackedDays,
    total_hours: base.totalHours,
    resume_text: (state.profile?.resume_text || "").trim(),
    linkedin_text: (state.profile?.linkedin_text || "").trim(),
  };
  const ok = await showConsent({ payload: inputs });
  if (!ok) return;
  const btn = $("ai-review-btn");
  btn.disabled = true; const orig = btn.textContent; btn.textContent = "Generating…";
  try {
    const result = await callAi("annual-review", inputs);
    if (!result) return;
    if (!result.content) {
      openResultsModal("AI unavailable",
        `<p class="muted">The model returned an empty answer. Try again in a moment.</p>`);
      return;
    }
    const text = String(result.content).trim();
    const html = `<div style="white-space: pre-wrap; font-size: 14px;">${escapeHTML(text)}</div>`;
    openResultsModal("Show Your Work Pack", html, text);
  } catch (e) {
    openResultsModal("AI error", `<p>${escapeHTML(e.message || String(e))}</p>`);
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
});

// ---- AI: Generate bullets (resume-bullets) ----

$("ai-resume-btn").addEventListener("click", async () => {
  if (!archetypeResult) {
    openResultsModal("Unlock a badge first",
      `<p class="muted">Track work until your first badge unlocks, then resume bullets become available.</p>`);
    return;
  }
  const base = aiInputs();
  const inputs = {
    role: base.role,
    cloc_top3: base.cloc_top3.map((c) => core12Name(c.id)),
    archetype_title: archetypeResult.archetype.title,
    level_name: archetypeResult.level?.name || "Apprentice",
    tracked_days: base.trackedDays,
    total_hours: base.totalHours,
    highlights: [],
    resume_text: (state.profile?.resume_text || "").trim(),
    linkedin_text: (state.profile?.linkedin_text || "").trim(),
  };
  const ok = await showConsent({ payload: inputs });
  if (!ok) return;
  const btn = $("ai-resume-btn");
  btn.disabled = true; const orig = btn.textContent; btn.textContent = "Generating…";
  try {
    const result = await callAi("resume-bullets", inputs);
    if (!result) return;
    if (!result.content) {
      openResultsModal("AI unavailable",
        `<p class="muted">The model returned an empty answer. Try again in a moment.</p>`);
      return;
    }
    const bullets = result.content.split("\n").map((l) => l.trim()).filter(Boolean);
    const list = `<ul class="bullet-list">${bullets.map((b) => `<li>${escapeHTML(b)}</li>`).join("")}</ul>`;
    openResultsModal("Resume bullets", list, bullets.map((b) => "• " + b).join("\n"));
  } catch (e) {
    openResultsModal("AI error", `<p>${escapeHTML(e.message || String(e))}</p>`);
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
});

// ---- AI: Generate insights (work-insights) ----

$("ai-insights-btn").addEventListener("click", async () => {
  if (!archetypeResult) {
    openResultsModal("Unlock a badge first",
      `<p class="muted">Insights need an unlocked archetype. Track 10 hours across 5 days.</p>`);
    return;
  }
  const base = aiInputs();
  const inputs = {
    role: base.role,
    cloc_top3: base.cloc_top3.map((c) => ({ name: core12Name(c.id), hours: Math.round(c.hours * 10) / 10, score: Math.round(c.score * 10) / 10 })),
    archetype_title: archetypeResult.archetype.title,
    level_name: archetypeResult.level?.name || "Apprentice",
    tracked_days: base.trackedDays,
    total_hours: base.totalHours,
    resume_text: (state.profile?.resume_text || "").trim(),
    linkedin_text: (state.profile?.linkedin_text || "").trim(),
  };
  const ok = await showConsent({ payload: inputs });
  if (!ok) return;
  const btn = $("ai-insights-btn");
  btn.disabled = true; const orig = btn.textContent; btn.textContent = "Generating…";
  try {
    const result = await callAi("work-insights", inputs);
    if (!result) return;
    if (!result.content) {
      openResultsModal("AI unavailable",
        `<p class="muted">The model returned an empty answer. Try again in a moment.</p>`);
      return;
    }
    const text = String(result.content).trim();
    const html = `<div style="white-space: pre-wrap; font-size: 14px;">${escapeHTML(text)}</div>`;
    openResultsModal("Insights into your impact", html, text);
  } catch (e) {
    openResultsModal("AI error", `<p>${escapeHTML(e.message || String(e))}</p>`);
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
});

function openResultsModal(title, html, copyText) {
  $("results-title").textContent = title;
  $("results-body").innerHTML = html;
  $("results-modal").classList.add("open");
  $("results-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(copyText || $("results-body").innerText);
      showToast("Copied");
    } catch {
      showToast("Copy failed — select and copy manually.");
    }
  };
}
$("results-close").addEventListener("click", () => $("results-modal").classList.remove("open"));

// ---- Export badge PNG (generated card + name + AI prompt tab) ----

let shareCurrentName = "";
let shareSelectedArchetype = null; // ARCHETYPES entry — defaults to tracked but user can override

$("share-badge").addEventListener("click", () => {
  if (!archetypeResult) {
    showToast("Unlock a badge first.");
    return;
  }
  openShareModal();
});

function openShareModal() {
  shareSelectedArchetype = archetypeResult?.archetype || null;
  if (!shareSelectedArchetype?.slug) {
    showToast("Unknown archetype slug.");
    return;
  }
  shareCurrentName = (state.profile?.display_name || "").trim();

  $("share-name").value = shareCurrentName;
  buildArchetypeSelect();
  setShareTab("card");
  $("share-modal").classList.add("open");
  refreshSharePreview();
  if (!shareCurrentName) $("share-name").focus();
}

function buildArchetypeSelect() {
  const sel = $("share-archetype");
  sel.innerHTML = "";
  for (const a of ARCHETYPES) {
    const opt = document.createElement("option");
    opt.value = a.key;
    opt.textContent = a.title;
    if (a.key === shareSelectedArchetype.key) opt.selected = true;
    sel.appendChild(opt);
  }
  const trackedTitle = archetypeResult?.archetype?.title;
  $("share-archetype-hint").innerHTML = trackedTitle
    ? `Tracked from your work: <strong>${escapeHTML(trackedTitle)}</strong>. Override if you want to share a different one.`
    : "Override if the auto-pick doesn't fit.";
}

$("share-archetype").addEventListener("change", (e) => {
  const key = String(e.target.value);
  const next = ARCHETYPES.find((a) => a.key === key);
  if (!next?.slug) return;
  shareSelectedArchetype = next;
  refreshSharePreview();
});

$("share-name").addEventListener("input", (e) => {
  shareCurrentName = String(e.target.value || "").trim();
  refreshSharePreview();
});
$("share-name").addEventListener("change", async (e) => {
  const name = String(e.target.value || "").trim();
  if (name) {
    await patchProfile({ display_name: name });
    if (state.profile) state.profile.display_name = name;
  }
});

async function refreshSharePreview() {
  if (!shareSelectedArchetype) return;
  const canvas = $("share-preview");
  try {
    await renderArchetypeCardToCanvas({
      canvas,
      archetypeTitle: shareSelectedArchetype.title,
      archetypeSubtitle: shareSelectedArchetype.subtitle,
      displayName: shareCurrentName,
    });
  } catch {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#132c49";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("Preview unavailable", canvas.width / 2, canvas.height / 2);
  }
}

$("share-cancel").addEventListener("click", () => $("share-modal").classList.remove("open"));
$("ai-tab-close").addEventListener("click", () => $("share-modal").classList.remove("open"));

$("share-download").addEventListener("click", async () => {
  if (!shareSelectedArchetype) return;
  const name = $("share-name").value.trim();
  if (!name) { $("share-name").focus(); return; }
  if (name !== state.profile?.display_name) {
    await patchProfile({ display_name: name });
    if (state.profile) state.profile.display_name = name;
  }
  const slug = shareSelectedArchetype.slug;
  try {
    const blob = await renderArchetypeCard({
      archetypeTitle: shareSelectedArchetype.title,
      archetypeSubtitle: shareSelectedArchetype.subtitle,
      displayName: name,
    });
    downloadBlob(blob, `lom-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${slug}.png`);
    showToast("Badge exported");
  } catch (e) {
    showToast("Export failed: " + (e.message || e));
  }
});

function setShareTab(name) {
  $all("#share-modal .share-tab").forEach((t) => {
    const on = t.dataset.tab === name;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", on ? "true" : "false");
  });
  $all("#share-modal .share-tab-panel").forEach((p) => {
    p.hidden = p.dataset.panel !== name;
  });
  if (name === "ai" && shareSelectedArchetype) {
    $("ai-prompt").value = makeAiPrompt({
      archetypeTitle: shareSelectedArchetype.title,
      archetypeSubtitle: shareSelectedArchetype.subtitle,
      displayName: $("share-name").value.trim() || state.profile?.display_name || "",
    });
  }
}
$all("#share-modal .share-tab").forEach((t) => {
  t.addEventListener("click", () => setShareTab(t.dataset.tab));
});
$("ai-prompt-copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("ai-prompt").value);
    const btn = $("ai-prompt-copy");
    const prev = btn.textContent;
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = prev; }, 1200);
  } catch {
    $("ai-prompt").select();
  }
});

// Live refresh
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  if (changes["lom:v1"]) {
    state = await getState();
    compute();
    render();
  }
});

load();
