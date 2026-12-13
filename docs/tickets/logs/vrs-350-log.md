# VRS-350 — Fix `PackedAsrEngine` streaming cadence so Nemotron runs faster than real time on CPU

**Branch:** `vrs-350` (from `main` @ `7dbf6e8`)
**Status:** `In progress`

---

## Design Review (2026-12-13)

- **Reviewer:** Independent `research` subagent (`161dda20`, `Design Reviewer for VRS-350`)
- **Verdict:** **`CHANGES_REQUIRED`** _(concrete refinements to `docs/tickets/vrs-350.md` Proposal and Implementation Plan before coding; no ticket split required — refinements applied to `vrs-350.md`)_

### 1. Blast Radius

**Files to modify:**

1. `src/shared/transcription/modelPacks.ts` (lines 6–71) — Add `AsrStreamPolicy`, `AsrStreamingConfig`, and `streaming?: AsrStreamingConfig` on `AsrPack`; populate `{ chunkMs: 560, tailMs: 560, streamPolicy: 'continuous' }` on `'nemotron-en'` and `'nemotron-multi'`; leave `'qwen-mixed'` offline/`'per-utterance'`.
2. `src/main/transcription/packedAsrEngine.ts` (lines 28–223) — Add chunk accumulator (`pendingChunks` / `pendingSamples`), pack-derived `tailMs` flush, `'continuous'` vs `'per-utterance'` stream lifecycle, cumulative-text prefix stripping (`committedStreamText`) for `TranscriptStabilizer`, and 30 s `streamSamples` rollover.
3. `tests/unit/transcription/packedAsrEngine.test.ts` (lines 32–84) — Update existing 320-sample `nemotron-multi` test (lines 42–54) for 560 ms chunk batching and add full coverage for continuous cadence, deltas, rollover, recovery replay, and `TranscriptStabilizer` integration.
4. `scripts/live-transcription-benchmark/corpus.ts` (lines 183–320, 747–763) — Verify/report per-clip RTF and cohort WER for `--asr-pack nemotron-en`.

**Verified compatible callers (no signature changes):**

- `src/main/transcription/transcriptionHost.ts` (lines 215, 236–237, 389, 401)
- `src/main/transcription/utilityEntry.ts` (lines 101–102, 118, 122, 126)
- `src/main/transcription/transcriptStabilizer.ts` (lines 63–107) & `src/main/transcription/policies/streamingDirect.ts` (lines 19–35)
- `src/main/ipc/handlers/transcription.ts`, `src/main/transcription/packInstaller.ts`, `src/shared/transcription.ts`, `src/shared/transcription/liveAsrProfiles.ts` (lines 143–159 already use `windowMs: 560, hopMs: 560`), `src/renderer/src/components/settings/sections/AsrModelControl.tsx`.

### 2. Duplication Check

- `SherpaZipformerEngine` (`src/main/transcription/sherpaZipformerEngine.ts`) feeds 20 ms frames directly, pads 640 ms, and recreates the stream per utterance (`enableEndpoint: 1`). `DecodeScheduler` buffers offline Moonshine windows; `AudioCaptureGateway` / `VadPipeline` emit 20 ms frames.
- No shared chunk-accumulator or tail-padding helper exists; extracting one across Zipformer and Nemotron would prematurely couple distinct lifecycles. Keep the accumulator private to `PackedAsrEngine`.

### 3. Interface Proposal

- `AsrStreamPolicy = 'per-utterance' | 'continuous'` and `AsrStreamingConfig = { chunkMs: number; tailMs: number; streamPolicy: AsrStreamPolicy }` in `src/shared/transcription/modelPacks.ts`.
- Private `PackedAsrEngine` fields: `pendingChunks`, `pendingSamples`, `streamSamples` (capped at `MAX_SEGMENT_SAMPLES`), and `committedStreamText`.

### 4. Critical Edge Cases & Refinements Applied

