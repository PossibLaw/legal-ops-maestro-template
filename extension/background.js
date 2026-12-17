// Service worker. Keeps the timer state consistent and opens onboarding on install.

import { getState, updateState } from "./lib/storage.js";

const KEEPALIVE_ALARM = "lom-keepalive";

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    // Open onboarding in a full tab on first install.
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
  // Periodic alarm to keep service worker alive for long-running timers.
  chrome.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM) {
    // Touching storage keeps the worker responsive.
    chrome.storage.local.get(null, () => {});
  }
});

// Detect long-running forgotten timers and flag them (soft warning via badge).
async function refreshBadge() {
  const s = await getState();
  if (s.active_timer) {
    const startMs = new Date(s.active_timer.start_time).getTime();
    const hours = (Date.now() - startMs) / 3600000;
    if (hours >= 12) {
      chrome.action.setBadgeText({ text: "!" });
      chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
    } else {
      chrome.action.setBadgeText({ text: "●" });
      chrome.action.setBadgeBackgroundColor({ color: "#059669" });
    }
  } else {
    chrome.action.setBadgeText({ text: "" });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === KEEPALIVE_ALARM) refreshBadge();
});

chrome.runtime.onStartup.addListener(() => {
  refreshBadge();
});

// Listen for storage changes and update badge.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes["lom:v1"]) refreshBadge();
});
