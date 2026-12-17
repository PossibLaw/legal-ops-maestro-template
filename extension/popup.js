// Popup script. Handles timer + quick-log interactions.

import { getState, patchSettings } from "./lib/storage.js";
import { startTimer, stopTimer, switchTimer, quickLog, elapsedSeconds } from "./lib/timer.js";
import { formatDuration, escapeHTML } from "./lib/utils.js";
import { formatBlend } from "./lib/cloc.js";
import { utcDateString } from "./shared/id.js";
const els = {
  app: document.getElementById("app"),
  activeTimer: document.getElementById("active-timer"),
  activeLabel: document.getElementById("active-label"),
  activeElapsed: document.getElementById("active-elapsed"),
  stopBtn: document.getElementById("stop-btn"),
  noTimer: document.getElementById("no-timer"),
  hintLine: document.getElementById("hint-line"),
  trackedToday: document.getElementById("tracked-today"),
  tdValue: document.getElementById("td-value"),
  tdMeta: document.getElementById("td-meta"),
  buttonsList: document.getElementById("buttons-list"),
  emptyButtons: document.getElementById("empty-buttons"),
  openSettingsEmpty: document.getElementById("open-settings-empty"),
  trackerTip: document.getElementById("tracker-tip"),
  tipSettingsLink: document.getElementById("tip-settings-link"),
  noteSection: document.getElementById("note-section"),
  noteInput: document.getElementById("note-input"),
  modeToggle: document.getElementById("mode-toggle"),
  modeLabel: document.getElementById("mode-label"),
  openDashboard: document.getElementById("open-dashboard"),
  openOptions: document.getElementById("open-options"),
  toast: document.getElementById("toast")
};

let state = null;
let tickInterval = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  setTimeout(() => els.toast.classList.remove("show"), 1800);
}

function openTab(path) {
  chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  window.close();
}

async function load() {
  state = await getState();

  // Route to onboarding if not completed.
  if (!state.onboarding?.completed) {
    openTab("onboarding.html");
    return;
  }

  render();
  startTick();
}

function render() {
  const quick = state.settings.quick_log_mode;
  els.modeLabel.textContent = quick ? "Quick log" : "Timer";

  const activeBtn = state.active_timer;
  if (activeBtn && !quick) {
    els.activeTimer.classList.remove("hidden");
    els.activeLabel.textContent = activeBtn.label_snapshot;
    els.hintLine.textContent = "Click another button to switch. Click the active one to stop.";
    els.noteSection.style.display = "block";
  } else {
    els.activeTimer.classList.add("hidden");
    els.hintLine.textContent = quick
      ? "Quick log: each click records one entry."
      : "Click a work button below to start tracking.";
    els.noteSection.style.display = "none";
  }

  // Tracked today
  renderTrackedToday();

  // Buttons
  els.buttonsList.innerHTML = "";
  const visible = (state.work_buttons || [])
    .filter((b) => !b.is_archived)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

  if (visible.length === 0) {
    els.emptyButtons.classList.remove("hidden");
    els.buttonsList.style.display = "none";
    els.trackerTip.hidden = true;
  } else {
    els.emptyButtons.classList.add("hidden");
    els.buttonsList.style.display = "flex";
    els.trackerTip.hidden = false;
    for (const b of visible) {
      const isActive = activeBtn && activeBtn.button_id === b.id && !quick;
      const el = document.createElement("button");
      el.className = `work-btn tone-${b.color_token || "indigo"}${isActive ? " active" : ""}`;
      el.setAttribute("role", "listitem");
      // Hover tooltip exposes the Core 12 blend so users learn how their work
      // buttons map to the underlying taxonomy. Onboarding step 3 introduces
      // the gesture explicitly.
      const blend = formatBlend(b.cloc_weights);
      if (blend) el.title = `Credits: ${blend}`;
      el.innerHTML = `
        <span class="label">${escapeHTML(b.label)}</span>
        <span class="time">${isActive ? formatDuration(elapsedSeconds(activeBtn)) : ""}</span>
      `;
      el.addEventListener("click", () => handleButtonClick(b));
      els.buttonsList.appendChild(el);
    }
  }
}

async function handleButtonClick(button) {
  console.log("[lom popup] button click", { id: button?.id, label: button?.label, hasState: !!state, quick: state?.settings?.quick_log_mode, hasActive: !!state?.active_timer });
  if (!button || !button.id) {
    console.error("[lom popup] click on invalid button", button);
    showToast("Button data missing — try Settings → reset.");
    return;
  }
  if (!state) {
    console.error("[lom popup] click before state loaded");
    return;
  }
  try {
    const quick = state.settings?.quick_log_mode;
    if (quick) {
      const note = els.noteInput.value.trim() || null;
      await quickLog(button, note);
      els.noteInput.value = "";
      showToast(`Logged: ${button.label}`);
      state = await getState();
      render();
      return;
    }
    const active = state.active_timer;
    if (!active) {
      await startTimer(button);
      showToast(`Started: ${button.label}`);
    } else if (active.button_id === button.id) {
      await stopTimer();
      showToast(`Stopped: ${button.label}`);
    } else {
      await switchTimer(button);
      showToast(`Switched to: ${button.label}`);
    }
    state = await getState();
    render();
    console.log("[lom popup] click handled, active_timer:", state?.active_timer);
  } catch (err) {
    console.error("[lom popup] click handler threw:", err);
    showToast("Couldn't start timer — see DevTools console.");
  }
}

function renderTrackedToday() {
  const entries = state?.entries || [];
  if (!entries.length) {
    els.trackedToday.hidden = true;
    return;
  }
  const todayKey = utcDateString(new Date());
  const todays = entries.filter((e) => e.start_time && utcDateString(e.start_time) === todayKey);
  if (!todays.length) {
    els.trackedToday.hidden = true;
    return;
  }
  const totalSec = todays.reduce((a, e) => a + (Number(e.duration_seconds) || 0), 0);
  const last = todays[todays.length - 1];
  const lastLabel = last?.label_snapshot || "—";
  els.tdValue.textContent = formatDuration(totalSec);
  els.tdMeta.textContent = `${todays.length} ${todays.length === 1 ? "entry" : "entries"} · last: ${lastLabel}`;
  els.trackedToday.hidden = false;
}

function startTick() {
  stopTick();
  tickInterval = setInterval(() => {
    if (state?.active_timer && !state.settings.quick_log_mode) {
      els.activeElapsed.textContent = formatDuration(elapsedSeconds(state.active_timer));
      // Also update the time label on the active button.
      const active = state.active_timer;
      const activeEl = els.buttonsList.querySelector(".work-btn.active .time");
      if (activeEl) activeEl.textContent = formatDuration(elapsedSeconds(active));
    }
  }, 1000);
}
function stopTick() {
  if (tickInterval) clearInterval(tickInterval);
  tickInterval = null;
}

// Event wiring
els.stopBtn.addEventListener("click", async () => {
  await stopTimer();
  showToast("Stopped");
  state = await getState();
  render();
});

els.modeToggle.addEventListener("click", async () => {
  await patchSettings({ quick_log_mode: !state.settings.quick_log_mode });
  state = await getState();
  render();
});

els.openDashboard.addEventListener("click", () => openTab("dashboard.html"));
els.openOptions.addEventListener("click", () => openTab("options.html"));
els.openSettingsEmpty.addEventListener("click", () => openTab("options.html"));
els.tipSettingsLink.addEventListener("click", (e) => {
  e.preventDefault();
  openTab("options.html");
});

// Live-refresh on storage changes from other surfaces
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  if (changes["lom:v1"]) {
    state = await getState();
    render();
  }
});

load();
