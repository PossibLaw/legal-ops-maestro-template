// Re-export shim. Real implementation lives in /shared/cloc.js (single source
// of truth — kept under the legacy filename so existing import paths keep
// working). Public symbol names use the Core 12 vocabulary.

export * from "../shared/cloc.js";
