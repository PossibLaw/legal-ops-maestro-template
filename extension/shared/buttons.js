// Default work-button templates. Each template is a set of Core 12 weights
// that sums to 100. Labels are user-editable after onboarding.

import { uuid, nowISO } from "./id.js";

// Starter templates grouped by role archetype. Picked during onboarding.
export const BUTTON_TEMPLATES = {
  commercial_contracting: {
    name: "Commercial Contracting",
    description: "Heavy contract review, negotiation, and workflow.",
    buttons: [
      { label: "Contract Review",       color: "indigo", weights: { 7: 60, 5: 20, 11: 20 } },
      { label: "Contract Negotiation",  color: "amber",  weights: { 7: 70, 9: 20, 3: 10 } },
      { label: "Vendor Intake",         color: "emerald",weights: { 3: 70, 7: 20, 2: 10 } },
      { label: "Template / Clause Work",color: "cyan",   weights: { 5: 60, 7: 30, 11: 10 } },
      { label: "Internal Advice",       color: "rose",   weights: { 7: 60, 6: 20, 9: 20 } }
    ]
  },
  legal_department_ops: {
    name: "General Legal Department Ops",
    description: "A balanced mix across the Core 12 for an inhouse legal ops generalist.",
    buttons: [
      { label: "Intake / Triage",       color: "rose",   weights: { 7: 70, 9: 20, 6: 10 } },
      { label: "Matter Management",     color: "indigo", weights: { 7: 60, 8: 30, 11: 10 } },
      { label: "Reporting / Analytics", color: "cyan",   weights: { 1: 70, 2: 20, 10: 10 } },
      { label: "Vendor Management",     color: "amber",  weights: { 3: 70, 2: 20, 9: 10 } },
      { label: "Knowledge Management",  color: "emerald",weights: { 5: 70, 12: 20, 7: 10 } },
      { label: "Systems / Tech",        color: "violet", weights: { 11: 70, 7: 20, 9: 10 } },
      { label: "Training / Enablement", color: "pink",   weights: { 12: 70, 5: 20, 6: 10 } },
      { label: "Strategic Planning",    color: "sky",    weights: { 10: 70, 6: 20, 1: 10 } }
    ]
  },
  contracts_heavy: {
    name: "Contracts-Heavy Role",
    description: "Contract specialist or CLM focus.",
    buttons: [
      { label: "Redlining",              color: "indigo", weights: { 7: 70, 5: 20, 11: 10 } },
      { label: "Clause Library Upkeep",  color: "cyan",   weights: { 5: 80, 11: 20 } },
      { label: "CLM Administration",     color: "violet", weights: { 11: 60, 5: 20, 7: 20 } },
      { label: "Contract Reporting",     color: "amber",  weights: { 1: 70, 11: 20, 2: 10 } },
      { label: "Outside Counsel Handoff",color: "emerald",weights: { 3: 60, 9: 30, 7: 10 } }
    ]
  },
  ops_leader: {
    name: "Ops Leader",
    description: "Legal ops director/manager with strategy, team, and budget focus.",
    buttons: [
      { label: "Roadmap / Strategy",     color: "sky",    weights: { 10: 70, 6: 20, 1: 10 } },
      { label: "Team / Org Health",      color: "rose",   weights: { 6: 70, 12: 20, 10: 10 } },
      { label: "Budget / Spend",         color: "amber",  weights: { 2: 70, 3: 20, 10: 10 } },
      { label: "Vendor Governance",      color: "emerald",weights: { 3: 70, 2: 20, 9: 10 } },
      { label: "Stakeholder Comms",      color: "violet", weights: { 6: 50, 10: 30, 1: 20 } },
      { label: "Program Delivery",       color: "indigo", weights: { 8: 70, 7: 20, 11: 10 } },
      { label: "Data / BI",              color: "cyan",   weights: { 1: 80, 2: 10, 11: 10 } }
    ]
  }
};

export function buildButtonFromTemplate(tpl, sortOrder) {
  const weights = {};
  for (const [id, pct] of Object.entries(tpl.weights)) weights[Number(id)] = pct;
  return {
    id: uuid(),
    label: tpl.label,
    color_token: tpl.color,
    cloc_weights: weights,
    sort_order: sortOrder,
    is_archived: false,
    created_at: nowISO()
  };
}

export function buildButtonsFromTemplate(key) {
  const tpl = BUTTON_TEMPLATES[key];
  if (!tpl) return [];
  return tpl.buttons.map((b, i) => buildButtonFromTemplate(b, i));
}

// Validate that Core 12 weights sum to exactly 100.
export function validateWeights(weights) {
  const sum = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0);
  return Math.round(sum) === 100;
}

// Normalize fractional Core 12 weights (convert to 0..1) for scoring.
export function weightsAsFractions(weights) {
  const out = {};
  for (const [id, pct] of Object.entries(weights || {})) {
    out[Number(id)] = Number(pct) / 100;
  }
  return out;
}
