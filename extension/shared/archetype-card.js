// Archetype share card, drawn entirely in the browser with <canvas>.
//
// No network images: the card is a generated design (title, subtitle, your
// name). Swap in your own artwork by drawing an Image in drawCard() first.

const W = 1280;
const H = 1280;

const NAVY = "#132c49";
const NAVY_DARK = "#0b1a2c";
const PINK = "#cc1d8a";
const PAPER = "#f8fafc";
const MUTED = "#94a3b8";

function drawCard(ctx, w, h, { archetypeTitle, archetypeSubtitle, displayName }) {
  const s = w / W;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, NAVY);
  bg.addColorStop(1, NAVY_DARK);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Decorative ring.
  ctx.strokeStyle = "rgba(204, 29, 138, 0.35)";
  ctx.lineWidth = 18 * s;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.62, 300 * s, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textBaseline = "top";

  // Wordmark.
  ctx.fillStyle = PAPER;
  ctx.font = `700 ${Math.round(52 * s)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText("Legal Ops", 64 * s, 64 * s);
  const lw = ctx.measureText("Legal Ops ").width;
  ctx.fillStyle = PINK;
  ctx.font = `italic 700 ${Math.round(52 * s)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText("Maestro", 64 * s + lw, 64 * s);

  // Name.
  if (displayName) {
    ctx.fillStyle = PINK;
    ctx.font = `italic 600 ${Math.round(60 * s)}px Georgia, 'Times New Roman', serif`;
    ctx.fillText(displayName, 64 * s, 175 * s);
  }

  // Archetype title + subtitle, centered in the ring.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = PAPER;
  ctx.font = `700 ${Math.round(72 * s)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(archetypeTitle || "", w / 2, h * 0.6, w - 200 * s);
  ctx.fillStyle = MUTED;
  ctx.font = `400 ${Math.round(34 * s)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillText(archetypeSubtitle || "", w / 2, h * 0.6 + 80 * s, w - 260 * s);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

/**
 * Render the share card to a PNG blob (1280x1280).
 * @param {{ archetypeTitle: string, archetypeSubtitle: string, displayName: string }} args
 * @returns {Promise<Blob>}
 */
export async function renderArchetypeCard({ archetypeTitle, archetypeSubtitle, displayName }) {
  if (!displayName) throw new Error("renderArchetypeCard: displayName required");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  drawCard(ctx, W, H, { archetypeTitle, archetypeSubtitle, displayName });
  return await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png");
  });
}

/** Render the same card into an existing canvas (live preview). */
export async function renderArchetypeCardToCanvas({ canvas, archetypeTitle, archetypeSubtitle, displayName }) {
  if (!canvas) throw new Error("renderArchetypeCardToCanvas: canvas required");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawCard(ctx, canvas.width, canvas.height, { archetypeTitle, archetypeSubtitle, displayName });
}

/**
 * Copy-paste prompt for making an illustrated version of the card with an
 * image-generation tool of the user's choice. Nothing is sent anywhere by the
 * extension; the user copies the text.
 */
export function makeAiPrompt({ archetypeTitle, archetypeSubtitle, displayName }) {
  const name = (displayName || "[your name]").trim();
  return `Create a square 1024x1024 illustration in the visual style of a fantasy class portrait: bold linework, vibrant pink and deep-blue accents, a confident character pose, and decorative magical accents that evoke the subject's profession.

Subject: ${name}, a "${archetypeTitle}" (${archetypeSubtitle}).

Use my attached photo as the facial reference. Keep the photo's facial structure but render it in the fantasy-class art style.

Composition:
- Top-left: the words "Legal Ops Maestro" with "Maestro" in italic pink.
- Below it: the archetype title "${archetypeTitle}" in deep navy serif, and my name "${name}".
- The character occupies the lower 80% of the frame, holding a profession-relevant prop tied to "${archetypeSubtitle}".
- Background: faint sigils, gears, scrolls or charts that fit the archetype.
- Color palette: pink (#cc1d8a) and deep blue (#132c49); warm neutral background.

Output: 1024x1024 PNG, square.`;
}
