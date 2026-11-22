# AI-14 — Add Performance-Mode-Gated Local SLM Display Transcript Polish (Strict Diff Guard)

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Findings from Code Inspection

1. **System Performance Mode (`src/renderer/src/components/settings/sections/GeneralSection.tsx:252-271`, `src/main/ipc/handlers/settings.ts`):** `performanceMode` (`'quality' | 'balanced' | 'low-power'`) is stored in `AppSettings`, but is currently labeled `"Render Performance Mode"` and is not forwarded to `TranscriptionHost` / `SherpaZipformerEngine`.
2. **ASR Pass Depth (`src/main/transcription/sherpaZipformerEngine.ts:373-408`):** `SherpaZipformerEngine` always runs `WhisperSecondPassFinalizer` when available; it needs to respect `performanceMode === 'low-power'` by skipping Pass 2 buffering/decoding in `low-power` mode.
3. **Display vs. Retrieval Separation (`src/main/transcription/transcriptStabilizer.ts:47-64`, `src/main/ipc/handlers/transcription.ts:89-100`):** `TranscriptStabilizer.ingest()` currently sets `display.committedText` and `retrieval.committedText` to the same string and computes `revision` against `this.snapshot.display.committedText`. Tracking `rawCommitted` separately from `polishedSegments` in `TranscriptStabilizer` allows asynchronous display-only polish (`applyDisplayPolish(rawSegment, polishedSegment)`) to update `display.committedText` while keeping `retrieval.committedText`, `revision`, and `persistStabilizedRevision` 100% bound to raw ASR output.
4. **Structured Generation Task & Priority (`src/shared/structuredGeneration/`, `src/main/structuredGeneration/driver.ts`):** `StructuredGenerationGovernor` already supports `'live-advisory'` priority during active service runs and runs under `withMlLock({ class: 'structured-gen' })` (priority `10`, strictly below `asr: 100` and `embedding: 30`). In `driver.ts`, `setStructuredGenerationServiceRunActive(true)` should retain the utility host when `performanceMode === 'quality'` and unload it in `'balanced'` / `'low-power'`.

### Blast Radius

| Area | Files |
| ---- | ----- |
| Diff Guard & Task | `src/shared/transcription/transcriptPolishDiffGuard.ts` (new), `src/shared/structuredGeneration/tasks/transcriptDisplayPolish.ts` (new), `src/shared/structuredGeneration/types.ts`, `src/shared/structuredGeneration/taskRegistry.ts`, `src/shared/structuredGeneration/taskJsonSchemas.ts`, `src/shared/structuredGeneration/manifests/decision-manifest.v1.json` |
| Performance Mode & ASR Pass Depth | `src/shared/transcription.ts`, `src/main/transcription/utilityProtocol.ts`, `src/main/transcription/utilityEntry.ts`, `src/main/transcription/transcriptionHost.ts`, `src/main/transcription/sherpaZipformerEngine.ts`, `src/main/ipc/handlers/settings.ts`, `src/main/structuredGeneration/driver.ts` |
| Display-Only Polish Orchestrator | `src/main/transcription/transcriptStabilizer.ts`, `src/main/transcription/transcriptDisplayPolisher.ts` (new), `src/main/ipc/handlers/transcription.ts` |
| Settings UI Label | `src/renderer/src/components/settings/sections/GeneralSection.tsx`, `src/renderer/src/components/settings/settingsSearch.ts` |
| Tests | `tests/unit/transcription/transcriptPolishDiffGuard.test.ts` (new), `tests/unit/transcription/transcriptDisplayPolisher.test.ts` (new) |

### Duplication Check

- Reuse `LocalStructuredGenerationEngineImpl` (`priority: 'live-advisory'`) and `LlamaCppStructuredGenerationRuntime` (`AI-07`) rather than spawning a second SLM process.
- Reuse `buildSourceDocument` (`src/shared/structuredGeneration/sourceSpans.ts`) so `inputParser.ts` and `provenanceStore.ts` work without custom forks.

### Interface Proposal

- `SystemPerformanceMode = 'quality' | 'balanced' | 'low-power'` in `src/shared/transcription.ts` (optional `performanceMode?: SystemPerformanceMode` on `TranscriptionConfig` and `setPerformanceMode(mode: SystemPerformanceMode)` on `TranscriptionEngine` / `TranscriptionHost`).
- `validateDisplayPolishDiff(rawText: string, candidateText: string): { ok: boolean; errors: string[] }` in `src/shared/transcription/transcriptPolishDiffGuard.ts`.
- `TranscriptStabilizer.applyDisplayPolish(rawSegment: string, polishedSegment: string): StabilizedTranscriptSnapshot | null`.
- `TranscriptDisplayPolisher` in `src/main/transcription/transcriptDisplayPolisher.ts` subscribing to committed revisions when `performanceMode === 'quality'` and an SLM (`llama-cpp-gguf`) is active.

