-- Legal Ops Maestro template: initial D1 schema.
-- One table: a usage log so you can see what your Worker did.
-- It stores the feature, model and token counts, never the prompt or the answer.
--
-- Apply locally:  npm run d1:migrate:local
-- Apply remotely: npm run d1:migrate:remote   (after `wrangler d1 create`)
-- Query:          npx wrangler d1 execute legal-ops-maestro --local \
--                   --command "SELECT feature, model, outcome, created_at FROM ai_usage ORDER BY created_at DESC LIMIT 20"

CREATE TABLE IF NOT EXISTS ai_usage (
  id TEXT PRIMARY KEY,
  feature TEXT NOT NULL,                   -- e.g. "archetype-narrative"
  model TEXT NOT NULL,                     -- Workers AI model id actually used
  outcome TEXT NOT NULL,                   -- "ok" | "validation:<reason>"
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at);
