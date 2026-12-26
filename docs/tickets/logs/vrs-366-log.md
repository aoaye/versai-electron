# VRS-366 Log

## Design Review (2026-12-25)

### Blast radius

- **Benchmark assets (isolated under `scripts/structured-generation-spike/`):**
  - `scripts/structured-generation-spike/fixtures/vrs366-authoring.json` (new) — 5-task authoring benchmark suite (song copy-edit/typo check, slide grouping, YouTube chapter titles, Study Guide / sermon notes + tags/series matching `VRS-434`, and anomaly/taxonomy classification).
  - `scripts/structured-generation-spike/src/benchmark-vrs366.mjs` (new) — standalone `node-llama-cpp` head-to-head runner comparing `granite-4.0-h-1b` vs `qwen3-1.7b` (`/no_think`) alongside a no-model deterministic baseline; records valid-JSON rate, schema validity, hallucination/drift checks, chatter leaks, download/file bytes, peak RSS, cold start, and latency.
- **Manifests & config (updated only after real model measurements complete):**
  - `src/shared/structuredGeneration/manifests/model-candidates.v1.json` — add `granite-4.0-h-1b` candidate metadata.
  - `src/shared/structuredGeneration/manifests/decision-manifest.v1.json` — record the winning single authoring SLM and retire `qwen3-0.6b` from song authoring.
  - `src/main/structuredGeneration/modelManifest.ts` — align runtime manifest with the final decision.

### Duplication check

- Reuses `scripts/structured-generation-spike/` as required by the ticket rather than adding a new scripts directory.
- Uses the exact `VRS-434` JSON schema (`mainTheme`, `keyPoints`, `coreScriptures`, `nextSteps`, `suggestedTags`, `suggestedSeries`, `discussionQuestions`, `topicalChapters`) so benchmark scores reflect real production prompts.

### Edge cases & failure modes

- Models not yet downloaded locally → runner supports `--granite <path>` and `--qwen <path>` (or env vars `GRANITE_GGUF`, `QWEN_GGUF`) and fails clearly with exact Hugging Face URLs and sizes rather than faking results.
- Thinking-tag leaks (`<think>...</think>`) from `qwen3-1.7b` → runner appends `/no_think` and explicitly counts any `<think>` chatter leak as a defect.
- Wording drift in `lyric-copyedit` → automated word-preservation check flags invented or dropped words.
- Missing JSON or markdown-fenced output → runner tracks both strict-JSON and extracted-JSON rates separately.

### Test plan

- Smoke-test `--baseline-only` mode to verify fixture integrity and deterministic scoring.
- Download/locate `granite-4.0-h-1b` (~859 MiB) and `qwen3-1.7b` (~1.1 GB) GGUF files and run the full head-to-head benchmark on this machine.
- Record raw metrics and winning model decision in `vrs-366-log.md` and manifests.
- Run `npm run typecheck`, `npm run lint`, and targeted structured-generation unit tests after any manifest update.

## Progress / Block (2026-12-25)

- Added `scripts/structured-generation-spike/fixtures/vrs366-authoring.json` and `scripts/structured-generation-spike/src/benchmark-vrs366.mjs`.
- Verified `--baseline-only` smoke check passed (`peakRssMb: 36`).
- **Blocked on Hugging Face outage:** Both `curl.exe` (`schannel`) and Node.js `fetch` (OpenSSL) experienced TLS connection resets against `huggingface.co`, and the site was unreachable in the browser as well.
- Preserved partial weights in scratch storage so downloads can resume immediately once Hugging Face recovers:
  - `granite-4.0-h-1b-Q4_K_M.gguf` — `670,228,134` bytes (~859.4 MB total)
  - `Qwen3-1.7B-Q4_K_M.gguf` — `668,728,086` bytes (~1.03 GB total)
- `decision-manifest.v1.json` and `modelManifest.ts` were intentionally left unchanged until real measurements complete.

## Live Benchmark Results (2026-12-26)

Ran `scripts/structured-generation-spike/src/benchmark-vrs366.mjs` (fresh `contextSize: 4096` per task, `temperature: 0`, `maxTokens: 512`, `node-llama-cpp`) against both downloaded `Q4_K_M` GGUF files. Raw JSON report: `scripts/structured-generation-spike/results/vrs-366-1798254503299.json`.

