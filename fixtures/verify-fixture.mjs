// Verify fixture outputs against scoring + archetype logic.
// Usage: node fixtures/verify-fixture.mjs  (expects archetype "Clause Cartographer", level "Apprentice")
import * as scoring from "../extension/lib/scoring.js";
import { selectArchetype } from "../extension/lib/archetype.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(here, "smoke-fixture.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

const per = scoring.computeCore12Scores(fixture.entries);
const agg = scoring.aggregate(fixture.entries);

console.log("Agg:", JSON.stringify(agg));
for (const [id, s] of Object.entries(per)) {
  if (s.score > 0.01) {
    console.log(
      `  Core 12 #${id}: hours=${s.hours.toFixed(2)} entries=${s.entries.toFixed(2)} sessions=${s.sessions} score=${s.score.toFixed(2)} tier=${scoring.tierFor(s.score).name}`
    );
  }
}

const res = selectArchetype(per, agg);
if (res) {
  console.log("Archetype:", res.archetype.title, "|", res.archetype.subtitle);
  console.log("Level:", res.level.name);
  console.log("Evidence:", res.evidence);
  console.log("Top 5 fits:");
  res.breakdown.fits.slice(0, 5).forEach((f) =>
    console.log(`  ${f.archetype.title} = ${f.fit.toFixed(2)}`)
  );
} else {
  console.log("Below Initiate — no archetype assigned");
}
