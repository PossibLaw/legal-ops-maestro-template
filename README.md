# Legal Ops Maestro (template)

A Chrome extension that tracks your legal operations work with one click, maps it to the
**Core 12** legal ops categories, and turns it into an archetype badge ("Clause Cartographer",
"Automation Alchemist", ...). Optional AI features (resume bullets, an impact narrative,
insights, button suggestions) run on **your own Cloudflare Worker** using **Cloudflare Workers AI**.

The Core 12 is the legal operations competency framework published by CLOC (the Corporate Legal
Operations Consortium). This template is not affiliated with or endorsed by CLOC.

This is a learning template. Build it, run it, change it. The point is to learn how a Chrome
extension and a small serverless backend fit together, by building one you can actually use.

- **No third-party AI API keys.** The AI runs on Workers AI inside your own Cloudflare account.
  (Want a different model provider? See [Use a different AI provider](#use-a-different-ai-provider).)
- **Your tracking data stays in your browser** (`chrome.storage.local`). Only the AI features send
  anything, only after you click Send on a screen that shows exactly what will be sent, and only to
  your Worker.
- **No build step** for the extension: plain HTML, CSS and JavaScript modules.

## What's inside

```
extension/            Chrome extension (Manifest V3), load it "unpacked"
  manifest.json       permissions, popup, background service worker, options page
  popup.*             one-click timer and quick-log buttons
  dashboard.*         Core 12 breakdown, archetype badge, AI features, exports
  onboarding.*        first-run setup (opens on install)
  options.*           profile, button editor, data import/export, Worker connection
  background.js       service worker: timer badge, keep-alive alarm
  lib/                storage, timer, Worker client (api.js)
  shared/             scoring, archetypes, Core 12 taxonomy, share card
  evals/              manual test scripts (Given / When / Then)
worker/               Cloudflare Worker (TypeScript)
  src/index.ts        router: /api/health, /api/ping, /api/ai/:feature
  src/auth/           single access-token check
  src/ai/             prompts + output validators, Workers AI client
  src/routes/ai.ts    the AI endpoint: limits, credential scan, model call, usage log
  src/db/migrations/  D1 schema (usage log only; no prompt text is stored)
  wrangler.toml       bindings with placeholders you fill in
fixtures/             synthetic sample data to see a badge right away
docs/WALKTHROUGH.md   build the Chrome widget end to end, step by step
```

## Prerequisites

- **Google Chrome** (or another Chromium browser that loads unpacked extensions).
- **Node.js 20 or newer** and npm.
- **A Cloudflare account** (the free plan works). Only needed for the AI features; tracking,
  the dashboard and the badge work without it.

## Quick start: the extension only (no AI, 2 minutes)

1. Open `chrome://extensions`, turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick the `extension/` folder of this repo.
3. Pin the extension. The onboarding tab opens: pick a button template and finish.
4. Click a work button in the popup to start a timer; click another to switch; Stop to save.
5. Want a badge right away? Settings > **Import JSON...** > choose `fixtures/smoke-fixture.json`,
   then open the dashboard. (Importing replaces your local data; export first if you have any.)

## Set up the Worker (AI features) in your own Cloudflare account

All commands run inside `worker/`.

```sh
cd worker
npm ci                      # install wrangler, TypeScript and vitest
npm test                    # 34 tests, no Cloudflare account needed
npx wrangler login          # opens a browser to sign in to YOUR Cloudflare account
```

### 1. Run it locally

```sh
cp .dev.vars.example .dev.vars
openssl rand -hex 32        # copy the output into .dev.vars as ACCESS_TOKEN=...
npm run d1:migrate:local    # creates the local usage-log table
npm run dev                 # http://localhost:8787
```

`.dev.vars` is gitignored; never commit it. D1 and KV run locally on your machine. Workers AI
always runs on Cloudflare, so AI calls during local dev use your account (hence the login) and
count toward its Workers AI usage. Check the current free allocation and prices on the
[Workers AI pricing page](https://developers.cloudflare.com/workers-ai/platform/pricing/).

Check it:

```sh
curl http://localhost:8787/api/health
curl -H "Authorization: Bearer <your token>" http://localhost:8787/api/ping
```

### 2. Connect the extension

Extension **Settings** > **Connect your Worker**: URL `http://localhost:8787`, paste the same
token, **Save**, then **Test connection**. Now try **Generate** on the dashboard's AI features.

### 3. Deploy it

```sh
npx wrangler d1 create legal-ops-maestro       # copy the database_id into wrangler.toml
npx wrangler kv namespace create KV            # copy the id into wrangler.toml
npm run d1:migrate:remote                      # create the table in your D1 database
npx wrangler secret put ACCESS_TOKEN           # paste a token (can differ from local)
npm run deploy                                 # prints https://legal-ops-maestro-worker.<you>.workers.dev
```

In `wrangler.toml`, replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` and
`REPLACE_WITH_YOUR_KV_NAMESPACE_ID` with the ids those commands print. Then put the
`workers.dev` URL and the deployed token into the extension's Settings.

The extension can reach `localhost`, `127.0.0.1` and any `*.workers.dev` URL. If you put the
Worker on your own domain, add it to `host_permissions` in `extension/manifest.json` and reload
the extension.

### Settings you can change (`worker/wrangler.toml`)

| Setting | Default | What it does |
| --- | --- | --- |
| `AI_MODEL` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Workers AI model for every feature |
| `AI_FALLBACK_MODEL` | `@cf/meta/llama-3.1-8b-instruct-awq` | tried if the main model fails; `""` turns it off |
| `DAILY_AI_LIMIT` | `50` | max AI calls per UTC day, a cap on your bill if the token leaks |

Model ids change over time; pick current ones from the
[Workers AI model catalog](https://developers.cloudflare.com/workers-ai/models/).

See what your Worker did (feature, model, outcome; never the prompt):

```sh
npx wrangler d1 execute legal-ops-maestro --local \
  --command "SELECT feature, model, outcome, created_at FROM ai_usage ORDER BY created_at DESC LIMIT 20"
```

## The walkthrough

[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) builds the Chrome widget end to end: the manifest,
the popup and timer, storage, the service worker, the dashboard and badge, the options page, then
the Worker and the AI feature, and finally adding a feature of your own.

## Use a different AI provider

The template uses Workers AI so there is no API key to manage. If you would rather use another
provider (for example Anthropic or OpenAI), you can have a coding agent make the swap. Everything
model-specific lives in one file, `worker/src/ai/workers-ai.ts`. Paste something like this into
your coding agent (Claude Code, Codex, Cursor, ...):

> In `worker/src/ai/workers-ai.ts`, add a call to the <provider> API (model `<model id>`), reading
> the key from `env.<PROVIDER>_API_KEY`. Add that field to the `Env` interface in
> `worker/src/env.ts`. Use it as the main model and keep Workers AI as the fallback. Never put the
> key in code, `wrangler.toml` or git. Update `src/index.test.ts` with a fake for the new call and
> keep `npm test` and `npx tsc --noEmit` passing.

Then store the key as a Worker secret, never in a file you commit:

```sh
npx wrangler secret put ANTHROPIC_API_KEY      # or OPENAI_API_KEY, etc. (prompts for the value)
echo 'ANTHROPIC_API_KEY=...' >> .dev.vars      # for local dev; .dev.vars is gitignored
```

That key is billed by the provider and sends your prompts to them; read their data-use terms first.

## Tests and checks

```sh
cd worker && npx tsc --noEmit && npm test   # worker type-check + unit tests
node fixtures/verify-fixture.mjs            # scoring + archetype on the sample data
```

Manual extension checks live in `extension/evals/`.

## Privacy and safety notes

- Tracking data never leaves the browser unless you send an AI request.
- The Worker refuses input that looks like an API key, token or private key, and caps calls per day.
- The usage log stores feature, model, outcome and token counts only.
- One access token protects your Worker. Treat it like a password: if it leaks, run
  `npx wrangler secret put ACCESS_TOKEN` with a new value.
- Don't paste client confidential or privileged information into AI features.

## Credits and license

Created by **Sal Carranza** as teaching material. Copyright OrchestrateIQ LLC. Released under the [MIT License](LICENSE).
