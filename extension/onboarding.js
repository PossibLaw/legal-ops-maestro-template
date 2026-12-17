// Onboarding flow.

import { getState, patchProfile, updateState } from "./lib/storage.js";
import { CORE12_CATEGORIES } from "./lib/cloc.js";
import { BUTTON_TEMPLATES, buildButtonFromTemplate, buildButtonsFromTemplate } from "./lib/buttons.js";
import { escapeHTML, nowISO } from "./lib/utils.js";
import { callAi, getWorkerConfig } from "./lib/api.js";

let step = 1;
let selectedIndustries = new Set();
let selectedCareerStage = null;  // "apprentice" | "operator" | "virtuoso" | "architect"
let selectedTemplate = "legal_department_ops";
let previewButtons = [];

const steps = [1, 2, 3, 4];

function $(id) { return document.getElementById(id); }
function $all(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

function showStep(n) {
  step = n;
  $all(".step").forEach((el) => {
    const s = Number(el.dataset.step);
    el.hidden = s !== n;
  });
  $all(".step-progress .dot").forEach((d) => {
    const s = Number(d.dataset.step);
    d.classList.toggle("active", s === n);
    d.classList.toggle("done", s < n);
  });
  window.scrollTo(0, 0);
}

function renderCore12Preview() {
  const wrap = $("core12-preview");
  wrap.innerHTML = CORE12_CATEGORIES.map((c) => `
    <div class="core12-pill" style="border-left-color: ${c.color}">
      <div class="core12-name">${escapeHTML(c.name)}</div>
      <div class="core12-desc">${escapeHTML(c.description)}</div>
    </div>
  `).join("");
}

function renderChips(containerId, selectedSet) {
  $all("#" + containerId + " .chip-opt").forEach((b) => {
    const val = b.dataset.val;
    b.classList.toggle("on", selectedSet.has(val));
    b.onclick = () => {
      if (selectedSet.has(val)) selectedSet.delete(val);
      else selectedSet.add(val);
      b.classList.toggle("on");
    };
  });
}

// Single-select variant for the career-stage chips.
function renderCareerChips() {
  $all("#career-chips .chip-opt").forEach((b) => {
    const val = b.dataset.val;
    b.classList.toggle("on", selectedCareerStage === val);
    b.onclick = () => {
      selectedCareerStage = (selectedCareerStage === val) ? null : val;
      renderCareerChips();
    };
  });
}

function renderTemplates() {
  const grid = $("template-grid");
  grid.innerHTML = Object.entries(BUTTON_TEMPLATES).map(([key, tpl]) => `
    <div class="template ${key === selectedTemplate ? "selected" : ""}" data-key="${key}">
      <div class="tpl-name">${escapeHTML(tpl.name)}</div>
      <div class="tpl-desc">${escapeHTML(tpl.description)}</div>
      <div class="tpl-count">${tpl.buttons.length} starter buttons</div>
    </div>
  `).join("");
  $all(".template", grid).forEach((el) => {
    el.addEventListener("click", () => {
      selectedTemplate = el.dataset.key;
      previewButtons = buildButtonsFromTemplate(selectedTemplate);
      renderTemplates();
      renderPreview();
    });
  });
}

function renderPreview() {
  const wrap = $("preview-buttons");
  if (!previewButtons.length) {
    wrap.innerHTML = `<span class="muted small">Pick a template or generate with AI.</span>`;
    return;
  }
  wrap.innerHTML = previewButtons.map((b) => `
    <div class="pb tone-${b.color_token}">${escapeHTML(b.label)}</div>
  `).join("");
}

function setupTabs() {
  $all(".tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      $all(".tabs .tab").forEach((x) => x.classList.remove("active"));
      t.classList.add("active");
      const target = t.dataset.tab;
      $all(".tab-panel").forEach((p) => {
        p.classList.toggle("hidden", p.dataset.panel !== target);
      });
    });
  });
}

// ---- AI generation of buttons (your Worker -> Workers AI) ----