| Metric                  | `granite-4.0-h-1b` (`Q4_K_M`) |                 `qwen3-1.7b` (`/no_think`, `Q4_K_M`) | Deterministic Baseline |
| ----------------------- | ----------------------------: | ---------------------------------------------------: | ---------------------: |
| File size               |   **901,162,208 B (859 MiB)** |                           1,107,409,472 B (1.03 GiB) |                    0 B |
| Cold start              |                     13,614 ms |                                        **13,382 ms** |                   0 ms |
| Peak RSS                |                  **1,861 MB** |                                             2,233 MB |                  36 MB |
| Valid / strict JSON     |                       **5/5** |                                              **5/5** |                    0/5 |
| `<think>` leaks         |                         **0** |                                                **0** |                      0 |
| Beneficial              |                       **3/5** |                                              **3/5** | 1/5 (`slide-grouping`) |
| Harmful / dropped words |                         **0** | **1** (`slide-grouping` dropped `Summer`, `courses`) |                      0 |
| Total latency (5 tasks) |                **106,015 ms** |                                           150,022 ms |                   0 ms |

### Per-task breakdown

- **`lyric-copyedit`**: Granite 17.2 s (`ok`, preserved text, `changes: []`) vs Qwen3 42.9 s (`ok`, stuffed every lyric word into `changes`).
- **`slide-grouping`**: Granite 15.5 s (no drops, 6 lines instead of 2–3 slides) vs Qwen3 16.8 s (**harmful**: dropped 2 lines). Keep `slide-grouping` deterministic.
- **`youtube-chapters`**: Granite 23.9 s (`ok`, 6 chapters) vs Qwen3 19.2 s (`ok`, 3 chapters).
- **`study-guide-review`**: Granite 43.0 s vs Qwen3 64.5 s — both extracted `mainTheme`, `keyPoints`, `coreScriptures`, `nextSteps`, but both put `"Unshakeable"` into `mainTheme` instead of `suggestedSeries.name`.
- **`taxonomy-classification`**: Both 6.5 s (`["Grace", "Praise"]`, `anomaly: null`).

### Baseline decision

- **`granite-4.0-h-1b` (`Q4_K_M`, 859 MiB)** wins the ≤ 1.1 GB baseline shootout: **206 MB smaller, 372 MB lower peak RSS, 44 s faster overall (~29%), and 0 harmful lyric drops**.

## Colab 5-Model Shootout (2026-12-26)

Ran all 5 `Q4_K_M` GGUF candidates in Google Colab (`vrs366_colab_results.json`, 0 MB downloaded on metered connection):

| Model                  |       Size |      Cold |     Peak RAM |   Valid |  Strict |      OK |  Harm | `<think>` |       Total |
| ---------------------- | ---------: | --------: | -----------: | ------: | ------: | ------: | ----: | --------: | ----------: |
| **`granite-4.0-h-1b`** | **859 MB** |     1.4 s | **1,814 MB** | **5/5** | **5/5** | **4/5** | **0** |     **0** | **111.7 s** |
| `qwen3.5-2b-nothink`   |   1,332 MB | **1.2 s** |     2,254 MB |     5/5 |     5/5 |     4/5 |     0 |         0 |     152.2 s |
| `qwen3-1.7b-nothink`   |   1,056 MB |     1.5 s |     2,603 MB |     5/5 |     0/5 |     3/5 |     1 |         5 |     104.3 s |
| `granite-4.0-micro`    |   2,002 MB |     2.9 s |     4,906 MB |     5/5 |     5/5 |     3/5 |     0 |         0 |     282.6 s |
| `granite-4.2-3b`       |   2,140 MB |    10.4 s |     4,915 MB |     0/5 |     0/5 |     0/5 |     5 |         1 |     909.5 s |

## Completion Summary

- **Locked winner:** **`granite-4.0-h-1b` (`Q4_K_M`, 859 MiB, Apache-2.0)** in `decision-manifest.v1.json`, `model-candidates.v1.json`, and `modelManifest.ts` for `lyric-copyedit`, `anomaly-classification`, `taxonomy-suggestion`, and `note-sermon-consolidate`.
- **Kept deterministic:** `lyric-formatting` and `slide-grouping` (all 5 SLMs returned 6 single-line slides on `slide-grouping`).
- **Retired:** `qwen3-0.6b` (`approvedTasks: []`), `qwen3-1.7b` (`<think>` leaks + dropped lyrics), `granite-4.0-micro` (4.9 GB RAM, 3/5), `granite-4.2-3b` (0/5 valid JSON in thinking mode, 15 min).
- **Runner-up noted:** `qwen3.5-2b` (`Q4_K_M`, 1.33 GB, Apache-2.0) kept in `model-candidates.v1.json` as the best optional higher-quality ≤ 1.5 GB contender (slightly nicer `mainTheme` and preserved `\n` newlines, at +473 MB / +440 MB RAM / +40.5 s).
