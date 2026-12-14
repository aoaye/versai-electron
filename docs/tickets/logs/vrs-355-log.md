# VRS-355 Implementation Log

**Ticket:** VRS-355 — Fix Ultra hybrid (`Nemotron → Parakeet`) utterance race, stabilizer overwrite, and CPU stalls  
**Branch:** `vrs-355`

---

## Design Review (2026-12-14)

- **Reviewer:** `86b32dd5` (`research`, `Model: 'pro'`)
- **Scope Verdict:** **Keep as one cohesive ticket** (utterance reconciliation across `PackedAsrEngine` + `TranscriptStabilizer` and dual-pass CPU/process isolation for `Nemotron → Parakeet` are causally coupled).

### 1. Root Causes Confirmed

1. **Utterance overwrite & missing text (`packedAsrEngine.ts:517-541`, `transcriptStabilizer.ts:29-30, 67-82`, `streamingDirect.ts:21-35`):** `finalizeOnline` suppresses Pass-1 `final`, leaving `U1` in `provisionalTail`; when `U2` starts, `TranscriptStabilizer` overwrites `activeUtterance` with `U2` (dropping `U1`), and when `U1`'s delayed Parakeet `final` resolves, `streamingDirect` clears `lastPartial = ''` (blanking `U2`). If `U1` emitted Pass-1 partials and both Pass-2 and fallback are empty, no retirement `final` is emitted.
2. **Boundary drift & rollover (`packedAsrEngine.ts:173-216, 384-387`):** Keeping `Nemotron` open across pauses can revise the last 1–2 boundary words of `U1` when `U2` arrives, causing `extractStreamDelta` Step 3 to drop/leak boundary words; `30 s` hard rollover can slice mid-word near `28–29 s`.
3. **CPU starvation & unbounded queue (`packedAsrEngine.ts:322, 514`, `parakeetOfflineDecoder.ts:9, 213`, `utilityEntry.ts`):** `Nemotron` (`numThreads: 2` synchronous on `transcriptionUtility`) + `ParakeetOfflineDecoder` (`PARAKEET_DEFAULT_NUM_THREADS = 4` in the same process at `NORMAL` priority) contend for CPU and DirectML/heap while `this.pendingFinal` chains unbounded PCM jobs with no deadline fallback.

### 2. Blast Radius & Proposal

- **`src/main/transcription/transcriptStabilizer.ts`:** Replace scalar `activeUtterance` with head-of-line `utteranceQueue` + `utteranceById` + bounded `finalizedUtterances` (`512`) so `U1` stays visible in `provisionalTail` alongside `U2` partials, commits strictly in `U1 → U2` order with monotonic `committedText` (`0` rewrites), and refreshes `this.policy` with `U2` on `U1` commit.
- **`src/main/transcription/packedAsrEngine.ts` & `parakeetOfflineDecoder.ts`:**
  - Emit `U1` end-of-utterance Pass-1 delta as `partial` before queuing Pass-2, and emit an empty retirement `final` when `emittedPass1 && !finalText`.
  - Add bounded Pass-2 backlog (`MAX_PENDING_SECOND_PASS_JOBS`, `MAX_PENDING_SECOND_PASS_SAMPLES`) + per-utterance `AbortController` deadline fallback to `fallbackText`.
  - Add pause-boundary soft rollover (`SOFT_ROLLOVER_SAMPLES = 22 * 16_000`) and 1–2 token boundary-shift recovery in `extractStreamDelta`.
  - Add `dualPassParakeetThreads()` in `parakeetOfflineDecoder.ts`.
- **`src/main/transcription/secondPassUtility.ts`, `transcriptionHost.ts`, `utilityEntry.ts`, `utilityProtocol.ts`, `electron.vite.config.ts`:** Isolate Pass-2 `ParakeetOfflineDecoder` into a `PRIORITY_BELOW_NORMAL` Electron `utilityProcess` connected via `MessageChannelMain` (`second-pass-port`) with `RemoteSecondPassFinalizer` and graceful fallback to in-process `ParakeetOfflineDecoder`.

### 3. Test Plan

- `tests/unit/transcription/transcriptStabilizer.test.ts`: `U1` + `U2` concurrent partials, out-of-order finality (`U2` before `U1`), empty retirement `final`, bounded `finalizedUtterances`.
- `tests/unit/transcription/packedAsrEngine.test.ts`: overlapping `U1 → U2 → U3` preservation (updating line 622), bounded Pass-2 queue & timeout fallback, boundary-shift `extractStreamDelta`, soft rollover, `dualPassParakeetThreads`, `resetBuffer`/`stop` cancellation.
- `tests/unit/transcription/transcriptionHost.test.ts` & `parakeetOfflineDecoder.test.ts`: `secondPassUtility` spawn/cleanup, graceful degradation to Pass-1 on worker exit, `AbortSignal` cancellation.

