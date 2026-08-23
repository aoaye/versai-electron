# VRS-114 Log

## Design Review

**Verdict:** Proceed

**Blast radius:** `OutputProfile`, payload types, `outputPayloads.ts`, `useOutputPayloadSync`, `settingsStore.normalizeOutputs`, `OutputConfigModal`, `translationSelection.ts`, tests.

**Duplication check:** Single `resolveTranslationDisplay` in shared; payload builders resolve once.

**Interface proposal:** `OutputProfile.translationDisplay`; resolved `translationDisplay` on `AudiencePayload`, `StagePayload`, `StreamPayload`.

**Edge cases:** No secondary configured — secondary/both resolve to primary; single translation — control disabled with hint.

**Test plan:** Unit tests for resolver fallback; extend `outputPayloads.test.ts` for all three payloads.

## Implementation Review (iteration 1)

**Verdict:** PASS

Quality gates: typecheck 0 errors, lint 0 warnings, 1013 tests passed.

## Completion Summary

Added `translationDisplay` to `OutputProfile` with default `'primary'`, `resolveTranslationDisplay` in shared `translationSelection.ts`, and resolved `translationDisplay` on audience/stage/stream payloads via `outputPayloads.ts`. `OutputConfigModal` exposes the selector (disabled with hint when no secondary). Existing profiles migrate to primary on load through `normalizeOutputs`.