### Edge Cases & Failure Modes

- **Numbers or Scripture references altered:** `validateDisplayPolishDiff` verifies 1-to-1 ordered conservation of all numeric tokens (`/\d+/g`), number words, and canonical Bible book names; any change is rejected.
- **Unrelated word substitution / hallucination:** `validateDisplayPolishDiff` bounds both word-level edit distance (`<= 25%` of words) and character-level edit distance (`<= 20%` of normalized characters, plus per-substituted-word character distance guard) so semantic replacements like `"grace"` -> `"wrath"` are rejected.
- **No SLM installed or `balanced` / `low-power` mode:** `TranscriptDisplayPolisher` is a fast no-op (`0 ms`), leaving `display.committedText` equal to raw ASR.
- **Session reset while SLM polish is in-flight:** `TranscriptStabilizer.applyDisplayPolish` checks that `this.rawCommitted` still contains `rawSegment`; if the session was reset or stopped, the late result is discarded.

### Test Plan

- Unit test `validateDisplayPolishDiff`: accepts minor homophone/casing/punctuation/fragment cleanups; rejects altered verse digits, altered Bible book names, added/dropped clauses, and unrelated word swaps.
- Unit test performance-mode gating in `SherpaZipformerEngine` (`low-power` skips `WhisperSecondPassFinalizer`; `balanced` and `quality` run Pass 2) and `TranscriptDisplayPolisher` + `TranscriptStabilizer` (`quality` updates `display.committedText` only while preserving raw `retrieval.committedText` and archive persistence).
- Run `npm run typecheck`, `npm run lint`, and Jest suites in `..\versai-electron-ai`.

## Implementation Review

**Date:** 2026-11-22  
**Reviewer:** Independent `self` subagent (`49d2b0c9-66bd-4270-a71e-b86b3c8d011b`)  
**Verdict:** **PASS** (all 7 dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency)

### Verified Quality Gates

- `npm run typecheck`: PASS (`typecheck:node` and `typecheck:web` exited 0)
- `npm run lint`: PASS (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:920`)
- `npx jest tests/unit/transcription/transcriptPolishDiffGuard.test.ts tests/unit/transcription/transcriptDisplayPolisher.test.ts tests/unit/transcription/transcriptStabilizer.test.ts tests/unit/structuredGeneration/ --no-coverage`: PASS (12 suites, 53 tests passed)

## Completion Summary

- **Strict Diff Guard & Structured Task (`src/shared/transcription/transcriptPolishDiffGuard.ts`, `src/shared/structuredGeneration/tasks/transcriptDisplayPolish.ts`, `types.ts`, `taskRegistry.ts`, `taskJsonSchemas.ts`, `decision-manifest.v1.json`):** Implemented `validateDisplayPolishDiff(rawText, candidateText)` enforcing exact 1-to-1 ordered conservation of digits and number words, canonical Bible book conservation, parenthetical non-speech fragment rejection, and word/character Levenshtein distance bounds. Registered `'transcript-display-polish'` for `qwen3-0.6b` and `qwen3-1.7b`.
- **Unified System Performance Mode (`src/shared/transcription.ts`, `sherpaZipformerEngine.ts`, `transcriptionHost.ts`, `utilityProtocol.ts`, `utilityEntry.ts`, `settings.ts`, `driver.ts`, `GeneralSection.tsx`, `settingsSearch.ts`):** Wired `performanceMode` (`'low-power' | 'balanced' | 'quality'`) so `'low-power'` skips `WhisperSecondPassFinalizer` buffering/decoding, `'balanced'` runs Dual-Pass ASR, and `'quality'` runs Dual-Pass ASR plus asynchronous `'live-advisory'` SLM display polish.
- **Display-Only Polish Orchestration (`src/main/transcription/transcriptStabilizer.ts`, `src/main/transcription/transcriptDisplayPolisher.ts`, `src/main/ipc/handlers/transcription.ts`):** Separated `rawCommitted` from `polishedSegments` in `TranscriptStabilizer` so `applyDisplayPolish()` updates `display.committedText` only while keeping `retrieval.committedText`, `revision`, and `persistStabilizedRevision` bound to raw ASR output.
- **Tests Added:**
  - `tests/unit/transcription/transcriptPolishDiffGuard.test.ts` (5 tests)
  - `tests/unit/transcription/transcriptDisplayPolisher.test.ts` (3 tests)
