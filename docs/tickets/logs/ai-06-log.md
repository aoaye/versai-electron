# AI-06 — Upgrade Adaptive Lyric Following with Live VAD Instrumental Mode & Semantic Matching

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Findings from Code Inspection

1. **VAD Instrumental Bridge (`src/main/lyricTracking/lyricTrackingHost.ts:60-67`):** `installVadLyricTrackingBridge()` is already wired to `VadPipeline.subscribeEvents` -> `coordinator.ingestVadEvent(event)`, and `lyricTrackingCoordinator.ts:329-336` transitions to `INSTRUMENTAL` after `instrumentalSilenceDelayMs` (`2000 ms`) and back to `TRACKING` on `speechStart`. We will add an explicit integration test in `lyricTrackingHost` / `lyricTrackingCoordinator` verifying sustained `speechEnd` -> `INSTRUMENTAL` -> `speechStart` -> `TRACKING`.
2. **Semantic Matching Adapter (`src/shared/lyricTracking/evidence/semanticAdapter.ts`, `src/main/lyricTracking/lyricTrackingHost.ts`):** `SemanticScoreAdapter.score(query, line)` is synchronous, while `LexicalEvidenceMatcher` is currently constructed in `lyricTrackingHost.ts:51` with `semanticEnabled: false`.
3. **UI-01 Tokens (`src/renderer/src/components/workspace/LyricFollowPanel.tsx`):** Lines `83–195` still use legacy `text-muted`, `text-foreground`, `bg-surface-elevated/80` classes instead of `UI-01` theme tokens (`text-text-primary`, `text-text-secondary`, `text-text-muted`, `bg-background-elevated`) and `Badge`.

### Blast radius

| Area                   | Files                                                                                                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Semantic Lyric Adapter | `src/main/lyricTracking/semanticLyricAdapter.ts` (new `SemanticLyricAdapter` implementing `SemanticScoreAdapter` with bounded async cache backed by `getModelManager().embedWithActive`)           |
| Coordinator Wiring     | `src/main/lyricTracking/lyricTrackingHost.ts` (pass `matcher: createLexicalEvidenceMatcher({ config: { semanticEnabled: true }, semanticAdapter })` + warm song lines asynchronously on song bind) |
| UI-01 Polish           | `src/renderer/src/components/workspace/LyricFollowPanel.tsx` (use `UI-01` theme tokens + `Badge` for mode indicator)                                                                               |
| Tests                  | `tests/unit/lyricTracking/semanticLyricAdapter.test.ts` (new), `tests/unit/lyricTracking/vadInstrumentalBridge.test.ts` (new)                                                                      |

### Duplication check

- Reuse `getModelManager()` (`src/main/modelManagerDriver.ts`) and `l2Normalize` (`src/shared/retrieval/quantize.ts`) rather than loading a second embedding model.
- Reuse `createLexicalEvidenceMatcher` and `SemanticScoreAdapter` (`src/shared/lyricTracking/evidence/`) without changing shared tracker/policy math.

### Edge cases & failure modes

- **Embedding engine not loaded / unavailable:** `SemanticLyricAdapter.score()` returns `null` immediately without throwing, and `LexicalEvidenceMatcher` falls back seamlessly to lexical + ordered-token scoring.
- **Unbounded cache growth:** Cap both `lineVectors` (max 512) and `queryVectors` (max 64) with FIFO eviction, and deduplicate in-flight embedding requests.
- **Blocking live ASR:** `score()` is purely an in-memory `Map` lookup + dot product (`< 0.01 ms`); embedding runs asynchronously via `embedWithActive(..., { supersedeKey: 'lyric-semantic' })` so it never blocks `ingestTranscript` or live ASR.

### Test plan

- Unit test `SemanticLyricAdapter`: returns `null` before warming or when engine unavailable, returns cosine similarity in `[0, 1]` once warmed, bounds cache size, and deduplicates concurrent warming.
- Unit test VAD `INSTRUMENTAL` bridge: `installVadLyricTrackingBridge` + `speechEnd` + silence timer -> `INSTRUMENTAL` -> `speechStart` -> `TRACKING`.
- Run `npm run typecheck`, `npm run lint`, `npm run benchmark:lyric-following`, and lyric-tracking Jest suites in `..\versai-electron-ai`.

## Implementation Review

**Date:** 2026-11-22  
**Reviewer:** Independent `self` subagent (`ac30c2cc-aacf-4bbb-a30c-56ed048a2b71`)  
**Verdict:** **PASS** (all 7 dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency)

### Verified Quality Gates

- `npm run typecheck`: PASS (`typecheck:node` and `typecheck:web` exited 0)
- `npm run lint`: PASS (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:897`)
- `npx jest tests/unit/lyricTracking/ tests/unit/shared/lyricTrackingCoordinator.test.ts --no-coverage`: PASS (4 suites, 30 tests passed)
- `npx jest tests/unit/workspace/lyricFollowPanel.test.tsx --no-coverage`: PASS (1 suite, 4 tests passed)
- `npm run benchmark:lyric-following`: PASS (10 cases; `lineAccuracy: 0.39`, `sectionAccuracy: 0.8`, `slideAccuracy: 0.8`, `abstentionRecall: 0.9655`)

## Completion Summary

- **VAD Instrumental Bridge (`src/main/lyricTracking/lyricTrackingHost.ts`):** Guarded `getLyricTrackingCoordinator()` so `installVadLyricTrackingBridge()` does not clobber a previously bound `VadPipeline` instance, preserving the `VadPipeline` -> `LyricTrackingCoordinator` (`speechEnd` -> `INSTRUMENTAL` after 2000 ms silence, `speechStart` -> `REACQUIRING` / `TRACKING`) bridge.
- **Non-Blocking Semantic Lyric Adapter (`src/main/lyricTracking/semanticLyricAdapter.ts`, `src/main/lyricTracking/lyricTrackingHost.ts`):** Implemented `SemanticLyricAdapter` implementing `SemanticScoreAdapter` with bounded caches (`MAX_LINE_CACHE = 512`, `MAX_QUERY_CACHE = 64`), in-flight deduplication, `supersedeKey: 'lyric-semantic'`, synchronous cached dot-product scoring (`null` on cache miss while warming asynchronously), and `SONG_STARTED` lyric line pre-warming. Wired into `getLyricTrackingCoordinator()` with `semanticEnabled: true`.
- **UI-01 Polish (`src/renderer/src/components/workspace/LyricFollowPanel.tsx`):** Updated panel styling to `UI-01` theme tokens (`bg-background-elevated`, `text-text-primary`, `text-text-secondary`, `text-text-muted`) and `Badge` for `lyric-follow-mode`.
- **Tests Added:**
  - `tests/unit/lyricTracking/semanticLyricAdapter.test.ts` (3 tests)
  - `tests/unit/lyricTracking/vadInstrumentalBridge.test.ts` (1 test)
