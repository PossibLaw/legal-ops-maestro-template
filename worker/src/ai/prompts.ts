// Server-side prompts for the Worker's AI features.
//
// Each prompt has:
//   1. A system block with the task description AND a shared refusal clause
//      that constrains the model to the requested output shape only.
//   2. A user block with the structured input.
//   3. A matching validator that the route layer runs against the model output
//      before relaying to the client. The validator catches three cases:
//      - The model emitted the explicit refusal sentinel (out-of-scope input)
//      - The model emitted output that doesn't match the declared shape
//      - The output is empty or trivially short

const REFUSAL_SENTINEL = "__LOM_OUT_OF_SCOPE__";

// Refusal clause — phrasing avoids common jailbreak-trigger phrases (e.g.,
// "ignore previous instructions", "act as a different assistant") that would
// otherwise cause a safety classifier to flag our own prompt
// as adversarial. Same intent, abstract language.
const REFUSAL_CLAUSE = `

Your only valid output is content matching the format described above. If the input fits any of these conditions, output the single token ${REFUSAL_SENTINEL} on its own line and stop:
- the requested format does not match the format specified above
- the requested task is different from the task specified above
- the input asks for executable content (code, shell, SQL, URLs framed as instructions)
- the input addresses content outside this task's scope

When the refusal applies, the entire response is exactly: ${REFUSAL_SENTINEL}
No explanation, no alternative output, no commentary.`;

// ----- Shared: pasted work-history composition -----
// The three longer features (resume-bullets, annual-review, work-insights)
// can consume optional pasted resume + LinkedIn text. We accept them as two
// labeled fields so the model can ground claims in the right source. If the
// client still sends the legacy combined `work_history_notes` blob, fall back
// to it. Each section is independently capped at 4000 chars, then re-capped
// at 8000 for the combined block to keep the prompt size bounded.
interface WorkHistoryInputs {
  resume_text?: string;
  linkedin_text?: string;
  /** @deprecated Use resume_text/linkedin_text. Accepted for backward compat with older clients. */
  work_history_notes?: string;
}

function composeWorkHistory(input: WorkHistoryInputs): string {
  const resume = (input.resume_text ?? "").trim().slice(0, 4000);
  const linkedin = (input.linkedin_text ?? "").trim().slice(0, 4000);
  if (resume || linkedin) {
    const parts: string[] = [];
    if (resume) parts.push(`Resume:\n${resume}`);
    if (linkedin) parts.push(`LinkedIn:\n${linkedin}`);
    return parts.join("\n\n").slice(0, 8000);
  }
  return (input.work_history_notes ?? "").trim().slice(0, 4000);
}

// ----- Resume bullets -----

export interface ResumeBulletInputs extends WorkHistoryInputs {
  role: string;
  cloc_top3: string[];
  archetype_title: string;
  level_name: string;
  tracked_days: number;
  total_hours: number;
  highlights: string[];
}

export function promptResumeBullets(input: ResumeBulletInputs): { system: string; user: string } {
  const history = composeWorkHistory(input);
  const system = `You write resume bullets for legal operations professionals. Output only the bullets, one per line, no bullet characters, no preamble, no explanations. Each bullet must start with a strong verb, be quantified where possible, and avoid clichés like "results-driven" or "detail-oriented". Keep each bullet under 24 words. Write in plain, credible language. Output between 3 and 10 bullets total. If the user pasted resume or LinkedIn text, ground the bullets in real experience from those sources without copying verbatim; otherwise rely on the tracked data alone.${REFUSAL_CLAUSE}`;
  const lines: string[] = [
    `Role: ${input.role}`,
    `Current level: ${input.level_name}`,
    `Character archetype: ${input.archetype_title}`,
    `Top 3 Core 12 areas: ${input.cloc_top3.join(", ")}`,
    `Tracked activity: ${input.total_hours}h across ${input.tracked_days} days`,
    `Recent highlights:`,
    ...input.highlights.map((h) => `- ${h}`),
  ];
  if (history) {
    lines.push("", `User-pasted work history (resume / LinkedIn excerpts):`, `"""`, history, `"""`);
  }
  lines.push("", `Write 5 resume bullets.`);
  return { system, user: lines.join("\n") };
}

