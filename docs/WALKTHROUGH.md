# Walkthrough: build the Chrome widget end to end

This walks through how Legal Ops Maestro is put together, in the order you would build it:
a one-click tracker in the toolbar, a dashboard, a settings page, and finally an AI feature
served by your own Cloudflare Worker. Each step points to the real files, says what to look
for, and ends with a check you can run.

You can read it with the finished code open, or use it as a recipe to rebuild the extension
from an empty folder (with or without a coding agent).

```
 Toolbar popup ──▶ chrome.storage.local ◀── Dashboard / Settings (extension pages)
 (timer, buttons)      ("lom:v1")              │
        ▲                                      │ only when you click Generate + Send
        │                                      ▼
 background.js                         Your Cloudflare Worker  ──▶ Workers AI (your account)
 (badge, alarms)                       /api/ai/:feature            D1 usage log, KV daily cap
```

## Step 0: Set up

- Chrome, Node.js 20+, this repo cloned.
- `chrome://extensions` > Developer mode on > **Load unpacked** > choose `extension/`.
- After any code change, click the reload icon on the extension's card. Popup and options
  pages pick up changes the next time you open them.

**Check:** the extension icon appears and the onboarding tab opens on first install.

## Step 1: The manifest is the table of contents

Open `extension/manifest.json`. Chrome reads only this file to learn what the extension is.

| Key | What it does here |
| --- | --- |
| `"manifest_version": 3` | Manifest V3, the current format. Background code runs as a service worker. |
| `action.default_popup` | `popup.html` opens when you click the toolbar icon. |
| `background.service_worker` + `"type": "module"` | `background.js` runs in the background and may use `import`. |
| `options_page` | `options.html` is the Settings page (right-click the icon > Options). |
| `permissions: ["storage", "alarms"]` | Save data locally; wake the service worker on a timer. Nothing else. |
| `host_permissions` | The only sites the extension may call: `localhost`, `127.0.0.1`, `*.workers.dev`. That is where your Worker lives. |
| `commands._execute_action` | `Cmd/Ctrl+Shift+L` opens the popup. |

Notice what is missing: no `tabs`, no `<all_urls>`, no content scripts. The extension cannot
read the pages you visit. Ask for the smallest set of permissions that does the job; Chrome
shows them to the user at install time.

**Check:** in `chrome://extensions`, click **Details** on the extension and read the
permissions list. It should match the table.

## Step 2: One place for all state

Open `extension/lib/storage.js`. Everything the extension knows lives under one key,
`lom:v1`, in `chrome.storage.local`:

- `defaultState()` is the shape: `profile`, `settings`, `work_buttons`, `entries`,
  `active_timer`, `onboarding`.
- `getState()` reads it (filling in defaults), `updateState(fn)` reads, lets you change it, and
  writes it back.

Why not keep state in variables? A popup is destroyed every time it closes, and a Manifest V3
service worker is shut down when idle. Storage is the only thing that survives, so every page
reads from it and writes to it.

**Check:** open the popup, right-click inside it > **Inspect** > Console, and run
`chrome.storage.local.get("lom:v1", console.log)`.

## Step 3: The popup and the timer

Open `extension/popup.html`, `popup.js` and `lib/timer.js`.

- Each work button has a label and `cloc_weights`: how its time splits across the Core 12
  categories (for example `{ "1": 70, "2": 20, "10": 10 }`, always summing to 100).
- `startTimer(button)` stores `active_timer` with a start time and a *snapshot* of the
  button's weights. If a timer was already running, it is stopped first and saved as an entry.
- `stopTimer()` turns `active_timer` into an entry with `duration_seconds`.
- Quick-log mode saves an instant entry instead of starting a timer.

The key idea: the popup never "runs" the timer. It stores a start time and computes elapsed
time whenever it is opened (`elapsedSeconds`). Close the popup for an hour, reopen it, and the
clock is right.

Snapshots matter: if you later edit a button's weights, old entries keep the weights they were
logged with, so history doesn't silently change.

**Check:** start a timer, close the popup, wait a minute, reopen. Elapsed time kept counting.
Click a second button: the first becomes an entry and the second starts.

## Step 4: The background service worker

Open `extension/background.js`. It does three small jobs:

1. On install, open `onboarding.html` in a tab.
2. Create a one-minute alarm (`chrome.alarms`), the Manifest V3 way to wake up periodically.
3. Update the toolbar badge: a green dot while a timer runs, a red `!` after 12 hours (you
   probably forgot to stop it). It listens to `chrome.storage.onChanged`, so any page that
   writes state updates the badge.

**Check:** `chrome://extensions` > the extension > **service worker** link opens its DevTools.
Start a timer and watch the badge appear.

## Step 5: Onboarding

Open `extension/onboarding.html` and `onboarding.js`: four steps (welcome, profile, buttons,
finish). Step 3 offers ready-made button templates from `shared/buttons.js`, or AI-suggested
buttons (that needs the Worker from Step 8; until then, pick a template). Finishing sets
`onboarding.completed`, which the dashboard checks before rendering.

**Check:** Settings > **Delete all data** (type `DELETE`), then open `dashboard.html`: it sends
you back to onboarding.

## Step 6: The dashboard and the badge

Open `extension/dashboard.js` with `shared/scoring.js` and `shared/archetype.js`.

- `computeCore12Scores(entries)` splits each entry's hours across categories by its weight
  snapshot and computes a score per category from hours, entries and distinct days.
  `tierFor(score)` maps a score to Apprentice, Practitioner, Expert or Wizard.
