# VRS-351 Implementation Log

**Ticket:** VRS-351 — Add NVIDIA Parakeet-TDT 0.6B v2 INT8 as the high-accuracy local transcription pack and Pass-2 finalizer  
**Branch:** `vrs-351`

---

## Design Review (2026-12-13)

- **Reviewer:** `ca6129e3` (`research`, `Model: 'pro'`)
- **Verdict:** `CHANGES_REQUIRED` (design refinements needed before implementation; **do not split the ticket** — single cohesive scope comparable to VRS-343).

### 1. Verified Local & Upstream Pack Artifact Facts

- Upstream Hugging Face repo: **`csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8`** (note namespace is `csukuangfj/`, not `csukuangfj2/`).
- Pinned commit: `84b478d541cdbf0c296a7ab5f1e20a6f8f998114` (matches local copy at `C:\Users\aoaye\versai-corpora\blw-ireland-audio\models\sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8` byte-for-byte):
  - `encoder.int8.onnx`: `652282309` bytes, `92a10bd9c23936ea0566c29f963bc57c2a5df4261b6a8921c39abea66557ca8b`
  - `decoder.int8.onnx`: `7257753` bytes, `4d097bae3bac5c96018d5293ba39f1b657296102b142affda40378f38b020f41`
  - `joiner.int8.onnx`: `1739080` bytes, `77a29f3e5ac7d37074e0af465391b80f314015d5b97f0f90c6c7767f1d56f428`
  - `tokens.txt`: `9384` bytes, `ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d`
  - Total runtime pack size: `661,288,526` bytes (`631 MiB`).
- `sherpa-onnx-node@2.0.2` exposes `OfflineRecognizer.decodeAsync` (`node_modules/sherpa-onnx-node/non-streaming-asr.js:159-163`) and instantiates `modelConfig.transducer` + `modelType: 'nemo_transducer'` cleanly.

### 2. Blast Radius

- **Create:**
  - `src/main/transcription/parakeetOfflineDecoder.ts` (`ParakeetOfflineDecoder`, `splitAudioAtSilenceValleys`, `normalizePeakGain`)
  - `tests/unit/transcription/parakeetOfflineDecoder.test.ts`
- **Modify:**
  - `src/shared/transcription/modelPacks.ts` (`ASR_PACK_IDS`, `ASR_PACKS`, `attribution`, `operatorNote`)
  - `src/main/transcription/packFiles.json` (`parakeet-tdt-en` pinned revision + 4 files)
  - `src/shared/transcription.ts` (`secondPassPackDirectory?: string` on `TranscriptionConfig`, `flush?(): Promise<void>` on `TranscriptionEngine`)
  - `src/shared/transcription/liveAsrProfiles.ts` & `scripts/live-transcription-benchmark/profile-gates.v1.json` (`parakeet-tdt-en` offline `vad-gated-decode-once` / `cumulative-utterance` profile)
  - `src/main/ml/inferenceProvider.ts` (`SherpaModel.runAsync`) & `src/main/ml/inferenceDiagnostics.ts` (pack, threads, RTF metrics)
  - `src/main/transcription/whisperSecondPassFinalizer.ts` (export shared `SecondPassFinalizer` interface)
  - `src/main/transcription/sherpaZipformerEngine.ts` (async Pass-2 queue/cancellation/ordering, `lastPartial` refresh, `ParakeetOfflineDecoder` → `WhisperSecondPassFinalizer` fallback, `flush()`)
  - `src/main/transcription/packedAsrEngine.ts` (`this.id === 'parakeet-tdt-en'` offline delegation to `ParakeetOfflineDecoder` + `flush()`)
  - `src/main/ipc/handlers/transcription.ts` (attach `secondPassPackDirectory` when `parakeet-tdt-en` is installed, even if starting in `low-power`)
  - `src/renderer/src/components/settings/sections/AsrModelControl.tsx` & `src/renderer/src/components/settings/settingsSearch.ts`
  - `scripts/live-transcription-benchmark/corpus.ts` & `scripts/live-transcription-benchmark/README.md`
  - `docs/operator-manual/topics.json` & `docs/operator-manual/index.html`
  - Existing tests: `tests/unit/transcription/asrPackInstaller.test.ts`, `liveAsrProfiles.test.ts`, `packedAsrEngine.test.ts`, `sherpaZipformerEngine.test.ts`, `inferenceProvider.test.ts`, `tests/unit/ipc/transcriptionHandlers.test.ts`, `tests/unit/components/AudioSection.test.tsx`.

