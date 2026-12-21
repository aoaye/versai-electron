# VRS-360 — Show honest loading state on Ultra startup and add continuous-speech cadence for Ultra (`Nemotron → Parakeet`)

## Design Review

**Reviewed against:** `main` (`c5330927`)
**Verdict:** **READY TO IMPLEMENT**

### 1. Blast Radius

- `src/renderer/src/stores/audioCaptureStore.ts`: add `transcriptionPhase: TranscriptionPhase` (default `'idle'`) and `setTranscriptionPhase`.
- `src/renderer/src/hooks/useLiveTranscription.ts`: set `'loading'` optimistically when `audioCaptureEnabled` becomes `true`, forward `status.phase` in `onStatus`, set `'idle'` on disable/unmount and `'error'` on `start()` failure, fall back to `result?.data?.phase ?? 'running'` if no status event arrived.
- `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx`: render `"Getting ready (loading speech model)…"` (`data-testid="live-transcript-loading"`) when `idle && enabled && !transcriptionError && transcriptionPhase === 'loading'` (checked before `capturing`), and show `'Loading model…'` in the header status badge during `'loading'` (e.g. mid-session tier switch).
- `src/main/transcription/whisperSecondPassFinalizer.ts`: add optional `isPending?(): boolean` to `SecondPassFinalizer`.
- `src/main/transcription/remoteSecondPassFinalizer.ts`: implement `isPending()` and guard `msg.type === 'ready'` against stale `ready` after `resetDecoder()`.
- `src/main/transcription/utilityEntry.ts`: start `remotePass2.init(...)` asynchronously without blocking `activeEngine.start(...)` / `'ready'`, passing `isPending: () => remotePass2.isPending()` into `createParakeet`.
- `src/main/transcription/packedAsrEngine.ts`: retain `this.parakeet` when `isAvailable() || isPending?.()`, latch `this.utteranceHasPass2` at utterance start (`!this.samples`), and reuse shared `trackSpeechCadence` (renamed from `trackParakeetCadence`) for Ultra continuous-speech rollover (`[10 s, 12 s]` micro-pause / hard cap).

### 2. Duplication Check

- `TranscriptionPhase` already exists in `src/shared/transcription.ts:80` and `TranscriptionHost` already emits `loading` / `running` / `error` / `idle`.
- Continuous-speech RMS/pause tracking already exists in `PackedAsrEngine.trackParakeetCadence` (VRS-356); rename to `trackSpeechCadence` and share with Ultra instead of duplicating.

### 3. Critical Edge Cases & Races Identified

1. **Premature Pass-2 disposal:** Without `isPending?.()`, `PackedAsrEngine.start()` sees `isAvailable() === false` and disposes `remotePass2`. Retaining `this.parakeet` while `isPending()` prevents this while still disposing synchronously unavailable decoders.
2. **Mid-utterance Pass-2 readiness:** Latching `this.utteranceHasPass2` at utterance start (`!this.samples`) ensures `utteranceFrames` always matches `this.samples` (no truncated zero-padded Pass-2 overwrite); the next utterance automatically engages Pass-2.
3. **Stale `ready` after `resetDecoder()`:** Guarding `msg.type === 'ready'` on `this.readyResolve !== undefined` prevents a stopped decoder from flipping back to `available = true`.
4. **Ultra continuous-speech rollover:** Clamping `remainingCap` to `ULTRA_ROLLOVER_MAX_SAMPLES` (12 s) and soft-flushing (`hardReset = false` until `>= SOFT_ROLLOVER_SAMPLES` 22 s) keeps `committedStreamText` / `extractStreamDelta` continuous with zero dropped/duplicated words while keeping `MAX_SEGMENT_SAMPLES` (30 s) intact for Standard/multilingual modes.

### 4. Test Plan