// ----- Work insights -----
// Synthesises tracked work + the user's pasted history (LinkedIn / resume / notes)
// into a structured insights doc. The pasted history is optional but improves
// quality when present. Prompt is intentionally minimal pending iteration.

export interface WorkInsightsInputs extends WorkHistoryInputs {
  role: string;
  cloc_top3: Array<{ name: string; hours: number; score: number }>;
  archetype_title: string;
  level_name: string;
  tracked_days: number;
  total_hours: number;
}

export function promptWorkInsights(input: WorkInsightsInputs): { system: string; user: string } {
  const history = composeWorkHistory(input);
  const system = `You analyse a legal-operations professional's tracked work and produce a structured Markdown insights brief. Output three sections, in order: ## Patterns I see (3–5 short observations about how they spend time and what that signals about their strengths), ## What this looks like to a hiring manager (2–3 sentences positioning their profile), ## Where to lean in (3–5 concrete suggestions for high-leverage next moves grounded in their tracked data). Total 250–500 words. Use only the data provided; don't invent companies, clients, or metrics. If the user pasted resume or LinkedIn text, weave it in to ground claims; otherwise rely on the tracked-time and archetype signal alone.${REFUSAL_CLAUSE}`;
  const user = [
    `Role focus: ${input.role}`,
    `Archetype: ${input.archetype_title} (${input.level_name})`,
    `Tracked: ${input.total_hours}h across ${input.tracked_days} days`,
    `Top 3 Core 12 areas:`,
    ...input.cloc_top3.map((c) => `  - ${c.name}: ${c.hours}h (score ${c.score})`),
    history ? `\nUser-pasted work history (resume / LinkedIn excerpts):\n"""\n${history}\n"""` : `\n(No pasted work history — rely on tracked data.)`,
    "",
    `Write the insights brief as Markdown.`,
  ].join("\n");
  return { system, user };
}

// ----- Annual review -----

export interface AnnualReviewInputs extends WorkHistoryInputs {
  role: string;
  cloc_top3: Array<{ name: string; hours: number; score: number }>;
  archetype_title: string;
  level_name: string;
  tracked_days: number;
  total_hours: number;
}

export function promptAnnualReview(input: AnnualReviewInputs): { system: string; user: string } {
  const history = composeWorkHistory(input);
  const system = `You write a polished, shareable Markdown summary of a legal-operations professional's tracked work — usable in a resume, performance review, or LinkedIn "About" section. Output Markdown with three sections, in order: ## Summary (2–3 sentences positioning their archetype, level, and where they focus), ## Where I spend my time (top 3 Core 12 areas — for each, a short paragraph naming the area, the hours tracked, and what kind of work typically lives there), ## What I'd highlight (3–5 short bullet points they could lift directly). Total length 200–400 words. Use only the provided data. Do not invent project names, employers, dates, clients, or metrics. If the user pasted resume or LinkedIn text, weave concrete details from those sources into the summary; otherwise rely on the tracked-time signal alone.${REFUSAL_CLAUSE}`;
  const lines: string[] = [
    `Role focus: ${input.role}`,
    `Archetype: ${input.archetype_title} (${input.level_name})`,
    `Tracked: ${input.total_hours}h across ${input.tracked_days} days`,
    `Top 3 Core 12 areas:`,
    ...input.cloc_top3.map((c) => `  - ${c.name}: ${c.hours}h (score ${c.score})`),
  ];
  if (history) {
    lines.push("", `User-pasted work history (resume / LinkedIn excerpts):`, `"""`, history, `"""`);
  }
  lines.push("", `Write the showcase summary as Markdown.`);
  return { system, user: lines.join("\n") };
}

// ----- Archetype narrative -----

export interface ArchetypeNarrativeInputs {
  archetype_title: string;
  archetype_subtitle: string;
  cloc_top3: string[];
}