### 3. Duplication Check

- Reuse `createSherpaModel` (extended with `runAsync`), `stripNonSpeechTags`, and `reconcileDualPassText`.
- Export a single shared `SecondPassFinalizer` interface (`isAvailable`, `transcribe`, optional `dispose`) in `whisperSecondPassFinalizer.ts` implemented by both `WhisperSecondPassFinalizer` and `ParakeetOfflineDecoder`.
- Reuse `PackedAsrEngine` for standalone `'parakeet-tdt-en'` selection rather than creating a duplicate `TranscriptionEngine` class.
- Keep `AsrPack` attribution/operator notes in `modelPacks.ts` instead of duplicating strings in UI/diagnostics.

### 4. Key Edge Cases & Architectural Refinements Identified

1. **Async Pass-2 ordering & `provisionalTail` flicker (`SherpaZipformerEngine`):** Queue all `finalizeSegment` emissions behind `secondPassChain` when async Pass 2 is active so Utterance N+1 cannot commit before Utterance N; reset `this.lastPartial = ''` after delayed async `final` if `this.segmentOpen` so Utterance N+1 refreshes cleanly in `streamingDirect`.
2. **Cancellation & stale-result protection:** Pass `AbortSignal` + `sessionGeneration` guard into `ParakeetOfflineDecoder.transcribe` so `stop()`, `resetBuffer()`, and `low-power` toggles abort remaining chunks and discard stale results.
3. **`SherpaModel.runAsync`:** Create the stream inside `runAsync` so DirectML→CPU fallback recreates `OfflineRecognizer` on CPU and retries `decodeAsync` cleanly.
4. **Silence-valley splitting (`11–18 s`, `40 ms` frame) & peak gain normalization (`0.02 < peak < 0.75` → `0.85`, cap `5×`):** Normalize per split chunk into a new `Float32Array`; skip sub-`MIN_SECOND_PASS_SAMPLES` or all-zero trailing chunks; guard `NaN`/all-silence inputs.
5. **Balanced RTF expectation (AC #5):** Zipformer Pass 1 (`~0.17–0.24`) + Parakeet Pass 2 (`~0.17–0.26`) combine to `~0.35–0.45` total clip RTF, whereas Parakeet Pass 2 alone / standalone `--asr-pack parakeet-tdt-en` speech cohorts run at `0.17–0.27 <= 0.30` RTF (with 2 singing clips `choir-0712-L01/L02` previously measuring `0.56–0.65`). Log both Pass-2 RTF and total Balanced RTF.
6. **RAM footprint:** Balanced loads Zipformer + Parakeet (`~800 MB–1 GB`, skipping Whisper Tiny); Low Power disposes `ParakeetOfflineDecoder`; Quality uses Nemotron (`~650 MB`) without loading Parakeet.

### 5. Test Plan

- New `tests/unit/transcription/parakeetOfflineDecoder.test.ts` covering splitting (`< 11 s`, `11–18 s`, `> 18 s`, `> 69 s`, all-silence), peak normalization (`0`, `0.01`, `0.03` capped `5×`, `0.25`, `0.75`, `0.90`, non-mutating), `decodeAsync` serialization, `AbortSignal` cancellation, and missing-pack fallback.
- Extended unit/integration tests in `inferenceProvider.test.ts`, `asrPackInstaller.test.ts`, `liveAsrProfiles.test.ts`, `packedAsrEngine.test.ts`, `sherpaZipformerEngine.test.ts`, `AudioSection.test.tsx`, and `transcriptionHandlers.test.ts`.
- Live-presentation frame-time non-blocking check, `corpus.ts --asr-pack parakeet-tdt-en --gate`, and Balanced mode (Zipformer + Parakeet Pass 2) 19-clip BLW Ireland corpus benchmark.
- Quality gates: `npm run typecheck`, targeted `eslint --max-warnings=0`, `npm test`, and `node scripts/build-operator-manual.mjs --check`.

### Scope Refinement (2026-12-13, post-Design Review user alignment)

- Confirmed with user: instead of wiring `Zipformer (55% WER) → Parakeet` via `reconcileDualPassText` (where Zipformer hotword hallucinations could override Parakeet's 4.7–7.0% WER), VRS-351 wires `ParakeetOfflineDecoder` into `PackedAsrEngine` for:
  1. **Standalone `parakeet-tdt-en`** (`vad-gated-decode-once`, off-main-thread `decodeAsync`), and
  2. **`Nemotron → Parakeet` dual-pass** (`nemotron-en` streaming Pass 1 + `ParakeetOfflineDecoder` async Pass-2 full replacement on pause when `secondPassPackDirectory` is configured).
- Bundled `Zipformer + Whisper Tiny` remains untouched as the zero-download baseline.
- Replacing manual model selection in Settings UI with 4-tier automatic quality routing (`Basic` / `Standard` / `High` / `Ultra`, zero model names exposed, explicit user-consented pack downloads) is tracked in **VRS-353** (`Blocked by: VRS-351`).

---

## Private BLW 30–60 s Corpus Benchmarks (19 clips, Intel Core i7-8565U CPU-only Windows)

### 1. Standalone Parakeet (`corpus.ts --gate --asr-pack parakeet-tdt-en`)

- **Command:** `npx tsx scripts/live-transcription-benchmark/corpus.ts --manifest C:/Users/aoaye/versai-corpora/blw-ireland-audio/manifest-30-60s.jsonl --out C:/Users/aoaye/versai-corpora/blw-ireland-audio/report-vrs351-parakeet-standalone.json --skip-baselines --gate --asr-pack parakeet-tdt-en --asr-pack-dir C:/Users/aoaye/versai-corpora/blw-ireland-audio/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8`
- **Stability failures:** `[]` (0 dropped frames, 0 committed rewrites)
- **Peak RSS:** `918 MB`
- **Explicit verse references caught:** `3/3` (100% of manifest explicit refs: `svc-0201-L03`, `svc-0329-L02`, `svc-0329-L04`)

| Cohort                              | Clips | Corpus WER | Mean Clip WER |   RTF    |
| ----------------------------------- | ----: | :--------: | :-----------: | :------: |
| `en-US/sermon-soundboard-scripture` |     8 |   `8.9%`   |    `9.7%`     | `0.236×` |
| `en-US/sermon-soundboard`           |     4 |   `6.6%`   |    `6.5%`     | `0.220×` |
| `en-US/other-speech-scripture`      |     2 |  `13.8%`   |    `13.7%`    | `0.189×` |
| `en-US/other-speech`                |     1 |  `24.5%`   |    `24.5%`    | `0.168×` |
| `en-US/worship-singing`             |     2 |  `53.3%`   |    `53.6%`    | `0.143×` |
| `en-US/worship-choir`               |     2 |  `33.7%`   |    `33.7%`    | `0.147×` |

_(Note: Live desktop `VadPipeline` replay segments speech into short ~2–4 s utterances and clips low-energy word edges, producing `8.9% / 6.6%` WER vs `7.0% / 4.7%` in offline whole-clip silence-split evaluation, while keeping every cohort well below `0.30×` RTF.)_

### 2. `Nemotron → Parakeet` Dual-Pass (`corpus.ts --gate --asr-pack nemotron-en --second-pass-parakeet-dir ...`)

- **Stability failures:** `[]` (0 dropped frames, 0 committed rewrites)
- **Peak RSS:** `1,598 MB`
- **Explicit verse references caught:** `3/3` (100%)

| Cohort                              | Clips | Corpus WER | Mean Clip WER | Total RTF (Pass 1 + Pass 2) |
| ----------------------------------- | ----: | :--------: | :-----------: | :-------------------------: |
| `en-US/sermon-soundboard-scripture` |     8 |   `9.1%`   |    `10.0%`    |          `0.774×`           |
| `en-US/sermon-soundboard`           |     4 |   `8.0%`   |    `7.9%`     |          `0.795×`           |
| `en-US/other-speech-scripture`      |     2 |  `14.4%`   |    `14.4%`    |          `0.752×`           |
| `en-US/other-speech`                |     1 |  `25.5%`   |    `25.5%`    |          `0.648×`           |
| `en-US/worship-singing`             |     2 |  `48.9%`   |    `49.3%`    |          `0.569×`           |
| `en-US/worship-choir`               |     2 |  `36.7%`   |    `36.7%`    |          `0.584×`           |

---

## Quality Gates

- **`npm run typecheck`** (`typecheck:node` + `typecheck:web`): PASS (exit 0).
- **Targeted ESLint (`--max-warnings=0` on all 18 touched TS/TSX files):** PASS (exit 0, 0 errors, 0 warnings).
- **Targeted Jest (`parakeetOfflineDecoder.test.ts`, `inferenceProvider.test.ts`, `asrPackInstaller.test.ts`, `liveAsrProfiles.test.ts`, `packedAsrEngine.test.ts`, `transcriptionHandlers.test.ts`, `AudioSection.test.tsx`):** PASS (`7 passed, 7 total` suites; `62 passed, 62 total` tests).
- **Operator manual check (`node scripts/build-operator-manual.mjs --check`):** PASS (exit 0).

---

## Implementation Review — Iteration 1 (2026-12-13)

- **Reviewer 1 (`45de783c`, all 7 dimensions):** `CHANGES_REQUIRED` (`UX`, `Correctness`, `Performance`, `Architecture`, `Consistency`: `PASS`; `Edge cases`, `Testing`: `CHANGES_REQUIRED`)
- **Reviewer 2 (`97a4a80a`, `bugbot` + `security-review`):** `CHANGES_REQUIRED` (IPC security boundary & utility-worker forwarding verified `PASS`; flagged single-chunk abort/dispose leak and test gaps)

**Findings & Fixes Applied:**

1. **Single-chunk / final-chunk abort & dispose guard (`src/main/transcription/parakeetOfflineDecoder.ts`):** Added post-`runAsync` `if (this.disposed || !this.recognizer || signal?.aborted)` guard (plus early return inside `runAsync` callback) so cancelled/disposed `<= 18 s` decodes resolve `''` without mutating `lastRtf` or posting diagnostics. Also guarded invalid `sampleRate <= 0` / non-finite in `splitAudioAtSilenceValleys`.
2. **Diagnostics finite guard & `SecondPassFinalizer` interface typing (`src/main/ml/inferenceDiagnostics.ts`, `src/main/transcription/packedAsrEngine.ts`, `docs/tickets/vrs-351.md`):** Added `Number.isFinite(update.threads)` guard in `inferenceDiagnostics.ts`, typed `PackedAsrEngine.parakeet` / `createParakeet` against `SecondPassFinalizer`, and updated `vrs-351.md` `flush()` → `flushPending()`.
3. **Expanded unit & security test coverage (`parakeetOfflineDecoder.test.ts`, `packedAsrEngine.test.ts`, `transcriptionHandlers.test.ts`):** Added tests for multi-chunk join + all-zero chunk skip, single-chunk abort/dispose mid-decode, CPU `decodeAsync` failure catching, `inferenceDiagnostics` formatting/fallback preservation, unavailable `parakeet-tdt-en` / `secondPassPackDirectory` fallback, 30 s rollover + overlapping `Nemotron → Parakeet` utterances with `TranscriptStabilizer`, IPC stripping of renderer-supplied `packDirectory`/`secondPassPackDirectory`, `automaticQuality` wiring, and explicit `parakeet-tdt-en` install check.

---

## Implementation Review — Iteration 2 (2026-12-13)

- **Reviewer 1 (`227532c3`, all 7 dimensions):** `PASS` (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`: all `PASS`).
- **Reviewer 2 (`163f389e`, `bugbot` + `security-review`):** `PASS` (all Iteration 1 findings verified fixed; IPC security boundary, concurrency/cancellation, and audio prep verified sound).

## Completion Summary

VRS-351 integrates NVIDIA Parakeet-TDT 0.6B v2 INT8 (`parakeet-tdt-en`) as a verified downloadable pack and off-main-thread offline decoder wired into `PackedAsrEngine` for both standalone high-accuracy mode and `Nemotron → Parakeet` dual-pass finalization:

- **Pack registration & profiles (`src/shared/transcription/modelPacks.ts`, `src/main/transcription/packFiles.json`, `src/shared/transcription/liveAsrProfiles.ts`, `scripts/live-transcription-benchmark/profile-gates.v1.json`):** Pinned `csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8` at commit `84b478d541cdbf0c296a7ab5f1e20a6f8f998114` (`661,288,526` bytes / `631 MiB`, 4 files with SHA-256 checksums), added CC-BY-4.0/Apache-2.0 attribution and operator note, and registered offline `vad-gated-decode-once` / `cumulative-utterance` profile + gate.
- **`ParakeetOfflineDecoder`, `SherpaModel.runAsync`, & diagnostics (`src/main/transcription/parakeetOfflineDecoder.ts`, `src/main/ml/inferenceProvider.ts`, `src/main/ml/inferenceDiagnostics.ts`, `src/main/transcription/whisperSecondPassFinalizer.ts`):**
  - Exported shared `SecondPassFinalizer` interface (`isAvailable`, `transcribe`, `dispose?`).
  - Built `splitAudioAtSilenceValleys` (`O(N)` prefix sums, 40 ms energy frames in `[11 s, 18 s]`, guaranteeing `<= 18 s` chunks), `normalizePeakGain` (`0.02 < peak < 0.75 → 0.85`, capped `5×`, non-mutating), and `ParakeetOfflineDecoder` (`nemo_transducer`, 4 threads, serialized `decodeAsync` via `SherpaModel.runAsync` GPU→CPU fallback, `AbortSignal`/`dispose()` cancellation, and `threads`/`lastRtf` diagnostics).
- **Engine, IPC, UI, & docs (`src/main/transcription/packedAsrEngine.ts`, `src/main/ipc/handlers/transcription.ts`, `src/renderer/src/components/settings/sections/AsrModelControl.tsx`, `settingsSearch.ts`, `docs/operator-manual/`):**
  - Wired `PackedAsrEngine` for standalone `parakeet-tdt-en` (`flushPending()`, 30 s rollover, cancellation) and `Nemotron → Parakeet` dual-pass (Pass-1 560 ms streaming partials + async Pass-2 full replacement on pause, falling back to Nemotron text if Pass 2 is empty/unavailable).
  - Resolved `secondPassPackDirectory` exclusively in main IPC (stripped from renderer `configSchema`), surfaced download size/attribution/pause note in `AsrModelControl.tsx`, and drafted **VRS-353** (`Basic / Standard / High / Ultra` 4-tier automatic quality routing, removing manual model selection).
- **Benchmarks & quality gates:**
  - 19-clip BLW Ireland 30–60 s corpus (`corpus.ts --gate`, i7-8565U CPU): Standalone Parakeet `RTF 0.143×–0.236×`, `3/3` explicit verse refs, `0` stability failures (`8.9%` sermon-scripture / `6.6%` sermon-general / `33.7%` choir WER, `918 MB` RSS); `Nemotron → Parakeet` dual-pass `RTF 0.569×–0.795×`, `3/3` verse refs, `0` stability failures (`1,598 MB` RSS).
  - `npm run typecheck` (exit `0`), targeted `eslint --max-warnings=0` (0 warnings), `7/7` Jest suites (`62/62` tests), and `node scripts/build-operator-manual.mjs --check` (exit `0`) all passed.
