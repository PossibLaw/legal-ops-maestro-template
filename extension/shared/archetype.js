// Character archetype catalog and selection algorithm.
// Archetype catalog and selection: the archetype whose primary categories score highest.

import { CORE12_BY_ID, core12Name } from "./cloc.js";

export const ARCHETYPES = [
  {
    key: "keeper_of_the_redlines",
    slug: "keeper-of-redlines",
    title: "Keeper of the Redlines",
    subtitle: "Contract Operations Specialist",
    primary_core12: [7, 9],           // Practice Ops, Service Delivery
    description: "Lives in the margin comments. Redlines, negotiates, and keeps contract workflow moving."
  },
  {
    key: "workflow_weaver",
    slug: "workflow-weaver",
    title: "Workflow Weaver",
    subtitle: "Process Optimization Specialist",
    primary_core12: [6, 7],           // Org Health, Practice Ops
    description: "Weaves the threads of process. Tightens the loops the rest of legal ops runs through."
  },
  {
    key: "vendor_wrangler",
    slug: "vendor-wrangler",
    title: "Vendor Wrangler",
    subtitle: "Vendor & Outside Counsel Management Operator",
    primary_core12: [3, 2],           // Firm & Vendor Mgmt, Finance
    description: "Ropes in outside counsel, runs billing audits, and keeps the panel honest."
  },
  {
    key: "ticket_tactician",
    slug: "ticket-tactician",
    title: "Ticket Tactician",
    subtitle: "Legal Intake & Triage Specialist",
    primary_core12: [7, 9],           // Practice Ops, Service Delivery
    description: "Routes the flood. Builds the intake form nobody else wanted to own."
  },
  {
    key: "spreadsheet_sorcerer",
    slug: "spreadsheet-sorcerer",
    title: "Spreadsheet Sorcerer",
    subtitle: "Legal Ops Analytics Practitioner",
    primary_core12: [1, 2],           // BI, Finance
    description: "Turns messy data into dashboards the GC actually reads."
  },
  {
    key: "clause_cartographer",
    slug: "clause-cartographer",
    title: "Clause Cartographer",
    subtitle: "Contract Lifecycle Specialist",
    primary_core12: [5, 7],           // KM, Practice Ops
    description: "Maps every clause in the library. Knows what 'standard' really means here."
  },
  {
    key: "escalation_bard",
    slug: "escalation-bard",
    title: "Escalation Bard",
    subtitle: "Cross-Functional Stakeholder Partner",
    primary_core12: [10, 6],          // Strategy, Org Health
    description: "Sings the truth up the chain. Gets procurement, finance, and legal in the same room."
  },
  {
    key: "chaos_tamer",
    slug: "chaos-tamer",
    title: "Chaos Tamer",
    subtitle: "Rapid Response Legal Ops Partner",
    primary_core12: [],                // special: breadth-based
    description: "Does a bit of everything, every day. The one people call when it's already on fire."
  },
  {
    key: "knowledge_hoarder",
    slug: "knowledge-hoarder",
    title: "Knowledge Hoarder",
    subtitle: "Knowledge Management Practitioner",
    primary_core12: [5, 12],          // KM, Training
    description: "Writes the playbook, maintains the wiki, trains the new hires, and still remembers that one edge case."
  },
  {
    key: "automation_alchemist",
    slug: "automation-alchemist",
    title: "Automation Alchemist",
    subtitle: "Legal Ops Systems & Automation Builder",
    primary_core12: [11, 7],          // Tech, Practice Ops
    description: "Makes robots do the boring parts. Lives in CLM admin consoles and workflow builders."
  }
];

export const LEVELS = [
  { key: "apprentice", name: "Apprentice", min_days: 5,   min_hours: 10,  min_expert_core12: 0 },
  { key: "operator",  name: "Operator",  min_days: 20,  min_hours: 40,  min_expert_core12: 0 },
  { key: "virtuoso",  name: "Virtuoso",  min_days: 60,  min_hours: 120, min_expert_core12: 0 },
  { key: "architect", name: "Architect", min_days: 120, min_hours: 240, min_expert_core12: 3 }
];