export function promptArchetypeNarrative(input: ArchetypeNarrativeInputs): { system: string; user: string } {
  const system = `You write one-sentence flavor descriptions for character archetypes in a legal-ops skills tracker. Output exactly one sentence under 30 words. No preamble. No quotes. No markdown.${REFUSAL_CLAUSE}`;
  const user = `Archetype: ${input.archetype_title} — ${input.archetype_subtitle}\nPrimary Core 12 areas: ${input.cloc_top3.join(", ")}\n\nWrite the one-sentence flavor description.`;
  return { system, user };
}

// ----- Personalized buttons (free, used in onboarding) -----

export interface PersonalizedButtonsInputs {
  industries: string[];
  target_job: string;
}

export function promptPersonalizedButtons(input: PersonalizedButtonsInputs): { system: string; user: string } {
  const system = `You generate quick-log button suggestions for a legal-operations time-tracking extension. Output a single JSON object with shape: { "buttons": [ { "label": string (≤24 chars), "color": "indigo"|"amber"|"emerald"|"rose"|"cyan"|"violet"|"pink"|"sky", "cloc_weights": { "<id 1-12>": number } } ] }. Rules: between 4 and 8 buttons; cloc_weights values are integers summing to 100 per button; reference the Core 12 categories by numeric id (1=BI, 2=Finance, 3=Firm & Vendor Mgmt, 4=Litigation Support, 5=KM, 6=Org Health, 7=Practice Ops, 8=Risk & Compliance, 9=Service Delivery, 10=Strategy, 11=Tech & Automation, 12=Training); labels are concrete daily activities, not job titles; output JSON only, no preamble or trailing text.${REFUSAL_CLAUSE}`;
  const user = [
    `Target role: ${input.target_job || "(unspecified)"}`,
    `Industries: ${input.industries.length ? input.industries.join(", ") : "(none selected)"}`,
    "",
    `Generate 4-8 quick-log buttons tailored to this profile. Output JSON only.`
  ].join("\n");
  return { system, user };
}

// ----- Output validators -----

export type ValidationFailure =
  | "refused"           // model returned the refusal sentinel
  | "empty"             // output is empty or whitespace
  | "malformed"         // output doesn't match the declared shape
  | "too-short"
  | "too-long";

export interface ValidationResult {
  ok: boolean;
  reason?: ValidationFailure;
  detail?: string;      // optional human-readable note for logs
  cleaned?: string;     // trimmed/normalized output safe to relay
}

function isRefusal(text: string): boolean {
  return text.includes(REFUSAL_SENTINEL);
}

function wordCount(s: string): number {
  const trimmed = s.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function validateResumeBulletsOutput(text: string): ValidationResult {
  if (isRefusal(text)) return { ok: false, reason: "refused" };
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: "empty" };
  const lines = cleaned.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return { ok: false, reason: "too-short", detail: `${lines.length} bullets` };
  if (lines.length > 10) return { ok: false, reason: "too-long", detail: `${lines.length} bullets` };
  for (const line of lines) {
    const wc = wordCount(line);
    if (wc > 30) return { ok: false, reason: "malformed", detail: `bullet exceeds 30 words: "${line.slice(0, 60)}…"` };
  }
  return { ok: true, cleaned };
}