---

## Implementation Review

### Iteration 1

- **Reviewers:** `95d9835b` (all 7 dimensions) and `b324b507` (`bugbot` + `security-review`)
- **Verdict:** **CHANGES_REQUIRED**
- **Findings addressed:**
  1. `extractStreamDelta` Step 2.5 false-positive trim on `1 -> 2` contractions/compound expansions (`"I'm"` -> `"I am"`): constrained Step 2.5 to multi-word tail collapses (`prevTokens.length >= 2`, `candidateStart >= 1`) and added Step 2.6 (`N -> N` single-word revision guard).
  2. `RemoteSecondPassFinalizer.transcribe()` passing `[buffer]` transfer list on Electron `MessagePortMain.postMessage()` (Electron `postMessage` only accepts `MessagePortMain[]` in `transfer`, not `ArrayBuffer`): removed `[buffer]` transfer list and used structured-clone `samples.slice().buffer`.
  3. `secondPassUtility.ts` `MessagePort` validation: tightened `isSecondPassPortMessage` and `handleMessage` input validation (`init` non-empty `packDirectory`, `transcribe` `Float32Array`/`ArrayBuffer` view & positive finite `sampleRate`, bounded `abortedIds` at `256`).
  4. `TranscriptionHost.setCapturePaused(true)`: added `getTranscriptStabilizer().reset()` so pausing capture clears provisional/committed state cleanly.
  5. `utilityEntry.ts`: validated `raw.ports[0]` has `postMessage` before wiring `RemoteSecondPassFinalizer`.

### Iteration 2

- **Reviewers:** `76aa797d` (all 7 dimensions) and `41ad0fca` (`bugbot` + `security-review`)
- **Verdict:** **CHANGES_REQUIRED**
- **Findings addressed:**
  1. `packedAsrEngine.ts`: `resetBuffer()` now bumps `sessionGeneration` and resets `pendingSecondPassJobs = 0` / `pendingSecondPassSamples = 0`, while in-flight Pass-2 `finally` decrements only if `jobGeneration === this.sessionGeneration` so late Pass-2 completions from before `resetBuffer()` cannot underflow or corrupt post-reset counters.
  2. `packedAsrEngine.ts`: `enqueueParakeetFinal` now sets `hasFallback = this.id !== 'parakeet-tdt-en'`, exempting standalone `parakeet-tdt-en` from Pass-2 backlog drops and `secondPassTimeoutMs` fallback timeouts (which would otherwise drop audio because standalone Parakeet has no Pass-1 fallback).
  3. `packedAsrEngine.ts`: `finalizeOnline` emits short `< 560 ms` end-of-utterance `deltaText` as a `partial` before queuing Pass-2 so brief utterances remain visible immediately.

### Iteration 3

- **Reviewers:** `4783e5c7` (all 7 dimensions) and `6cbceb84` (`bugbot` + `security-review`)
- **Verdict:** **CHANGES_REQUIRED**
- **Findings addressed:**
  1. `transcriptStabilizer.ts`: added `readyFinal` guard against stale partial revisions arriving after an utterance has already been marked final.
  2. `remoteSecondPassFinalizer.ts`: added `30_000 ms` (`unref()`) timeout and prior-init cancellation in `init()`, plus `resetDecoder()` preserving the transferred `MessagePortMain`.
  3. `transcriptionHost.ts`: added `detach()` listener/process cleanup for `secondPassUtility` and telemetry listener wiring.
  4. `electron-builder.yml`: added `out/main/secondPassUtility.js` to `asarUnpack`.

### Iteration 4

- **Reviewers:** `dab63f6b` (all 7 dimensions — **PASS**) and `3cb933cb` (`bugbot` + `security-review` — **PASS** on security-review, **CHANGES_REQUIRED** on 1 defect + test coverage)
- **Findings addressed:**
  1. `transcriptStabilizer.ts`: added `windowStartMs` to `PendingUtterance` and spliced unseen non-empty `final` (`U1` with empty Pass-1) before later queued `partial` (`U2`) by `windowStartMs`, preserving `U1 -> U2` commit order instead of appending `U1` behind `U2`.
  2. `remoteSecondPassFinalizer.ts`: guarded `'result'` payload with `typeof msg.text === 'string' ? msg.text : ''`.
  3. `tests/unit/transcription/packedAsrEngine.test.ts`: added regression tests for empty-Pass-1 `U1 -> U2` `windowStartMs` ordering and standalone `parakeet-tdt-en` `secondPassTimeoutMs: 5` exemption.

### Iteration 5 (Final)

