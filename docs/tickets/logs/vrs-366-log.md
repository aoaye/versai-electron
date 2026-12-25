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