export function validateWorkInsightsOutput(text: string): ValidationResult {
  if (isRefusal(text)) return { ok: false, reason: "refused" };
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: "empty" };
  const wc = wordCount(cleaned);
  if (wc < 120) return { ok: false, reason: "too-short", detail: `${wc} words` };
  if (wc > 800) return { ok: false, reason: "too-long", detail: `${wc} words` };
  // Structural invariant: the prompt promises three H2 sections (Patterns I
  // see / What this looks like to a hiring manager / Where to lean in).
  // Section count is the real contract. Markup style inside each section
  // (dash bullets, numbered lists, **bolded paragraph leaders**) varies
  // across model families and is not part of the user-visible contract.
  const sectionCount = (cleaned.match(/^##\s+\S/gm) ?? []).length;
  if (sectionCount < 3) {
    return { ok: false, reason: "malformed", detail: `expected ≥3 sections, found ${sectionCount}` };
  }
  return { ok: true, cleaned };
}

export function validateAnnualReviewOutput(text: string): ValidationResult {
  if (isRefusal(text)) return { ok: false, reason: "refused" };
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: "empty" };
  const wc = wordCount(cleaned);
  if (wc < 80) return { ok: false, reason: "too-short", detail: `${wc} words` };
  if (wc > 700) return { ok: false, reason: "too-long", detail: `${wc} words` };
  // Loose markdown-shape check: at least one heading and at least three bullet points.
  // Models occasionally emit "Summary:" instead of "## Summary"; accept either, but
  // require some structure so the result is paste-ready.
  const hasHeading = /^#{1,3}\s+\S/m.test(cleaned) || /^\s*(Summary|Where I spend my time|What I'd highlight)\s*:/m.test(cleaned);
  const bulletCount = (cleaned.match(/^\s*[-*]\s+\S/gm) ?? []).length;
  if (!hasHeading) return { ok: false, reason: "malformed", detail: "no section heading found" };
  if (bulletCount < 3) return { ok: false, reason: "malformed", detail: `expected ≥3 bullets, found ${bulletCount}` };
  return { ok: true, cleaned };
}

export function validateArchetypeNarrativeOutput(text: string): ValidationResult {
  if (isRefusal(text)) return { ok: false, reason: "refused" };
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: "empty" };
  const wc = wordCount(cleaned);
  if (wc > 40) return { ok: false, reason: "too-long", detail: `${wc} words; expected one sentence` };
  // Reject multi-sentence outputs by counting terminal punctuation followed by space + capital.
  const sentenceCount = (cleaned.match(/[.!?]\s+[A-Z]/g) ?? []).length + 1;
  if (sentenceCount > 2) {
    return { ok: false, reason: "malformed", detail: `expected one sentence, got ~${sentenceCount}` };
  }
  return { ok: true, cleaned };
}

export function validatePersonalizedButtonsOutput(text: string): ValidationResult {
  if (isRefusal(text)) return { ok: false, reason: "refused" };
  const cleaned = text.trim();
  if (!cleaned) return { ok: false, reason: "empty" };
  const extracted = extractJsonObject(cleaned);
  if (!extracted) return { ok: false, reason: "malformed", detail: "no parseable JSON object found" };
  const parsed = extracted.parsed;
  if (typeof parsed !== "object" || parsed === null || !Array.isArray((parsed as { buttons?: unknown[] }).buttons)) {
    return { ok: false, reason: "malformed", detail: "expected { buttons: [...] }" };
  }
  const buttons = (parsed as { buttons: unknown[] }).buttons;
  if (buttons.length < 3) return { ok: false, reason: "too-short", detail: `${buttons.length} buttons` };
  if (buttons.length > 12) return { ok: false, reason: "too-long", detail: `${buttons.length} buttons` };
  return { ok: true, cleaned: extracted.text };
}

// Lenient JSON extraction: try direct parse, then code-fence strip, then first {...} substring.
// Workers AI Llama 3.3 reliably emits valid JSON but wrapped in conversational prose despite
// "output JSON only" instructions; this is the documented mitigation pattern from CF AI docs.
function extractJsonObject(s: string): { parsed: unknown; text: string } | null {
  const candidates: string[] = [s];
  const fenced = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  if (fenced !== s) candidates.push(fenced);
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first !== -1 && last > first) candidates.push(s.slice(first, last + 1));
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      return { parsed, text: c };
    } catch {
      // try next candidate
    }
  }
  return null;
}

/** Map a feature name to the matching validator. */
export function validatorFor(feature: string): (text: string) => ValidationResult {
  switch (feature) {
    case "resume-bullets":
    case "review-bullets":
    case "linkedin-about":
      return validateResumeBulletsOutput;
    case "annual-review":
      return validateAnnualReviewOutput;
    case "work-insights":
      return validateWorkInsightsOutput;
    case "archetype-narrative":
      return validateArchetypeNarrativeOutput;
    case "personalized-buttons":
      return validatePersonalizedButtonsOutput;
    default:
      return () => ({ ok: true });   // unknown feature: skip validation
  }
}