const LEVEL_KEYS = LEVELS.map((L) => L.key);

export function levelFor({ tracked_days, total_hours, expert_core12_count }) {
  let out = null;
  for (const L of LEVELS) {
    if (
      tracked_days >= L.min_days &&
      total_hours >= L.min_hours &&
      expert_core12_count >= L.min_expert_core12
    ) {
      out = L;
    }
  }
  return out;
}

export function levelByKey(key) {
  return LEVELS.find((L) => L.key === key) || null;
}

// Resolve the level to display: self-report is a floor, tracking can promote.
// Never demotes below self-reported. Returns null if neither is set.
export function resolveLevel(trackedLevel, selfReportedKey) {
  const selfLevel = selfReportedKey ? levelByKey(selfReportedKey) : null;
  if (!trackedLevel) return selfLevel;
  if (!selfLevel) return trackedLevel;
  const tIdx = LEVEL_KEYS.indexOf(trackedLevel.key);
  const sIdx = LEVEL_KEYS.indexOf(selfLevel.key);
  return tIdx >= sIdx ? trackedLevel : selfLevel;
}

export function nextLevel(currentLevelKey) {
  const idx = LEVELS.findIndex((L) => L.key === currentLevelKey);
  return idx >= 0 && idx < LEVELS.length - 1 ? LEVELS[idx + 1] : null;
}

// Select archetype deterministically from per-Core 12 scores and aggregate stats.
// Returns { archetype, level, evidence, breakdown } or null if under Apprentice.
export function selectArchetype(perCore12Scores, aggStats) {
  const { tracked_days, total_hours } = aggStats;
  const expertCount = Object.values(perCore12Scores).filter((s) => (s?.score || 0) >= 200).length;
  const level = levelFor({
    tracked_days,
    total_hours,
    expert_core12_count: expertCount
  });
  if (!level) return null;

  // Breadth check: categories with Apprentice+ activity (score >= 10).
  const apprenticeCount = Object.values(perCore12Scores).filter((s) => (s?.score || 0) >= 10).length;

  // Fit per archetype = sum of scores across its primary_core12 categories.
  const fits = ARCHETYPES.filter((a) => a.key !== "chaos_tamer").map((a) => {
    const fit = a.primary_core12.reduce((acc, cid) => acc + (perCore12Scores[cid]?.score || 0), 0);
    return { archetype: a, fit };
  });
  fits.sort((a, b) => b.fit - a.fit);
  const top = fits[0];
  const runner = fits[1] || { fit: 0 };

  // Chaos Tamer special rule: breadth-driven and no dominant archetype.
  let chosen;
  if (apprenticeCount >= 6 && top.fit < runner.fit * 1.5) {
    chosen = ARCHETYPES.find((a) => a.key === "chaos_tamer");
  } else {
    chosen = top.archetype;
  }

  // Top 3 categories by score for the evidence line.
  const topCategories = Object.entries(perCore12Scores)
    .map(([id, s]) => ({ id: Number(id), score: s.score, hours: s.hours }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const evidence = buildEvidenceLine({
    total_hours,
    tracked_days,
    topCategories
  });

  return {
    archetype: chosen,
    level,
    evidence,
    breakdown: {
      fits,
      apprenticeCount,
      expertCount
    }
  };
}

export function buildEvidenceLine({ total_hours, tracked_days, topCategories }) {
  const names = topCategories
    .filter((c) => c.score > 0)
    .map((c) => core12Name(c.id));
  const namePart = names.length
    ? names.slice(0, 3).join(", ")
    : "logged work";
  const hoursStr = total_hours.toFixed(total_hours >= 10 ? 0 : 1);
  return `Based on ${hoursStr}h tracked across ${namePart} over ${tracked_days} day${tracked_days === 1 ? "" : "s"}.`;
}
