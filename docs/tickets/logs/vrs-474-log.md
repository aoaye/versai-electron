# VRS-474 Log

## Design Review (2026-12-26)

### Blast radius

- `src/shared/types.ts` — add optional `autoActivating?: boolean` to `RetrievalModelSnapshot`.
- `src/main/ml/huggingfaceTransformers.ts` — resolve bundled `models/retrieval` from `process.resourcesPath/models/retrieval` and `process.cwd()/resources/models/retrieval` when `VERSAI_BUNDLED_RETRIEVAL_DIR` is unset.
- `src/main/retrieval/modelManager.ts` — emit `this.emit(modelId, 'active', 1)` at the end of `activate()`.
- `src/main/modelManagerDriver.ts` — track `autoActivationInFlight` in `autoActivateBundledRetrievalModel()` and return `autoActivating` in `getRetrievalModelStatus()`.
- `src/renderer/src/stores/liveSuggestionStore.ts` — map `autoActivating: true` to `'building'` and subscribe to `window.api.retrieval.onModelInstallProgress` while enabled (unsubscribing on disable/reset) so `semanticStatus` updates automatically to `'ready'` once activation finishes.

### Duplication check

- Reuses existing `retrieval:model-install-progress` IPC channel (`ModelInstallProgressEvent`) and `onModelInstallProgress` preload listener; zero new IPC channels.
- Reuses existing `mapInstallPhaseToReadiness` and `SuggestionCardStrip` `'building'` copy (`"Preparing semantic search…"`).

### Edge cases & failure modes

- Startup race where `refreshSemanticStatus()` fires before `autoActivateBundledRetrievalModel()` finishes → shows `'building'` instead of latching `'unavailable'`.
- Auto-activation fails or returns `false` → `autoActivationInFlight` resets in `finally`, `'failed'` event (if thrown) triggers re-check, and UI honestly reports `'unavailable'`.
- Listener cleanup on `setEnabled(false)` / `reset()` → zero leaked IPC listeners.
- Subprocess missing `VERSAI_BUNDLED_RETRIEVAL_DIR` → falls back to `process.resourcesPath/models/retrieval` / `process.cwd()/resources/models/retrieval`.

### Test plan

- Unit tests covering `configureTransformersEnv()` fallback, `ModelManager.activate()` emitting `'active'`, `getRetrievalModelStatus()` reporting `autoActivating`, and `liveSuggestionStore.refreshSemanticStatus()` handling `autoActivating` → `'building'` and auto-refreshing on `'active'`.
- Run `npm run typecheck`, `eslint` on touched files, and targeted Jest suites.
- Run fresh independent read-only implementation review before committing and pushing directly to `origin/vrs-474`.

## Implementation Review

### Pass 1 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `3c106a9d-80da-42ac-a82d-343552a58252`):

- Flagged `ModelManager.activate()` emitting `phase: 'active'` unconditionally even during `loadEngineForIndexing()` before `indexReady` is true.
- Flagged `autoActivateBundledRetrievalModel()` returning `false`/throwing without broadcasting a terminal event (could leave UI stuck on `'building'`), and suggested a reference counter instead of a boolean.
- Flagged missing unit tests for `autoActivating`, `ModelManager.activate()` event emission, and `process.resourcesPath` fallback precedence.

### Pass 2 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `12cbca91-84e2-4fe8-8a85-bb242c5886c1`):

- All 6 code dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Architecture`, `Consistency`) passed.
- Requested two missing unit tests: `getRetrievalModelStatus().autoActivating` in-flight/settled + `phase: 'failed'` broadcast on failure, and `ModelManager.activate()` emitting `'active'` only when `indexReady` is true.

Fixes applied after Pass 2:

- Added `autoActivating` in-flight `true` → settled `false` + `'failed'` broadcast test in `tests/unit/retrieval/bundledActivationFallback.test.ts`.
- Added `tests/unit/retrieval/modelManagerActivateEvent.test.ts` verifying `'active'` emission when `indexReady[modelId] === true` and suppression during `loadEngineForIndexing()`.

### Pass 3 (2026-12-26) — `PASS`

Fresh independent read-only review (`research` subagent `1a0a3c88-7599-421c-975d-3cf4b00c122c`):

- **UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency:** ALL `PASS`.

## Completion Summary

Fixed the fresh-laptop startup semantic search race and offline model-path fallback:

- Updated `src/main/ml/huggingfaceTransformers.ts` (`configureTransformersEnv()`) to fall back to `process.resourcesPath/models/retrieval` and `process.cwd()/resources/models/retrieval` when `VERSAI_BUNDLED_RETRIEVAL_DIR` is unset (preserving explicit-env behavior).
- Updated `src/main/retrieval/modelManager.ts` to emit `phase: 'active', progress: 1` from `activate()` only when `this.state.indexReady[modelId] === true` (suppressing premature emission during `loadEngineForIndexing()`).
- Updated `src/main/modelManagerDriver.ts` with reference-counted `autoActivationCount`, exposing `autoActivating` on `getRetrievalModelStatus()` (`src/shared/types.ts`) and broadcasting `phase: 'failed'` if auto-activation finishes without activating.
- Updated `src/renderer/src/stores/liveSuggestionStore.ts` to map `autoActivating: true` to `'building'` (`"Preparing semantic search…"`) and subscribe to `onModelInstallProgress` (cleaned up on disable/reset when disabled) so the UI transitions automatically to `'ready'` or `'unavailable'`.
- Verified with `eslint` (0 errors, 0 warnings), `npm run typecheck` (exit 0), and Jest (`huggingfaceTransformers.test.ts`, `bundledActivationFallback.test.ts`, `liveSuggestionStore.test.ts` — 43/43 passed; `bundledActivationFallback.test.ts` + `modelManagerActivateEvent.test.ts` — 5/5 passed).
