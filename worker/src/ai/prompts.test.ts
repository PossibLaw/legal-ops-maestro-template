import { describe, expect, it } from "vitest";
import { validatePersonalizedButtonsOutput, validateWorkInsightsOutput } from "./prompts.js";

describe("validatePersonalizedButtonsOutput", () => {
  const validPayload = `{"buttons":[{"label":"Contract review","color":"indigo","cloc_weights":{"1":100}},{"label":"Vendor intake","color":"amber","cloc_weights":{"3":100}},{"label":"Triage","color":"emerald","cloc_weights":{"7":100}}]}`;

  it("accepts a clean JSON object", () => {
    const r = validatePersonalizedButtonsOutput(validPayload);
    expect(r.ok).toBe(true);
  });

  it("accepts JSON wrapped in a code fence", () => {
    const r = validatePersonalizedButtonsOutput("```json\n" + validPayload + "\n```");
    expect(r.ok).toBe(true);
  });

  it("accepts JSON wrapped in conversational prose (Llama-style)", () => {
    const text = `Here are 3 quick-log buttons tailored to a Paralegal in Legal:\n\n${validPayload}\n\nLet me know if you'd like adjustments.`;
    const r = validatePersonalizedButtonsOutput(text);
    expect(r.ok).toBe(true);
  });

  it("accepts JSON with a leading prelude only", () => {
    const r = validatePersonalizedButtonsOutput(`Sure, here you go: ${validPayload}`);
    expect(r.ok).toBe(true);
  });

  it("rejects empty output", () => {
    const r = validatePersonalizedButtonsOutput("   ");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("empty");
  });

  it("rejects non-JSON output", () => {
    const r = validatePersonalizedButtonsOutput("I'd suggest these buttons: contract review, vendor intake, triage.");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("malformed");
  });

  it("rejects valid JSON without a buttons array", () => {
    const r = validatePersonalizedButtonsOutput(`{"items":[{"label":"x"}]}`);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("malformed");
  });

  it("rejects too few buttons", () => {
    const r = validatePersonalizedButtonsOutput(`{"buttons":[{"label":"a"},{"label":"b"}]}`);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("too-short");
  });

  it("rejects too many buttons", () => {
    const buttons = Array.from({ length: 13 }, (_, i) => ({ label: `b${i}` }));
    const r = validatePersonalizedButtonsOutput(JSON.stringify({ buttons }));
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("too-long");
  });
});

describe("validateWorkInsightsOutput", () => {
  // Real-world model outputs vary in markup style. Large hosted long-context
  // models often use `-` / `*` bullets, sometimes **bolded paragraph leaders**;
  // smaller open-weights models (Llama, Mistral) frequently emit numbered lists.
  // The validator gates on section count, not markup style.

  it("accepts markdown headings + dash bullets", () => {
    const text = `## Patterns I see\n- You spend most of your tracked time in Practice Operations and Knowledge Management, with steady allocation across both areas.\n- Contract-cycle work appears consistent across the quarter, suggesting reliable throughput rather than spiky deadline-driven motion.\n- Lower allocation to Tech & Automation hints at room to widen leverage if you can carve out a dedicated automation initiative this cycle.\n\n## What this looks like to a hiring manager\nYou read as a hands-on operator who keeps the day-to-day running smoothly while building durable systems. The KM allocation signals that you document and codify rather than firefight, and the Practice Ops weight suggests cross-functional fluency that translates well to broader scope.\n\n## Where to lean in\n- Pair Knowledge Management work with one focused automation project to compound visibility and widen impact.\n- Document one canonical workflow per month so future-you and your team inherit reusable scaffolding.\n- Volunteer for one cross-functional initiative this quarter to extend reach beyond your current swim lane.`;
    const r = validateWorkInsightsOutput(text);
    expect(r.ok).toBe(true);
  });

  it("accepts markdown headings + numbered lists", () => {
    const text = `## Patterns I see\n1. You spend the bulk of your tracked time in Practice Operations and Knowledge Management, with steady allocation across both areas.\n2. Contract-cycle work is consistent across the quarter, suggesting reliable throughput rather than spiky deadline-driven motion.\n3. Lower allocation to Tech & Automation hints at room to widen leverage if you can carve out a dedicated automation initiative this cycle.\n\n## What this looks like to a hiring manager\nYou read as a hands-on operator who keeps the day-to-day running smoothly while building durable systems. The KM allocation signals that you document and codify rather than firefight, and the Practice Ops weight suggests cross-functional fluency that translates well to broader scope.\n\n## Where to lean in\n1. Pair Knowledge Management work with one focused automation project to compound visibility and widen impact.\n2. Document one canonical workflow per month so future-you and your team inherit reusable scaffolding.\n3. Volunteer for one cross-functional initiative this quarter to extend reach beyond your current swim lane.`;
    const r = validateWorkInsightsOutput(text);
    expect(r.ok).toBe(true);
  });

  it("accepts markdown headings + bolded paragraph leaders (common chat-model style)", () => {
    const text = `# Legal Operations Insights Brief\n\n## Patterns I see\n\n**Technology-first problem solver with architectural instincts.** Nearly 189 hours on Technology signals someone who doesn't just use tools — they evaluate, configure, and probably champion adoption across teams. The Chaos Tamer archetype combined with this weight suggests you're building systems, not just maintaining them.\n\n**Data-driven decision framing is core to your value proposition.** With 190.5 hours in Business Intelligence, you're translating legal activity into dashboards, reports, and actionable metrics that prove ROI and influence resource allocation.\n\n**Operational design at scale.** The 170 hours in Practice Operations indicates you're redesigning workflows, standardizing processes, and embedding playbooks that reduce friction for attorneys.\n\n## What this looks like to a hiring manager\n\nYou read as a builder — a senior Legal Ops professional who uses technology and data to impose order on growing complexity. The time allocation shows you're equally comfortable evaluating contract management platforms, designing intake workflows, and presenting spend analytics to the CFO.\n\n## Where to lean in\n\n**Package your tech evaluation frameworks.** You've logged serious hours here — document decision matrices, vendor scorecards, or implementation playbooks you've developed.\n\n**Quantify what BI work unlocked.** Turn those 190 hours into a story: dashboards that reduced budget variance, automated reporting that saved attorney hours.\n\n**Highlight cross-functional architecture wins.** With this much Practice Ops investment, you've likely redesigned something significant — create a one-pager case study showing before/after workflows.`;
    const r = validateWorkInsightsOutput(text);
    expect(r.ok).toBe(true);
  });

  it("rejects empty output", () => {
    const r = validateWorkInsightsOutput("   ");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("empty");
  });

  it("rejects output below the word floor", () => {
    const r = validateWorkInsightsOutput("## Patterns\n- one\n- two\n- three\n## Hiring manager\nshort.\n## Lean in\n- a\n- b\n- c");
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("too-short");
  });

  it("rejects output without any heading", () => {
    const filler = Array.from({ length: 30 }, () => "lorem ipsum dolor sit amet").join(" ");
    const r = validateWorkInsightsOutput(`${filler}\n- one\n- two\n- three\n- four`);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("malformed");
  });

  it("rejects output with fewer than 3 sections", () => {
    const filler = Array.from({ length: 30 }, () => "lorem ipsum dolor sit amet consectetur adipiscing elit").join(" ");
    const text = `## Patterns I see\n${filler}\n\n## What this looks like\n${filler}`;
    const r = validateWorkInsightsOutput(text);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("malformed");
  });
});
