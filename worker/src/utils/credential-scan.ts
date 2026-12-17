// Worker-side credential pattern scan for inputs heading to a model.
//
// Defensive check: if pasted resume/LinkedIn text accidentally contains an API
// key, token or private key, the Worker refuses the call instead of sending it.
//
// Patterns are intentionally conservative — false positives are acceptable
// because the user can always retry with the offending string removed.
// False negatives (missing a real key) are the cost we pay for being conservative.

export interface CredentialFinding {
  /** Stable token used for logging and the user-facing message. */
  kind:
    | "ai-provider-key"
    | "aws-access-key"
    | "aws-secret-key"
    | "github-token"
    | "google-api-key"
    | "stripe-secret"
    | "slack-token"
    | "bearer-jwt"
    | "private-key-pem";
}

const PATTERNS: Array<{ kind: CredentialFinding["kind"]; re: RegExp }> = [
  // Common AI-provider secret keys: sk-..., sk-proj-..., sk-ant-... (30+ chars after prefix)
  { kind: "ai-provider-key", re: /\bsk-(?:ant-|proj-|svcacct-)?[A-Za-z0-9_\-]{30,}\b/ },
  // AWS Access Key ID — fixed format AKIA + 16 uppercase alphanumeric
  { kind: "aws-access-key",  re: /\bAKIA[0-9A-Z]{16}\b/ },
  // AWS Secret Access Key — 40 char base64-ish; co-occurrence with "AKIA" or "secret" expected
  // Conservative: only flag when context word "secret" or "aws" precedes within 80 chars
  { kind: "aws-secret-key",  re: /(?:aws|secret)[^A-Za-z0-9]{0,40}\b[A-Za-z0-9/+=]{40}\b/i },
  // GitHub: gh[pousr]_... (40 char body)
  { kind: "github-token",    re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  // Google API: AIza...
  { kind: "google-api-key",  re: /\bAIza[0-9A-Za-z_\-]{35}\b/ },
  // Stripe secret: sk_live_... or sk_test_...
  { kind: "stripe-secret",   re: /\bsk_(?:live|test)_[0-9a-zA-Z]{24,}\b/ },
  // Slack: xox[baprs]-...
  { kind: "slack-token",     re: /\bxox[baprs]-[0-9a-zA-Z\-]{10,}\b/ },
  // Generic bearer JWT: three base64url segments separated by dots, total length plausible
  { kind: "bearer-jwt",      re: /\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/ },
  // PEM-style private key block
  { kind: "private-key-pem", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

/**
 * Scan a string for credential-like patterns. Returns the first finding only —
 * we don't enumerate or report content; we only report the *kind* so logs and
 * user messages don't leak the credential itself.
 */
export function scanForCredentials(text: string): CredentialFinding | null {
  if (!text) return null;
  for (const { kind, re } of PATTERNS) {
    if (re.test(text)) return { kind };
  }
  return null;
}

/**
 * Scan a structured prompt body. Walks string values only.
 * Useful when input arrives as { system: string, user: string } or a free-form record.
 */
export function scanPromptForCredentials(...parts: Array<string | undefined | null>): CredentialFinding | null {
  for (const p of parts) {
    if (!p) continue;
    const f = scanForCredentials(p);
    if (f) return f;
  }
  return null;
}