- `tests/unit/hooks/useLiveTranscription.test.tsx`: phase transitions (`idle` → `loading` → `running` → `error` → `idle`), stale `start()` cancellation, mid-session tier switch.
- `tests/unit/components/LiveTranscriptPanel.test.tsx`: `live-transcript-loading` placeholder and `'Loading model…'` header badge while `loading`, transition to `"Waiting for speech…"` when `running`.
- `tests/unit/transcription/packedAsrEngine.test.ts`: 48–60 s continuous Ultra speech rollover (micro-pause and 12 s cap), `hardReset` at `>= 22 s`, async Pass-2 warmup (mid-utterance readiness safety + Utterance 2 engagement), and `RemoteSecondPassFinalizer` stale `ready` guard.
- Non-regression: `liveTranscriptionReplay.test.ts` + `transcriptionHost.test.ts`.

## Implementation Review Log

### Pass 1

- **Reviewer 1 (7-dimension):** `PASS` across all 7 dimensions (independently verified `liveTranscriptionReplay.test.ts` 5/5 PASS).
- **Reviewer 2 (defect-first & concurrency):** `CHANGES_REQUIRED`
  - **Findings fixed after Pass 1:**
    - Added `initId` correlation to `SecondPassRequest` (`init`) / `SecondPassResponse` (`ready`) in `utilityProtocol.ts`, echoed in `secondPassUtility.ts`, and matched in `RemoteSecondPassFinalizer` (plus resetting `this.available = false` on re-init) so stale `ready` messages from an aborted/restarted `init` can never resolve a subsequent `init`.
    - Added `remotePass2?.resetDecoder()` on `start` failure and `secondPassFinalizer?.resetDecoder()` on `stop` in `utilityEntry.ts` to prevent orphaned Pass-2 warmup/decoders.
    - Hardened `useLiveTranscription.ts`: added `if (cancelled) return` in `onStatus`, ignored stale `'idle'` from prior effect's `stop()` while the new `start()` is loading, and added `.catch()` on `start()` so rejections set `'error'` rather than sticking on `'loading'`.
    - Expanded `packedAsrEngine.test.ts` and `useLiveTranscription.test.tsx` to cover all 3 fixes.

### Pass 2

- **Reviewer 1 (7-dimension):** **`PASS`** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).
- **Reviewer 2 (defect-first & concurrency):** **`PASS`** (0 blocking or non-blocking defects).

## Completion Summary

- Added `transcriptionPhase: TranscriptionPhase` (default `'idle'`) and `setTranscriptionPhase` to `useAudioCaptureStore` (`src/renderer/src/stores/audioCaptureStore.ts`) and wired it in `useLiveTranscription.ts` with stale-`'idle'` and rejection guards.
- Updated `LiveTranscriptPanel.tsx` to render `"Getting ready (loading speech model)…"` (`data-testid="live-transcript-loading"`) and header status `"Loading model…"` while `transcriptionPhase === 'loading'`, transitioning cleanly to `"Waiting for speech…"` once `'running'`.
- Made Pass-2 Parakeet initialization non-blocking in `utilityEntry.ts` with `isPending()` + `initId` correlation across `whisperSecondPassFinalizer.ts`, `remoteSecondPassFinalizer.ts`, `secondPassUtility.ts`, and `utilityProtocol.ts`, and latched `utteranceHasPass2` at utterance start in `packedAsrEngine.ts`.
- Shared `trackSpeechCadence` (renamed from `trackParakeetCadence`) with Ultra's `chunkSamples > 0` path for incremental 10–12 s continuous-speech rollover (200 ms micro-pause at `>= 10 s`, hard cap at 12 s, `hardReset` at `>= 22 s`).
- Verified with ESLint (0 errors/warnings on all 12 touched files), `typecheck:node` (0 errors), `useLiveTranscription.test.tsx`, `LiveTranscriptPanel.test.tsx`, `packedAsrEngine.test.ts` (42/42), `transcriptionHost.test.ts` (12/12), and `liveTranscriptionReplay.test.ts` (5/5).