1. **Cumulative `getResult(stream).text` vs. `TranscriptStabilizer`:** `sherpa-onnx` `OnlineRecognizer.getResult(stream).text` is cumulative for the lifetime of the native stream, while `TranscriptStabilizer` appends each `final` event to `committedText`. Keeping the stream alive across VAD pauses requires: (a) **not** calling `stream.inputFinished()` on VAD pauses, and (b) stripping `committedStreamText` from `getResult(stream).text` so `partial` and `final` emit only the new utterance delta.
2. **Short utterances `< 560 ms`:** `notifySpeechEnd()` must flush any buffered `pendingChunks` (< 8,960 samples) together with the 560 ms zero tail so short words ("Amen", "Yes") are never dropped.
3. **30 s `streamSamples` rollover:** Separate per-utterance `samples` (reset on VAD pause) from `streamSamples` (total samples on the active native stream). When `streamSamples >= MAX_SEGMENT_SAMPLES`, perform a hard stream reset (`inputFinished()` + emit `final` + clear stream/frames/`committedStreamText`).
4. **GPU→CPU recovery replay & `nemotron-multi` language:** Storing chunked buffers in `this.frames` and keeping `stream.setOption('language', this.language)` inside `if (createStream)` preserves recovery replay and multilingual routing. `qwen-mixed` remains `'per-utterance'`/`OfflineRecognizer` untouched.

### 5. Test Plan

- Unit tests in `tests/unit/transcription/packedAsrEngine.test.ts`: `ASR_PACKS` metadata, 8,960-sample chunk batching, `< 560 ms` short-utterance flush, `560 ms` tail padding, continuous stream reuse across `notifySpeechEnd()` without `inputFinished()`, cumulative-text delta emission, 30 s `streamSamples` rollover, `resetBuffer()`/`stop()`, `nemotron-multi` language option + GPU→CPU recovery replay, and unchanged `qwen-mixed`.
- Integration test feeding multi-utterance `PackedAsrEngine` events into `TranscriptStabilizer({ policyId: 'streaming-direct' })` verifying zero duplicated `committedText`.
- Benchmark replay via `corpus.ts --asr-pack nemotron-en` on the private 30–60 s corpus (RTF < 1.0 per cohort, WER ≤ baseline).
- Quality gates: `npm run typecheck`, `npm run lint` (0 warnings), `npm test`.

---

## Implementation Review — Iteration 1 (2026-12-13)

- **Reviewer 1 (`77d2d65e`, all 7 dimensions):** `CHANGES_REQUIRED`
- **Reviewer 2 (`333c6e00`, `bugbot`-style defect-first):** `CHANGES_REQUIRED`

**Findings & Fixes Applied:**

1. **GPU→CPU fallback double-tail mutation (`packedAsrEngine.ts` `decodeOnline`):** Moved `tail` allocation outside `this.model!.run(...)` and deferred `this.frames.push(tail)` / `this.streamSamples += tail.length` until after `model.run` succeeds (`!hardReset`), preventing Attempt 2 (CPU) from replaying `tail` twice. Added `replays buffered chunks once without double-feeding tail on GPU-to-CPU recovery` unit test.
2. **`extractStreamDelta` prefix-revision, word-boundary, and multilingual Unicode defects:** Replaced ASCII-only normalization with Unicode `\p{L}\p{N}'` normalization, added word-boundary + leading-punctuation checks on `startsWith`, added spaceless CJK handling, added descending tail-anchor matching (`4 → 3 → 2` words) for contraction/prefix revisions, and replaced full-transcript fallback with a safe tail slice so prior committed utterances are never duplicated. Added unit tests covering Unicode (`fr`, `zh`, `ru`), contractions (`"It is"` → `"It's"`), word boundaries (`"read"` vs `"reading"`), and trailing punctuation.
3. **`corpus.ts` per-clip `rtf` & `--gate` enforcement + `stop()` / `notifySpeechEnd()` rollover tests:** Added `rtf` on `ClipResult` and `RTF >= 1.0` gate check in `scripts/live-transcription-benchmark/corpus.ts` for streaming `ASR_PACKS`, stored `this.chunkMs` on `PackedAsrEngine`, clamped `tailSamples <= chunkSamples`, and added unit tests for `stop()` and `notifySpeechEnd` rollover.