- **Reviewer:** `e4205d76` (`research`, `Model: 'pro'`, `bugbot` + `security-review` + all 7 dimensions)
- **Verdict:** **PASS** (UX: PASS, Correctness: PASS, Edge cases: PASS, Performance: PASS, Testing: PASS, Architecture: PASS, Consistency: PASS, Security Review: PASS)
- **Non-blocking observations:** `RemoteSecondPassFinalizer` `'result'` non-string fallback is verified by inspection; theoretical empty-Pass-1 + backpressure race is unreachable under normal speech (`4` jobs / `45 s`).

---

## Quality Gates

- **Prettier:** `npx prettier --write` on touched files — clean (0 changes on final pass).
- **`npm run typecheck`** (`typecheck:node` + `typecheck:web`): exited **0** (0 errors).
- **Targeted ESLint:** `npx eslint --max-warnings=0` on all 13 touched TS files (`electron.vite.config.ts`, `src/main/transcription/{packedAsrEngine,parakeetOfflineDecoder,remoteSecondPassFinalizer,secondPassUtility,transcriptStabilizer,transcriptionHost,utilityEntry,utilityProtocol}.ts`, `tests/unit/transcription/{packedAsrEngine,parakeetOfflineDecoder,transcriptStabilizer,transcriptionHost}.test.ts`) — exited **0** (0 warnings, 0 errors). _(Repo-wide `npm run lint` was skipped because it reports 5 pre-existing warnings in unrelated files.)_
- **Jest (`npx jest --maxWorkers=1`):** **16 suites, 100 tests passed, 0 failed**:
  - Batch 1 (8 suites, 76 tests, 8.845 s): `packedAsrEngine.test.ts`, `parakeetOfflineDecoder.test.ts`, `transcriptStabilizer.test.ts`, `transcriptionHost.test.ts`, `hostedTranscriptionEngine.test.ts`, `transcriptDisplayPolisher.test.ts`, `transcriptPersistService.test.ts`, `transcriptionHandlers.test.ts`.
  - Batch 2 (3 suites, 10 tests, 107.163 s): `liveTranscriptionReplay.test.ts` (`basic` WER 0.182, `standard` WER 0, `droppedFrames` 0), `worshipFollowHost.test.ts`, `SuggestionCardStrip.test.tsx`.
  - Batch 3 (5 suites, 14 tests, 7.487 s): `qualityRouting.test.ts`, `liveAsrProfiles.test.ts`, `asrPackInstaller.test.ts`, `inferenceProvider.test.ts`, `hybridReplay.test.ts`.
  - _(Note: Real-audio `Ultra` corpus replay in `scripts/live-transcription-benchmark/corpus.ts` requires downloaded `nemotron-en` + `parakeet-tdt-en` ONNX model packs not bundled in CI and was not executed in Jest.)_

---

## Completion Summary

- **Ordered Dual-Pass Stabilization (`src/main/transcription/transcriptStabilizer.ts`):** Replaced scalar `activeUtterance` with head-of-line `utteranceQueue` + `utteranceById` + bounded `finalizedUtterances` (`512`) and `windowStartMs` ordering. Overlapping `U1` and `U2` remain concurrently visible in `provisionalTail`, late `U1` finals (even with empty Pass-1) commit strictly before `U2`, `committedText` grows monotonically without overwrites, and empty `U1` retirements clear `streaming-direct` `lastPartial`.
- **Non-Blocking Pass-1/Pass-2 Orchestration (`src/main/transcription/packedAsrEngine.ts`):** Emits short `< 560 ms` / unseen `U1` end-of-utterance `deltaText` as `partial` before queuing Pass-2; exempts standalone `parakeet-tdt-en` from Pass-2 backlog drop/timeout (`hasFallback = this.id !== 'parakeet-tdt-en'`) while bounding `nemotron-en` Ultra (`4` jobs / `45 s`, per-job `AbortController` timeout); guards `resetBuffer()` counter decrements via `sessionGeneration`; recovers boundary word shifts in `extractStreamDelta` Step 2.5/2.6; and adds pause-boundary `SOFT_ROLLOVER_SAMPLES = 22 * AUDIO_SAMPLE_RATE`.
- **Isolated Low-Priority Pass-2 Process (`secondPassUtility.ts`, `remoteSecondPassFinalizer.ts`, `utilityProtocol.ts`, `utilityEntry.ts`, `transcriptionHost.ts`, `parakeetOfflineDecoder.ts`, `electron.vite.config.ts`, `electron-builder.yml`):** Isolated `ParakeetOfflineDecoder` into `secondPassUtility` running at `PRIORITY_BELOW_NORMAL` over `MessageChannelMain` (`second-pass-port`) with `dualPassParakeetThreads()`, validated IPC messages, `abortedIds` bounded at `256`, `30 s` init timeout, `samples.slice().buffer` structured clone, `setCapturePaused(true)` stabilizer reset, and `asarUnpack` packaging.