- `selectArchetype(scores, totals)` picks the archetype whose primary categories score
  highest, once you have enough tracked days and hours.
- The ring is drawn on a `<canvas>` (`drawBadgeRing`). **Export badge PNG** draws a share card
  on a canvas (`shared/archetype-card.js`) and downloads it. No images are fetched.
- **Export CSV / JSON** download your data. The CSV export neutralizes cells that start with
  `=`, `+`, `-` or `@` so a spreadsheet won't run them as formulas.

Shortcut to a full dashboard: Settings > **Import JSON...** > `fixtures/smoke-fixture.json`.
`node fixtures/verify-fixture.mjs` prints what the dashboard should show for it (archetype
"Clause Cartographer").

**Check:** after importing the fixture, the dashboard shows the archetype, 13 hours, 7 days
and 12 entries.

## Step 7: The settings page

Open `extension/options.html` and `options.js`: profile fields, the button editor (weights must
sum to 100, see `validateWeights`), import/export, delete-all, and **Connect your Worker**,
which saves `{ url, token }` under `lom:worker` in storage (`lib/api.js`).

**Check:** edit a button's weights to sum to 90; Save refuses until they sum to 100.

## Step 8: Add AI with your own Worker

Now the backend. Follow the README section "Set up the Worker" to get `npm run dev` running,
then read the code in the order a request travels:

1. **The extension sends it.** `lib/api.js` `callAi(feature, inputs)` reads the Worker URL and
   token from storage and POSTs to `/api/ai/<feature>` with `Authorization: Bearer <token>`.
   Before that, the dashboard shows a consent modal with the exact JSON being sent
   (`showConsent`).
2. **The router.** `worker/src/index.ts` answers `/api/health` publicly. Everything else needs
   the token (`src/auth/access-token.ts`). If `ACCESS_TOKEN` was never set, it fails closed with
   503 instead of running open.
3. **The feature.** `src/routes/ai.ts`: unknown features get 400; the body is turned into a
   prompt by a builder in `src/ai/prompts.ts`; anything that looks like an API key or private
   key is refused (`src/utils/credential-scan.ts`); a KV counter enforces `DAILY_AI_LIMIT`.
4. **The model.** `src/ai/workers-ai.ts` calls `env.AI.run(model, { messages })`. The `AI`
   binding in `wrangler.toml` is what makes this work with no API key: Cloudflare runs the
   model in your account. If the main model throws, it tries `AI_FALLBACK_MODEL`.
5. **Trust, but verify the output.** Each feature has a validator in `prompts.ts` (one
   sentence, 3 to 10 bullets, three `##` sections, valid JSON...). Output that fails comes back
   as 422 instead of garbage in your UI.
6. **Log, without content.** One row goes into the D1 `ai_usage` table: feature, model,
   outcome, token counts. Never the prompt or the answer.

Tests for all of this run without a Cloudflare account, using in-memory fakes for D1, KV and
Workers AI: `cd worker && npm test` (see `src/index.test.ts`).

**Check:** Settings > Test connection says "Connected". On the dashboard, **Archetype
narrative > Generate > Send** adds a one-line description under your badge.

## Step 9: Deploy

Follow README "Deploy it": create D1 and KV in your account, paste their ids into
`wrangler.toml`, set the `ACCESS_TOKEN` secret, `npm run deploy`, then put the
`https://legal-ops-maestro-worker.<you>.workers.dev` URL in Settings. `npx wrangler tail`
streams the deployed Worker's logs.

**Check:** Test connection against the deployed URL; generate something; run the D1 query in
the README with `--remote` instead of `--local` to see the usage row.

## Step 10: Make it yours, add a feature end to end

Add a "weekly summary" feature to practice the whole loop:

1. **Test first.** In `worker/src/index.test.ts`, add a test that POSTs
   `/api/ai/weekly-summary` and expects 200 with your fake model output. Run `npm test`; it
   fails (400, unknown feature).
2. **Worker.** In `src/ai/prompts.ts`, add `promptWeeklySummary(input)` and a validator, and
   map it in `validatorFor`. In `src/routes/ai.ts`, add the feature to `FEATURE_MAX_TOKENS`
   and to `buildPrompts`. Run `npm test` until it passes, then `npx tsc --noEmit`.
3. **Extension.** Add a row and a Generate button to the AI section of `dashboard.html`, and
   a click handler in `dashboard.js` modeled on `ai-insights-btn`: build inputs, `showConsent`,
   `callAi("weekly-summary", inputs)`, show the result in the results modal.
4. Reload the extension and try it.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "Connect your Worker first" | No token saved in Settings. |
| "Couldn't reach your Worker" | `npm run dev` not running, wrong URL, or a custom domain missing from `host_permissions`. |
| 401 Missing or wrong access token | The token in Settings differs from `.dev.vars` / the deployed secret. |
| 503 ACCESS_TOKEN is not set | Create `worker/.dev.vars` or run `npx wrangler secret put ACCESS_TOKEN`. |
| 502 AI model call failed | Not logged in (`npx wrangler login`), a retired model id, or `wrangler dev --local` (Workers AI can't run offline). |
| 422 output didn't match the format | Smaller models sometimes miss the format; try again or pick a larger `AI_MODEL`. |
| 429 Daily AI limit | Raise `DAILY_AI_LIMIT` in `wrangler.toml`. |
| Usage log warning in the dev log | Run `npm run d1:migrate:local` (or `:remote`). |
