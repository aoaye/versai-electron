# VRS-134 — Spike transcription backends against latency targets

## Design Review

**Blast radius:** Isolated nested package `scripts/transcribe-spike/` (harness, policies, adapters, throwaway Electron placement app). Tests under `tests/unit/transcribe-spike/`. Docs: this log, plan-document annotations, `docs/tickets/vrs-134.md`, `docs/tickets/vrs-master`. Config-only root `package.json` script. `.gitignore` for models/results. `electron-builder.yml` exclude so the spike is not packaged. `eslint.config.mjs` ignore for results/caches.

**Must not touch:** `src/main`, `src/renderer`, `src/shared`, `src/ai/index.ts` (empty stub stays empty). No root ML dependencies (`@huggingface/transformers`, whisper.cpp). `src/main/windowManager.ts` is read-only reference for output-window semantics.

**Duplication check:** No transcription, queue, AlignAtt, or LocalAgreement-2 code exists. Do not extract a production `TranscriptionEngine` — that is VRS-137. Do not import `ffmpegService`. Nested package, not an npm workspace.

**Interface proposal:**

- `SpikeConfig` JSON: family, model, runtime, policy, chunkMs, audioCtx, placement, queue capacity, optional two-tier pair, hardware tier metadata.
- Persistent `TranscriptionBackend`: `load()` once, `pushPcm()`, `onHypothesis()`, `stop()`.
- Bounded drop-oldest PCM queue reporting dropped audio-ms.
- Metrics JSON: sustained RTF, p50/p95 latency, WER (all / scripture / proper nouns), correction churn, peak RSS, CPU, model size, drops, AlignAtt capability, optional frame timings and two-tier consumer split.
- Covering matrix, not a full factorial.

**Edge cases:** missing models skip with `skipped-missing-model`; AlignAtt capability gaps recorded rather than silently dropped; approximated low/mid tiers labelled with `taskset` / CPU quota; synthetic WAV for CI vs scored sermon subset for WER; drop-oldest so stale-audio “low latency” cannot hide; two-tier metrics per consumer; process placement measured in a throwaway Electron window, not production `windowManager`.

**Test plan:** Jest unit tests with a fake backend covering queue overflow, LocalAgreement-2 LCP, VAD-gated decode-once, tagged WER, schema, and no per-utterance reload. Tiny committed WAV. Full model matrix is a manual `npm run spike:transcribe` and is not part of CI `npm test`.

**Scope check:** Proceed as one ticket. Covering matrix still hits every acceptance criterion without an n-way cartesian product.

**Verdict:** Proceed with implementation.

## Measurements (2026-08-18, post-review re-run)

**Hardware (high):** Intel Core Ultra 7 155H, 22 logical CPUs, ~14 GiB RAM. Approximated mid/low **applied** `taskset` (verified `Cpus_allowed_list=0-5` / `0-1`), not labels-only.

**Audio:** public-domain JFK sample (`fixtures/speech/jfk.wav`, ~11 s) for real ASR WER and clocked audio-to-update latency. Synthetic 12 s tone remains for VAD/queue tests only. No consented sermon corpus; tagged **scripture** WER on JFK is 0 because the reference has no scripture spans (not “perfect accuracy”). Tagged scripture/proper-noun WER is proven on the fake backend. Proper-noun rate on JFK was 1.0 (`Americans` missed).

**RTF** = sum(window decode ms) / audio ms. **Latency** = wall time of commit minus audio time of that window (clocked producer).

| Config                                                   | Tier         | Restriction      | RTF           | Latency p50/p95 ms | WER all | Status   |
| -------------------------------------------------------- | ------------ | ---------------- | ------------- | ------------------ | ------- | -------- |
| Transformers.js Whisper tiny.en LA-2 500 ms              | high         | none             | **1.13**      | 1159 / 1892        | 0.23    | fail-rtf |
| same                                                     | mid (approx) | `taskset -c 0-5` | **1.06**      | 1045 / 1387        | —       | fail-rtf |
| same                                                     | low (approx) | `taskset -c 0-1` | **1.06**      | 1319 / 1484        | —       | fail-rtf |
| Transformers.js Moonshine tiny stream 500 ms             | high         | none             | **0.38**      | 198 / 346          | 0.23    | ok       |
| same                                                     | mid (approx) | `taskset -c 0-5` | **0.35**      | 177 / 320          | —       | ok       |
| same                                                     | low (approx) | `taskset -c 0-1` | **0.35–0.39** | 153 / 323          | —       | ok       |
| Moonshine + embedding-contend worker                     | high         | none             | **0.57**      | 235 / **949**      | 0.23    | ok       |
| whisper-server tiny.en LA-2 500 ms, `audio_ctx` default  | high         | none             | **0.82**      | 413 / 435          | 0.23    | ok       |
| whisper-server tiny.en LA-2 2000 ms, `audio_ctx` default | high         | none             | **0.23**      | 402 / 444          | 0.23    | ok       |
| whisper-server tiny.en LA-2 2000 ms, `audio_ctx` 768     | high         | none             | **0.11**      | 199 / 221          | 0.23    | ok       |
| Moonshine VAD-gated 2000 ms (retrieval tier)             | high         | none             | **0.09**      | 216 / 247          | 0.23    | ok       |