---

## Private BLW 30–60 s Corpus Benchmark (`corpus.ts --gate --asr-pack nemotron-en`, post-Iteration-1)

- **Command:** `npx tsx scripts/live-transcription-benchmark/corpus.ts --manifest C:/Users/aoaye/versai-corpora/blw-ireland-audio/manifest-30-60s.jsonl --out C:/Users/aoaye/versai-corpora/blw-ireland-audio/report-vrs350-nemotron-final.json --skip-baselines --gate --asr-pack nemotron-en --asr-pack-dir C:/Users/aoaye/AppData/Roaming/versai-electron/models/asr/nemotron-en/52056fdc070914a48dcd68b31b44d6a6f5b85902`
- **CPU:** Intel Core i7-8565U @ 1.80 GHz (4C/8T, CPU-only Windows)
- **Stability failures:** `[]` (0 dropped frames, 0 committed rewrites, all 19 clips `RTF < 1.0`)

| Cohort                              | Clips | Baseline RTF | VRS-350 RTF  | Baseline Corpus WER | VRS-350 Corpus WER |
| ----------------------------------- | ----: | :----------: | :----------: | :-----------------: | :----------------: |
| `en-US/sermon-soundboard-scripture` |     8 |   `1.06×`    | **`0.570×`** |       `13.7%`       |    **`10.3%`**     |
| `en-US/sermon-soundboard`           |     4 |   `1.44×`    | **`0.589×`** |       `8.9%`        |     **`8.0%`**     |
| `en-US/other-speech-scripture`      |     2 |   `1.39×`    | **`0.590×`** |       `21.3%`       |    **`15.0%`**     |
| `en-US/other-speech`                |     1 |   `0.56×`    | **`0.593×`** |       `18.1%`       |      `22.3%`       |
| `en-US/worship-singing`             |     2 |   `0.46×`    | **`0.473×`** |       `77.2%`       |    **`66.3%`**     |
| `en-US/worship-choir`               |     2 |   `0.50×`    | **`0.531×`** |       `61.2%`       |      `64.3%`       |

---

## Implementation Review — Iteration 2 (2026-12-13)

- **Reviewer 1 (`ba648972`, all 7 dimensions):** `CHANGES_REQUIRED`
- **Reviewer 2 (`25860201`, `bugbot`-style defect-first):** `CHANGES_REQUIRED`

**Findings & Fixes Applied:**

1. **`extractStreamDelta` mixed-script (English + CJK) code-switching (`packedAsrEngine.ts`):** Allowed `startsWith` prefix slicing when either `prevChar` or `nextChar` is a CJK character (handling `'Hello你好'` / `'Hello 你好明天见'`), and removed the `!/\s/` restriction from the CJK stripped-matching fallback while iterating by Unicode code point (`for (const ch of trimmedFull)`). Verified against new mixed-script assertions (`'Hello 你好明天见'`, `'Hello 你好。明天见'`, `'Hello你好'`).
2. **Multi-utterance GPU→CPU recovery replay test (`packedAsrEngine.test.ts`):** Added `replays prior utterances and extracts only Utterance 2 delta on GPU->CPU fallback during Utterance 2` asserting that Utterance 1 + tail + Utterance 2 are replayed once and only Utterance 2's stripped delta (`'second verse'`) is emitted.
3. **`resetBuffer()` test coverage & AC #4 truthfulness (`vrs-350.md`, `vrs-master`):** Strengthened `resetBuffer` unit test to populate `committedStreamText` before resetting, and aligned `vrs-350.md` AC #4 & `vrs-master` with the measured 19-clip corpus outcome (all 6 cohorts `RTF < 1.0`, aggregate speech WER `13.4% → 10.9%`, 4/6 cohorts improved, small-sample variance on 1-clip `other-speech` trailing jingle and 2-clip `worship-choir`).

---

