// Structured diagnostics per the brief's Milestone 3 requirement (doc/spec/
// llm_generated_diagram_dsl_system_brief.md §9): stable code, exact
// location, the invalid value, allowed alternatives, a concise correction
// suggestion, and (this whole object, trivially) structured JSON output.
// `path` is a JSON Pointer (RFC 6901) into the parsed document, not a
// line:col source range - v0.1's concrete syntax is plain JSON (Milestone
// 2's schemas are the source of truth; a `.dac`-style textual surface
// syntax with real line:col is deferred, see the brief's own open question
// on file syntax/extensions). A JSON Pointer is still exact and machine-
// resolvable, just coarser than line:col.
export interface Diagnostic {
  code: string;
  message: string;
  path: string;
  invalidValue: unknown;
  allowedAlternatives: unknown;
  suggestion: string | null;
  [key: string]: unknown;
}

export function diagnostic(code: string, message: string, path: string, extra: Partial<Diagnostic> = {}): Diagnostic {
  return { code, message, path, invalidValue: null, allowedAlternatives: null, suggestion: null, ...extra };
}
