// Core 12 taxonomy — the 12 competencies that make up legal operations work.
// IDs are stable and must not be renumbered.
//
// Note: data field names persisted in chrome.storage and accepted in the
// CSV import format (e.g. `cloc_weights`, `cloc_weights_snapshot`,
// `cloc_top3`) intentionally remain as-is for backward compatibility with
// existing user data and CSV files in the wild. A migration that renames
// them is tracked separately.

export const CORE12_CATEGORIES = [
  {
    id: 1,
    name: "Business Intelligence",
    short: "BI",
    color: "#4f46e5",
    description: "Using data and analytics to inform legal ops decisions — reporting, dashboards, KPIs."
  },
  {
    id: 2,
    name: "Financial Management",
    short: "Finance",
    color: "#059669",
    description: "Legal department budgeting, spend management, matter accruals, and e-billing."
  },
  {
    id: 3,
    name: "Firm & Vendor Management",
    short: "Vendors",
    color: "#d97706",
    description: "Outside counsel and vendor selection, onboarding, performance review, and rate negotiation."
  },
  {
    id: 4,
    name: "Information Governance",
    short: "Info Gov",
    color: "#7c3aed",
    description: "Records, retention, ediscovery, privacy, and data protection policy execution."
  },
  {
    id: 5,
    name: "Knowledge Management",
    short: "KM",
    color: "#0891b2",
    description: "Capturing, organizing, and reusing legal know-how — playbooks, clause libraries, templates."
  },
  {
    id: 6,
    name: "Organization Optimization & Health",
    short: "Org Health",
    color: "#be185d",
    description: "Team structure, roles, engagement, communications, and change management inside the legal function."
  },
  {
    id: 7,
    name: "Practice Operations",
    short: "Practice Ops",
    color: "#dc2626",
    description: "Intake, matter management, workflow design, and the day-to-day execution of legal work."
  },
  {
    id: 8,
    name: "Project/Program Management",
    short: "PM",
    color: "#ea580c",
    description: "Running projects and programs with defined scope, schedule, and success criteria."
  },
  {
    id: 9,
    name: "Service Delivery Models",
    short: "Service Delivery",
    color: "#16a34a",
    description: "How legal work is sourced and delivered — inhouse, outside counsel, ALSPs, automation, self-service."
  },
  {
    id: 10,
    name: "Strategic Planning",
    short: "Strategy",
    color: "#0369a1",
    description: "Aligning legal ops to business goals, roadmap planning, and executive communication."
  },
  {
    id: 11,
    name: "Technology",
    short: "Tech",
    color: "#6366f1",
    description: "Selecting, implementing, and administering legal tech — CLM, e-billing, IP, matter, eDiscovery."
  },
  {
    id: 12,
    name: "Training & Development",
    short: "Training",
    color: "#db2777",
    description: "Upskilling the legal team and educating business stakeholders about legal processes."
  }
];

// Fast lookup by id
export const CORE12_BY_ID = Object.fromEntries(CORE12_CATEGORIES.map(c => [c.id, c]));

export function core12Name(id) {
  return CORE12_BY_ID[id]?.name || `Core 12 #${id}`;
}

export function core12Short(id) {
  return CORE12_BY_ID[id]?.short || `Core 12 #${id}`;
}

export function core12Color(id) {
  return CORE12_BY_ID[id]?.color || "#6b7280";
}

// Format a Core 12 weight blend as a human-readable string for tooltips.
// Example: { 1: 70, 2: 20, 10: 10 } => "BI 70% · Finance 20% · Strategy 10%"
// Sorted descending by weight; zero/missing entries omitted.
export function formatBlend(weights) {
  return Object.entries(weights || {})
    .map(([id, pct]) => [Number(id), Number(pct)])
    .filter(([_, pct]) => pct > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id, pct]) => `${core12Short(id)} ${pct}%`)
    .join(" · ");
}
