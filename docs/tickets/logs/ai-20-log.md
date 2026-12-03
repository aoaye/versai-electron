# AI-20 Implementation Log

## Design Review

### 1. Blast Radius

- **Shared types & preload bridge (`src/shared/`, `src/preload/`):**
  - `src/shared/liveSuggestions/types.ts`: Add `SpeakerMemoryHint`, `SpeakerMemorySuggestionEvent`, and optional `memoryHint?: SpeakerMemoryHint` on `SuggestionCardModel`.
  - `src/shared/types.ts`: Expose `speakerMemory?: { onSuggestion: (cb: (event: SpeakerMemorySuggestionEvent) => void) => () => void }` on `ElectronAPI`.
  - `src/preload/index.ts`: Wire `speakerMemory.onSuggestion` over IPC channel `'speakerMemory:suggestion'`.
- **Main process speaker-phase scripture memory (`src/main/speakerMemory/`):**
  - `src/main/speakerMemory/speakerMemoryIndex.ts` (new): Aggregates historical `DISPLAYED_SCRIPTURE` occurrences (`AI-09`) joined with `service_runs` (`status === 'ENDED'`), `diarization_runs` (`versionStatus === 'CURRENT'`), `speaker_clusters`, `speaker_assignments` -> `service_participants` -> `persons`, `service_timeline_segments`, and `loadRunClusterCentroids` (`AI-08`). Filters habitual scriptures appearing across `>= 2` prior services and ranks by `(phase match, priorServiceCount DESC)`.
  - `src/main/speakerMemory/liveSpeakerTurnMatcher.ts` (new): Accumulates ~3 s (`48_000` samples @ 16 kHz) of VAD-gated speech outside active songs, runs `SpeakerEmbeddingExtractor.compute(stream, false)` + `SpeakerEmbeddingManager.search({ v, threshold })` (and `cosineSimilarity` fallback), and looks up the speaker's top habitual scripture for the active phase.
  - `src/main/speakerMemory/speakerMemoryHost.ts` (new): Bridges `getVadPipeline()`, `getLyricTrackingCoordinator()` (song guard), `scheduleMl({ class: 'embedding' })` (lower priority than ASR `'asr'`), and `mainWindow.webContents.send('speakerMemory:suggestion', ...)`.
  - `src/main/ipc/handlers/audio.ts`: Call `installSpeakerMemoryBridge()` inside `installAudioPipeline()` alongside `installVadLyricTrackingBridge()`.
- **Renderer Live Suggestions (`src/renderer/src/`):**
  - `src/renderer/src/stores/liveSuggestionStore.ts`: Add `injectMemorySuggestion(event)` (hydrating and displaying the memory card when no direct spoken card is active) and ensure any incoming direct spoken reference (`runLiveSearch` with `hydratedCards.length > 0`) immediately supersedes any active `memoryHint` card.
  - `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`: Render a clear `"Memory Suggestion"` badge (`data-testid="suggestion-memory-badge"`) and speaker/phase context line (`Often used by <speaker>`) when `card.memoryHint` is set.
  - `src/renderer/src/hooks/useTranscriptionContext.ts`: Subscribe to `window.api.speakerMemory?.onSuggestion(...)` while audio capture is enabled.

### 2. Duplication Check

- Reuses `loadRunClusterCentroids` and `cosineSimilarity` from `src/main/speakerDiarization/clusterCentroidStore.ts` (`AI-08`).
- Reuses `resolveDiarizationModelPaths` from `src/main/speakerDiarization/sherpaSpeakerDiarizationRunner.ts` (`3D-Speaker` ONNX model).
- Reuses `getVadPipeline().subscribeEvents` / `subscribePcm` and `scheduleMl({ class: 'embedding' })` instead of creating a parallel audio queue or ML lock.
- Reuses `SuggestionCardStrip` and `useLiveSuggestionStore` instead of adding a second suggestion UI.

### 3. Interface Proposal

- `SpeakerMemoryHint` & `SpeakerMemorySuggestionEvent` in `src/shared/liveSuggestions/types.ts`.
- `buildSpeakerMemoryIndex` / `rankMemoryScriptures` in `src/main/speakerMemory/speakerMemoryIndex.ts`.
- `LiveSpeakerTurnMatcher` in `src/main/speakerMemory/liveSpeakerTurnMatcher.ts`.
- `installSpeakerMemoryBridge` in `src/main/speakerMemory/speakerMemoryHost.ts`.
- `useLiveSuggestionStore.injectMemorySuggestion` in `src/renderer/src/stores/liveSuggestionStore.ts`.

### 4. Edge Cases & Failure Modes