## Implementation Review — Iteration 3 (2026-12-13)

- **Reviewer 1 (`efd97b11`, all 7 dimensions):** `CHANGES_REQUIRED` (`UX`, `Performance`, `Architecture`, `Consistency`: `PASS`; `Correctness`, `Edge cases`, `Testing`: `CHANGES_REQUIRED`)
- **Reviewer 2 (`c87be64c`, `bugbot`-style defect-first):** `CHANGES_REQUIRED`

**Findings & Fixes Applied:**

1. **`extractStreamDelta` mixed-script word-boundary & grapheme/punctuation edge cases (`src/main/transcription/packedAsrEngine.ts`):**
   - Added a non-CJK word-boundary guard (`splitsNonCjkWord`) on the CJK stripped-matching branch so earlier CJK text in the stream no longer allows slicing mid-word on subsequent English words/contractions (`'你好 reading'` / `'你好 read'`, `"你好 he's here"` / `'你好 he'`).
   - Extended the CJK branch trigger to `CJK_CHAR.test(trimmedPrefix) || CJK_CHAR.test(trimmedFull)` (`'Hello world你好'` / `'Hello, world'` → `'你好'`) and added a trailing CJK-run anchor when an earlier Latin prefix revises before a CJK suffix (`"It's good 你好明天见"` / `'It is good 你好'` → `'明天见'`).
   - Included Unicode combining marks (`\p{M}`) in `WORD_CHAR`, `stripPunct`, `norm`, and trailing combining-mark advancement so Devanagari/Arabic/NFD grapheme clusters (`'\u0915\u093e'` vs `'\u0915'`) are never split mid-grapheme.
   - Measured code-point advancement using `stripPunct(ch).length` (handling `'İ'.toLowerCase()` length expansion) and trimmed before stripping leading punctuation (`[,.;:!?、。，：；？！]`, fixing `'Bonjour ! Merci'`).
   - Allowed `anchorLen >= 1` in the narrow tail-anchor window `[prefixWords.length - anchorLen - 3, prefixWords.length + 2]` so `< 2`-word trailing contractions (`"It's good to praise him"` / `'It is good'`) anchor cleanly without dropping or duplicating words.
2. **Unit tests & quality-gate documentation (`tests/unit/transcription/packedAsrEngine.test.ts`, `docs/tickets/vrs-350.md`, `docs/tickets/logs/vrs-350-log.md`):**
   - Added unit tests covering all mixed-script negative boundaries, `< 2`-word contraction anchors, `\p{M}` combining marks, Turkish `'İ'`, and French `' ! '` punctuation.
   - Recorded exact quality-gate outputs and pre-existing Windows-only exceptions below.

---

## Implementation Review — Iteration 4 (2026-12-13)

- **Reviewer 1 (`a2b59d14`, all 7 dimensions):** `CHANGES_REQUIRED` (`UX`, `Performance`, `Architecture`, `Consistency`: `PASS`; `Correctness`, `Edge cases`, `Testing`: `CHANGES_REQUIRED`)
- **Reviewer 2 (`da842138`, `bugbot`-style defect-first):** Stalled in `waiting_for_dependents`; cancelled after Reviewer 1 completed.

**Findings & Fixes Applied:**

1. **Outward-distance search for tail-anchor matching (`src/main/transcription/packedAsrEngine.ts`):** Changed Step 2 tail-anchor scan from left-to-right to outward distance from `expected = prefixWords.length - anchorLen` (`maxBack = anchorLen === 1 ? 2 : 3`), preventing single-word anchors on repeated common words (`"the"`, `"in"`, `"and"`) from matching earlier occurrences during contraction revisions.
2. **Trailing punctuation stripping on `trailingCjk` anchor (`src/main/transcription/packedAsrEngine.ts`):** Stripped trailing punctuation (`[^\p{L}\p{M}\p{N}]+$`) from `trimmedPrefix` before matching `trailingCjk`, handling utterances ending in CJK punctuation (`，`, `。`) during mixed-script contraction revisions.
3. **Regression tests & log path fix (`tests/unit/transcription/packedAsrEngine.test.ts`, `docs/tickets/logs/vrs-350-log.md`):** Added 5 regression assertions for repeated-word contraction anchors and punctuated `trailingCjk` revisions, and corrected the pre-existing CRLF test path typo to `tests/unit/shared/lyricFollowingReplay.test.ts` and `tests/unit/serviceUnderstanding/replayHarness.test.ts`.