async function requestAIButtons() {
  const state = await getState();
  const aiResult = $("ai-result");

  const industries = Array.from(selectedIndustries);
  const targetJob = state.profile.target_job || "";

  if (!industries.length && !targetJob) {
    aiResult.classList.remove("hidden");
    aiResult.textContent = "Add at least one industry or a target job in step 2 to personalize buttons.";
    return;
  }

  const inputs = { industries, target_job: targetJob };
  const confirmed = await showConsent({ payload: inputs });
  if (!confirmed) return;

  aiResult.classList.remove("hidden");
  aiResult.textContent = "Generating…";

  try {
    const result = await callAi("personalized-buttons", inputs);
    // Worker returns { ok, content: "<JSON string>", model, ... } — buttons live inside content.
    let parsed = null;
    try { parsed = result?.content ? JSON.parse(result.content) : null; } catch {}
    if (!parsed || !Array.isArray(parsed.buttons)) {
      aiResult.textContent = "Couldn't generate buttons right now. Pick a template or try again.";
      return;
    }
    const built = [];
    parsed.buttons.forEach((b, i) => {
      const weights = {};
      let sum = 0;
      for (const [k, v] of Object.entries(b.cloc_weights || {})) {
        const id = Number(k);
        const pct = Math.round(Number(v));
        if (id >= 1 && id <= 12 && pct > 0) {
          weights[id] = pct;
          sum += pct;
        }
      }
      if (sum === 0) return;
      // Normalize to 100.
      if (sum !== 100) {
        const scale = 100 / sum;
        let running = 0;
        const ids = Object.keys(weights);
        ids.forEach((id, idx) => {
          if (idx === ids.length - 1) weights[id] = 100 - running;
          else {
            weights[id] = Math.round(weights[id] * scale);
            running += weights[id];
          }
        });
      }
      built.push(buildButtonFromTemplate(
        { label: String(b.label || "Untitled").slice(0, 60),
          color: ["indigo","amber","emerald","rose","cyan","violet","pink","sky"].includes(b.color) ? b.color : "indigo",
          weights },
        i
      ));
    });
    if (built.length === 0) {
      aiResult.textContent = "AI returned no valid buttons. Try again or pick a template.";
      return;
    }
    previewButtons = built;
    renderPreview();
    aiResult.textContent = `Generated ${built.length} buttons. Scroll down to see them in the preview.`;
  } catch (e) {
    aiResult.textContent = "Error calling AI: " + (e.message || String(e));
  }
}

// ---- Consent modal ----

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

// ---- Navigation ----

async function commitAndNext() {
  if (step === 2) {
    const displayName = $("display-name").value.trim() || null;
    const targetJob = $("target-job").value.trim() || null;
    await patchProfile({
      display_name: displayName,
      target_job: targetJob,
      industries: Array.from(selectedIndustries),
      self_reported_level: selectedCareerStage
    });
  }
  if (step === 3) {
    // Save preview buttons to state.
    if (!previewButtons.length) {
      previewButtons = buildButtonsFromTemplate(selectedTemplate);
    }
    await updateState((s) => {
      s.work_buttons = previewButtons;
      return s;
    });
  }
  if (step === 4) {
    await updateState((s) => {
      s.onboarding = { completed: true, completed_at: nowISO() };
      return s;
    });
    // Close onboarding tab and open dashboard.
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
    window.close?.();
    return;
  }
  showStep(step + 1);
}

async function init() {
  renderCore12Preview();
  renderChips("industry-chips", selectedIndustries);
  renderCareerChips();
  previewButtons = buildButtonsFromTemplate(selectedTemplate);
  renderTemplates();
  renderPreview();
  setupTabs();

  // Wire prev/next buttons
  $all("[data-next]").forEach((b) => b.addEventListener("click", commitAndNext));
  $all("[data-prev]").forEach((b) => b.addEventListener("click", () => showStep(Math.max(1, step - 1))));
  $("finish")?.addEventListener("click", commitAndNext);

  $("ai-generate").addEventListener("click", requestAIButtons);

  // Pre-fill if user returns.
  const s = await getState();
  if (s.profile.display_name) $("display-name").value = s.profile.display_name;
  if (s.profile.target_job) $("target-job").value = s.profile.target_job;
  (s.profile.industries || []).forEach((v) => selectedIndustries.add(v));
  selectedCareerStage = s.profile.self_reported_level || null;
  renderChips("industry-chips", selectedIndustries);
  renderCareerChips();

  showStep(1);
}

init();