- Missing 3D-Speaker ONNX model or empty speaker memory index -> `LiveSpeakerTurnMatcher` stays idle/no-op with zero error banners and zero ASR latency impact.
- Active song (`lyricTracking` mode `'tracking'`/`'manual'` or `AGENDA_ITEM_DISPLAYED` song) -> resets/skips speech accumulation so choir/worship never triggers speaker memory.
- Direct spoken scripture arrives (`runLiveSearch` returns `hydratedCards.length > 0`) -> immediately supersedes any active `memoryHint` card in `cards` (even if `frozenRefId` would otherwise pin old cards).
- Fewer than 2 prior services (`priorServiceCount < 2`) -> excluded from proactive suggestions so one-off scriptures never spam the booth.
- `SpeakerEmbeddingExtractor.compute(stream, false)` always passes `enableExternalBuffer = false` for Electron sandbox safety.

### 5. Test Plan

- `tests/unit/speakerMemory/speakerMemory.test.ts` (new):
  - `buildSpeakerMemoryIndex` + `rankMemoryScriptures`: requires `>= 2` prior services, joins named `Person` + centroids + `DISPLAYED_SCRIPTURE` + active timeline phase, prioritizes phase-matching habitual passages.
  - `LiveSpeakerTurnMatcher`: buffers 3s VAD speech, skips during active song, extracts embedding (`compute(stream, false)`), matches via `SpeakerEmbeddingManager.search`, enforces per-turn/cooldown deduplication, and emits `SpeakerMemorySuggestionEvent`.
- `tests/unit/live/suggestionMemoryCard.test.tsx` (new or expanded in `tests/unit/components/`):
  - `useLiveSuggestionStore.injectMemorySuggestion` surfaces a badged `Memory Suggestion` card in `SuggestionCardStrip`, and a direct spoken scripture search immediately supersedes it.
- Run `npm run typecheck`, `npm run lint`, and targeted Jest suites.

## Implementation Review — Iteration 1

**Reviewer:** Independent fresh `self` subagent (`d7b6d6c4-726e-4c7c-bef0-c55e4837faa6`)  
**Verdict:** `PASS` across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`)

### Verified Evidence

- **`npm run typecheck`:** Exited `0` (`tsconfig.node.json` + `tsconfig.web.json`, 0 errors).
- **`npm run lint`:** Exited `0` (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:1001`).
- **Jest suites (`tests/unit/speakerMemory/`, `tests/unit/live/`, `tests/unit/speakerDiarization/diarizationNoIdentityInvariant.test.ts`):** Exited `0` — `8 passed, 8 total` suites, `41 passed, 41 total` tests (`Time: 10.546 s`).

## Completion Summary

### What Was Implemented

1. **Local Speaker & Service-Phase Scripture Memory Index:**
   - Added `src/main/speakerMemory/speakerMemoryIndex.ts` (`buildSpeakerMemoryIndex`, `rankMemoryScriptures`) to aggregate confirmed `DISPLAYED_SCRIPTURE` occurrences (`AI-09`) across completed services (`>= 2` prior services) joined with `diarizationRuns`, `speakerClusters`, active `speakerAssignments` -> `serviceParticipants` -> `persons`, `serviceTimelineSegments` (`phase`), and `AI-08` centroid vectors (`loadRunClusterCentroids`).
2. **Lightweight Live Voiceprint Turn Matcher & Bridge:**
   - Added `src/main/speakerMemory/liveSpeakerTurnMatcher.ts` (`LiveSpeakerTurnMatcher`) to buffer ~3 s (`48,000` samples @ 16 kHz) of VAD-gated speech outside active songs, extract a 3D-Speaker embedding (`SpeakerEmbeddingExtractor.compute(stream, false)`), match via `SpeakerEmbeddingManager.search`, enforce per-turn and 15 s cooldown deduplication, and emit `SpeakerMemorySuggestionEvent`.
   - Added `src/main/speakerMemory/speakerMemoryHost.ts` (`installSpeakerMemoryBridge`) wired into `src/main/ipc/handlers/audio.ts` (`installAudioPipeline`), scheduled on `scheduleMl({ class: 'embedding' })` so live ASR (`'asr'`) keeps priority, and pushing `'speakerMemory:suggestion'` over IPC.
3. **Preload & Renderer Memory Suggestion Card + Supersession:**
   - Added `SpeakerMemoryHint`, `SpeakerMemorySuggestionEvent`, and `SuggestionCardModel.memoryHint` in `src/shared/liveSuggestions/types.ts`, and exposed `window.api.speakerMemory.onSuggestion` in `src/shared/ipc/versaiApi.ts` and `src/preload/index.ts` (note: Design Review mentioned `src/shared/types.ts`, while `VersaiAPI` actually lives in `src/shared/ipc/versaiApi.ts`).
   - Wired `injectMemorySuggestion` and immediate direct-reference supersession in `src/renderer/src/stores/liveSuggestionStore.ts`, rendered the `"Memory Suggestion"` badge + speaker/phase attribution in `src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`, and subscribed in `src/renderer/src/hooks/useTranscriptionContext.ts`.