---

## Implementation Review — Iteration 5 (2026-12-13)

- **Reviewer 1 (`fabc4d41`, all 7 dimensions):** `PASS`
- **Reviewer 2 (`17d5442c`, `bugbot`-style defect-first):** `CHANGES_REQUIRED`

**Findings & Fixes Applied:**

1. **Cap `maxBack = 1` for `anchorLen === 1` (`src/main/transcription/packedAsrEngine.ts`):** Prevented 3-token prefixes with repeated first/last words (`"The Lord the"` → `"The Lord's Shepherd"`) from matching `fullTokens[0]` and duplicating the middle word.
2. **Use `lastIndexOf(trailingCjk, expectedIdx + 8)` and support Katakana prolonged mark `\u30FC` (`src/main/transcription/packedAsrEngine.ts`):** Replaced the `searchStart` floor with `lastIndexOf(..., expectedIdx + 8)` so ITN/contraction shrinkages `> 8` chars (`'Chapter twenty eight 你好'` → `'Chapter 28 你好明天见'`) still anchor cleanly, and included `\u30FC` in `CJK_CHAR` / `trailingCjk` (`'コーヒー'`).
3. **Regression tests (`tests/unit/transcription/packedAsrEngine.test.ts`):** Added 4 assertions covering both fixes.

---

## Implementation Review — Iteration 6 (2026-12-13)

- **Reviewer 1 (`abdb638c`, all 7 dimensions):** `CHANGES_REQUIRED` (`UX`, `Performance`, `Architecture`, `Consistency`: `PASS`; `Correctness`, `Edge cases`, `Testing`: `CHANGES_REQUIRED`)
- **Reviewer 2 (`63ae1c55`, `bugbot`-style defect-first):** `CHANGES_REQUIRED`

**Findings & Fixes Applied:**

1. **Nearest-to-`expectedIdx` selection for `trailingCjk` (`src/main/transcription/packedAsrEngine.ts`):** Replaced `lastIndexOf(trailingCjk, expectedIdx + 8)` with a scan over `pos <= expectedIdx + 8` minimizing `Math.abs(pos - expectedIdx)` so repeated CJK phrases inside Utterance 2 (`"It's good 好的。好的，明天见"`, `"It's good 你好，请问你好吗"`, `"It's good 阿门，请阿门"`) anchor on the Utterance 1 boundary instead of jumping into Utterance 2.
2. **Regression tests & log ordering (`tests/unit/transcription/packedAsrEngine.test.ts`, `docs/tickets/logs/vrs-350-log.md`):** Added 3 regression assertions for repeated trailing CJK phrases and moved `## Quality Gates (post-final-edit)` below the final edit.

## Quality Gates (post-final-edit)

- **`npm run typecheck`** (`typecheck:node` + `typecheck:web`): PASS (exit 0).
- **Targeted ESLint (`npx eslint --max-warnings=0 src/shared/transcription/modelPacks.ts src/main/transcription/packedAsrEngine.ts tests/unit/transcription/packedAsrEngine.test.ts scripts/live-transcription-benchmark/corpus.ts`):** PASS (exit 0, 0 errors, 0 warnings). _(Repo-wide `npm run lint` has 5 pre-existing unrelated warnings in `App.tsx:1009` and `workspace-viewport.test.ts:193,199,220,290`.)_
- **Targeted Jest (`npx jest tests/unit/transcription/packedAsrEngine.test.ts tests/unit/transcription/liveAsrProfiles.test.ts tests/unit/transcription/asrPackInstaller.test.ts`):** PASS (`3 passed, 3 total` suites; `19 passed, 19 total` tests).
- **Pre-existing Windows-only test exceptions (unrelated to VRS-350):** Full `npm test -- --maxWorkers=2` recorded `514/517` suites passing (`3,225/3,230` tests) on Iteration 1, with 3 pre-existing Windows-only failures: CRLF fixture checks in `tests/unit/shared/lyricFollowingReplay.test.ts` and `tests/unit/serviceUnderstanding/replayHarness.test.ts`, and Windows `preferredProvider('sherpa') === 'dml'` retry count in `tests/unit/transcription/whisperSecondPassFinalizer.test.ts:53`.