Transformers.js ONNX cannot apply `audio_ctx` (fixed 30 s mel) — recorded as a runtime capability-gap. Trim is measured on whisper.cpp only, matched at 2000 ms chunks: 0.23 → 0.11 (~2×).

**AlignAtt:** status `capability-gap` on both Transformers.js and whisper.cpp (no during-decode cross-attention). Zero windows decoded. Not silently dropped.

**whisper.cpp packaging:** spike uses official `whisper-server` (model loaded once, windowed WAV POST). `nodejs-whisper` remains file-oriented and fights Transformers.js in one `node_modules`. Shipping in the Electron app still needs ABI rebuild, `npmRebuild: false` today, `asarUnpack`, ggml extraResources, conflict with better-sqlite3.

**Two-tier (real Moonshine):** display stream p50/p95 **224 / 335 ms**; retrieval VAD-gated WER **0.23** (same clip/model; scripture spans N/A). Sequential in the spike to bound RAM.

**Frame timing** (throwaway `BrowserWindow` + canvas, `ELECTRON_DISABLE_SANDBOX=1`, threshold 18 ms, comparable CPU spin in each placement):

| Placement       | Load                       | p50 ms | p95 ms | frames >18 ms |
| --------------- | -------------------------- | ------ | ------ | ------------- |
| main            | main-thread spin           | 6.9    | 7      | 0.48%         |
| renderer-worker | renderer `Worker` spin     | 6.9    | 7      | 0.46%         |
| utility-process | `utilityProcess.fork` spin | 6.9    | 7      | 0%            |

Peak RSS ~0.6–1.3 GiB during Transformers runs. ggml-tiny.en.bin = 77 MB.

## Decisions for VRS-137

1. **Model family.** Implement **Moonshine v2 streaming (tiny) first** for the English live path. Do **not** ship Transformers.js Whisper-tiny.en as the live engine: RTF ≥ 1 and audio-to-update p50 > 1 s on high-end hardware. Keep a **Whisper-family path** (prefer whisper.cpp with `audio_ctx` 768, not Transformers Whisper) as the Epic 30 multilingual escape. English-only live ASR is acceptable for v1 **only if VRS-125 also chooses an English pivot**; typed search is unaffected. The two tickets must not disagree.

2. **Decode policy.** Display: Moonshine **high-level windowed decode** at 500 ms (Transformers.js does not expose native streaming increments; that gap is recorded). Retrieval: **VAD-gated decode-once** at ~2000 ms. **Do not implement AlignAtt in VRS-137.** **Do not implement unbounded re-decode.** On a later whisper.cpp path, set **`audio_ctx=768`** (measured ~2× vs default at 2000 ms). ONNX Whisper cannot trim.

   2a. **Two tiers, not one.** Display Moonshine stream: p50/p95 224/335 ms on this clip (under §61 ~1 s). Retrieval VAD-gated WER 0.23 on JFK (sermon scripture WER unmeasured — no consented corpus).

3. **Runtime.** **`@huggingface/transformers` (ONNX) first** for Moonshine. Native whisper.cpp is **measured** (persistent `whisper-server`, RTF 0.82 at 500 ms / 0.11 at 2000 ms + `audio_ctx` 768) and is the better Whisper-family option, but v1 should not take the Electron native-addon packaging cost unless Epic 30 forces Whisper. Do not add ML deps to the app root until VRS-137.

4. **Process placement.** **Dedicated utility process**, never the output renderer. Comparable CPU load in main / renderer Worker / utilityProcess left paint p95 at 7 ms here; that does not license putting ASR on the compositor.

5. **Tier mapping / minimum spec.** Fast = Moonshine tiny (RTF ~0.38 high, ~0.35 on 2-core approx). Balanced = same (this model is not core-count bound here). Accurate = VAD-gated Moonshine or whisper.cpp `audio_ctx` 768, not Transformers Whisper-tiny.en. **Minimum spec:** offer live STT where Moonshine tiny RTF < 1; 2-core approx still qualifies. Whisper-tiny.en via Transformers.js is **not** offered.

6. **Concurrency with embeddings (VRS-127).** **Serialize with the display SLO.** Moonshine RTF stayed < 1 under a contend worker (0.38 → 0.57) but p95 latency rose 346 → 949 ms, crowding §61. Whisper Transformers is already fail-rtf.

## Implementation Review

### Iteration 1 — 2026-08-18 — CHANGES_REQUIRED

Independent [Bugbot](000203d3-3e22-42fd-90ce-9679588d24e1), [Security Review](e232333e-e948-4ad0-8b1f-d6e8750d8922), and [seven-dimension review](a30acdaf-9213-4e4c-8abe-3248065d406e).

| Reviewer         | Result                                                                                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security         | No medium+ issues. Spike isolated from production IPC/preload/SQL; excluded from electron-builder.                                                                                                                                 |
| Bugbot           | Multiple high findings: RTF `ok` unless `--realtime`; `taskset` never applied; worker/utility paint-only; whisper.cpp empty `transcribeWindow`; VAD-2000 never decoded; `audio_ctx` ignored; ACs marked complete without evidence. |
| Seven dimensions | Overall **CHANGES_REQUIRED**. Correctness, edge cases, testing, architecture, consistency failed. UX and Performance passed (no live-path work).                                                                                   |

Fixes in this iteration: persistent `whisper-server` (model loaded once, windowed PCM, `-ac` for `audio_ctx`); CLI respawns under `taskset`; clocked producer; RTF = sum(decodeMs)/audioMs with `fail-rtf` regardless of clock; hop VAD + EOS flush; audio-to-update latency when clocked; two-tier sequential on real Moonshine configs; embedding-contend worker; placement load in renderer Worker and `utilityProcess`; JFK speech fixture; AlignAtt `capability-gap` status; ACs unchecked until re-measured.

### Iteration 2 — 2026-08-18 — PASS (with one Bugbot medium)

Independent [Bugbot](263043a6-bf80-4559-9e34-1722c5bf7243), [Security Review](daf0defb-4329-4c86-8802-49cba2ac9664), and [seven-dimension review](e8d98860-e821-4915-8edc-a50825f9b424).

| Reviewer         | Result                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Security         | No medium+ issues.                                                                                                              |
| Seven dimensions | Overall **PASS**. Iteration-1 holes verified fixed in code and metrics JSON.                                                    |
| Bugbot           | One medium: VAD EOF flush ran only when `hypotheses.length === 0`, so trailing speech after an earlier pause was never decoded. |

Fix: flush remaining PCM when `inSpeech` or no hypotheses. Test: `VAD-gated decode flushes trailing speech at EOF even after an earlier pause`.

### Iteration 3 — 2026-08-18 — PASS

Independent [Bugbot](4aeb396b-8eb0-4138-b6ad-aeb54cc574cd), [Security Review](63cda684-f976-47c8-9d06-291e7906dac4), and [seven-dimension review](c1e00a11-290c-4cc3-aa7e-15530164d0fc).

| Reviewer         | Result                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Bugbot           | No bugs.                                                                                     |
| Security         | No medium+ issues. EOF flush is one bounded extra decode.                                    |
| Seven dimensions | Overall **PASS**. Quality gates: typecheck 0 errors, lint 0 warnings, 87 suites / 478 tests. |

## Completion Summary

Throwaway harness lives only under `scripts/transcribe-spike/` (excluded from electron-builder; not imported by `src/`). Jest covers queue, LA-2, hop VAD, EOF flush, tagged WER, AlignAtt gaps, two-tier, fail-rtf, clocked latency, missing-runtime skips, and taskset prefix parsing.

Measured on Intel Ultra 7 155H with JFK speech: Transformers.js Whisper tiny.en **fail-rtf 1.13** (p50 1159 ms); Moonshine tiny **RTF 0.38** (p50 198 ms); persistent whisper.cpp **RTF 0.82 / 0.11** (`audio_ctx` 768 at 2000 ms). Two-tier display 224/335 ms vs retrieval WER 0.23. Approximated 2-core Moonshine still RTF ~0.35. Plan §22.1, §27, and §61 annotated 2026-08-18.

VRS-137 should implement Moonshine tiny via Transformers.js first, two-tier display/retrieval, utility-process placement, serialize vs embeddings, and couple English-only to VRS-125.