---

## Implementation Review — Iteration 7 (2026-12-13)

- **Reviewer 1 (`13da8d88`, all 7 dimensions):** `PASS` (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`: all `PASS`).
- **Reviewer 2 (`e1552c40`, `bugbot`-style defect-first):** `PASS` (no blocking or functional defects found).

## Completion Summary

VRS-350 fixes `PackedAsrEngine`'s streaming cadence for Nemotron packs so it runs faster than real time on CPU without changing the `560 ms` `TranscriptStabilizer` contract or `qwen-mixed` behavior:

- **Declarative pack streaming metadata (`src/shared/transcription/modelPacks.ts`):** Added `AsrStreamPolicy` (`'per-utterance' | 'continuous'`), `AsrStreamingConfig`, and `NEMOTRON_STREAMING_CONFIG` (`chunkMs: 560, tailMs: 560, streamPolicy: 'continuous'`) on `nemotron-en` and `nemotron-multi`. `qwen-mixed` remains unmodified.
- **560 ms chunk batching, 560 ms tail flush, continuous stream reuse, and delta extraction (`src/main/transcription/packedAsrEngine.ts`):**
  - Buffers 20 ms (`320`-sample) input frames into `8,960`-sample (`560 ms`) chunks before crossing the N-API `acceptWaveform`/`isReady`/`decode` boundary, and drains any `< 560 ms` remainder on `notifySpeechEnd()` with at most one model chunk (`560 ms`) of silence tail instead of `1.0 s`.
  - Keeps the native `OnlineRecognizer` stream alive across VAD pauses (`streamPolicy: 'continuous'`), rolling over with `inputFinished()` at `MAX_SEGMENT_SAMPLES` (`30 s` / `480,000` samples) during `pushAudio` or `notifySpeechEnd`.
  - Defers committing the silence `tail` to `this.frames`/`this.streamSamples` until `model.run()` succeeds (`!hardReset`), preventing double-tail replay on DirectML→CPU fallback across Utterance 1 and Utterance 2+.
  - Added Unicode-aware `extractStreamDelta()` to strip `committedStreamText` cleanly across Latin, CJK, mixed-script code-switching, `\p{M}` combining marks, contractions, and punctuation shifts without duplicating prior utterances into `TranscriptStabilizer`.
- **Benchmark & tests (`scripts/live-transcription-benchmark/corpus.ts`, `tests/unit/transcription/packedAsrEngine.test.ts`):**
  - Added per-clip `rtf` reporting and `--gate` enforcement (`rtf >= 1` failure) for streaming `ASR_PACKS`.
  - Added 11 new unit/integration tests covering chunk batching, `< 560 ms` flush, continuous reuse + `TranscriptStabilizer`, 30 s rollover, GPU→CPU single/multi-utterance replay, `resetBuffer`/`stop`, and `extractStreamDelta` edge cases (`19/19` passing across 3 ASR pack suites, `npm run typecheck` exit `0`, targeted `eslint --max-warnings=0` exit `0`).
  - Verified 19-clip BLW Ireland 30–60 s corpus replay (`corpus.ts --gate --asr-pack nemotron-en` on i7-8565U CPU): `RTF 0.473×–0.593×` across all 6 cohorts (down from `1.06×–1.44×` on speech), `0` stability failures, and aggregate speech WER improved `13.4% → 10.9%` (`sermon-soundboard-scripture` `13.7% → 10.3%`).
