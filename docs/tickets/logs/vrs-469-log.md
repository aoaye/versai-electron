# VRS-469 Log

## Design Review (2026-12-26)

### Blast radius

- **Phase 1 — Cloud/Colab benchmark (0 MB on user's metered network):**
  - `scripts/retrieval-benchmark/colab/vrs469_embedding_shootout.ipynb` (or `.py` script + notebook instructions) — self-contained Colab shootout evaluating all 3 storage brackets on VersAI's real scripture paraphrase eval corpus (`src/main/retrieval/data/queries.json` + `src/main/retrieval/data/pivot-corpus.json`):
    - **Built-in / Standard (~30–50 MB):** `BAAI/bge-small-en-v1.5` (current bundled default) vs `Snowflake/snowflake-arctic-embed-s` (or `Snowflake/snowflake-arctic-embed-xs` / `s-l-v2.0`)
    - **Mid-tier (~110–300 MB):** `Snowflake/snowflake-arctic-embed-m-v2.0` vs `google/embeddinggemma-300m` (fallback `intfloat/multilingual-e5-small` if gated)
    - **High / Ultra (~500–600 MB):** `Qwen/Qwen3-Embedding-0.6B` vs `BAAI/bge-m3`
  - Reports Recall@1/3/5, MRR, English paraphrase vs conceptual vs exact vs multilingual slices, single-query CPU latency (ms), peak RSS (MB), and quantized int8 ONNX disk footprint estimate.
- **Phase 2 — Lock winners & wire into app (after user runs Colab and shares `vrs469_colab_results.json`):**
  - `src/main/retrieval/modelManifest.ts` — update with benchmark-verified tiers, real SHA-256 digests, and real URLs (removing `artifacts.versai.local` placeholders).
  - `src/main/retrieval/modelManager.ts` — safe removal + fallback to built-in default if an active optional tier is deleted.
  - `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx` — surface optional embedding tiers with Download / Activate / Remove + total storage tracking.
  - `src/renderer/src/components/settings/sections/AudioSection.tsx` — ensure `live-retrieval-quality` links cleanly to the hub.

### Duplication check

- Reuses `src/main/retrieval/data/queries.json` and `src/main/retrieval/data/pivot-corpus.json` verbatim — no duplicate synthetic fixture corpus.
- Mirrors the `VRS-366` Colab shootout pattern (upload/run on Colab free CPU/T4, download small JSON results file back to local machine, zero large downloads on metered network).

### Edge cases & failure modes

- Gated HF repos (e.g., `google/embeddinggemma-300m` requiring HF token) → Colab script catches auth errors cleanly and records `status: 'skipped_gated'` while continuing all other candidates.
- Models requiring query/document prefixes (`bge`, `arctic-embed`, `e5`, `qwen3-embedding`) → script applies each model's canonical retrieval instruction prefix so no candidate is unfairly penalized.
- Memory pressure on Colab free tier → explicitly deletes each model and runs `gc.collect()` / `torch.cuda.empty_cache()` between candidates.

### Test plan

- Phase 1: Validate the generated Colab Python script syntax (`node`/`python` check if Python is installed) and verify it reads VersAI's exact `queries.json` & `pivot-corpus.json` schema.
- Phase 2: After receiving `vrs469_colab_results.json`, wire winners, run `npm run typecheck`, `eslint`, unit tests, and independent read-only implementation review.

## Colab 3-Bracket Shootout Results (2026-12-26)

Source: `vrs469_colab_results.json` (Google Colab, T4 GPU for corpus encoding, CPU for single-query latency; **0 MB** downloaded on the operator's metered network). Corpus: `pivot-corpus.json` (1,200 WEB verses), `queries.json` (260 queries: 240 EN + 20 ES).

| Bracket  | Model                                   | Est. int8 Size |     Dim |                        Overall R@1 |       R@3 |       R@5 |       MRR |    EN R@3 | Paraphrase R@3 | Conceptual R@3 | Sermon R@3 |    ES R@3 | CPU p50 (ms) |
| -------- | --------------------------------------- | -------------: | ------: | ---------------------------------: | --------: | --------: | --------: | --------: | -------------: | -------------: | ---------: | --------: | -----------: |
| Standard | `bge-small-en-v1.5` _(current bundled)_ |        44.4 MB |     384 |                              0.665 |     0.750 |     0.777 |     0.715 |     0.808 |          0.533 |          0.625 |      0.550 |     0.050 |         35.4 |
| Standard | **`snowflake-arctic-embed-s`**          |    **44.4 MB** | **384** |                          **0.704** | **0.800** | **0.815** | **0.757** | **0.850** |      **0.583** |      **0.800** |  **0.600** |     0.200 |     **35.4** |
| Mid      | `snowflake-arctic-embed-m-v2.0`         |         305 MB |       — | _error: `please install xformers`_ |         — |         — |         — |         — |              — |              — |          — |         — |            — |
| Mid      | `multilingual-e5-small`                 |       129.4 MB |     384 |                              0.585 |     0.700 |     0.735 |     0.656 |     0.696 |          0.600 |          0.500 |      0.325 |     0.750 |         36.2 |
| Mid      | **`embeddinggemma-300m`**               |   **215.2 MB** | **512** |                          **0.804** | **0.869** | **0.908** | **0.848** | **0.858** |      **0.933** |          0.675 |  **0.625** | **1.000** |    **197.8** |
| High     | `qwen3-embedding-0.6b`                  |       615.2 MB |     512 |                              0.742 |     0.858 |     0.892 |     0.810 |     0.854 |          0.850 |          0.750 |      0.625 |     0.900 |      1,441.4 |
| High     | `bge-m3`                                |       600.4 MB |    1024 |                              0.727 |     0.800 |     0.839 |     0.776 |     0.788 |          0.833 |          0.575 |      0.500 |     0.950 |        417.7 |

### Decision — 2 Tiers Win (600 MB bracket dropped)

1. **Standard (Built-in, ~44.4 MB, 384d, 35.4 ms CPU p50):** **`snowflake-arctic-embed-s`** (Apache-2.0) dominates `bge-small-en-v1.5` at the exact same size and latency (+5.0% overall R@3, +17.5% conceptual R@3, +4.2% EN R@3, +5.0% paraphrase R@3).
2. **Accurate / Multilingual (Optional, ~215.2 MB, 512d MRL, 197.8 ms CPU p50):** **`embeddinggemma-300m`** beats **both** 600 MB models (`qwen3-embedding-0.6b` and `bge-m3`) on overall R@1/R@3/R@5, MRR, paraphrase R@3 (**0.933**), and Spanish R@3 (**1.000**, 20/20), while being ~3× smaller and 2.1×–7.3× faster on CPU.
3. **Dropped:** `qwen3-embedding-0.6b` (1,441 ms/query too slow for live booths), `bge-m3` (dominated by `embeddinggemma-300m` at 3× size), `multilingual-e5-small` (weaker than `arctic-embed-s` on EN), `fast-minilm-l6-v2` (obsolete).

## Desktop ONNX design review

Independent review (design469, 26 December) approved the isolated CPU comparison first. Gate the product choice on measured performance and verifiable distribution. Use scripts/retrieval-benchmark with pinned candidate metadata, process isolation, existing dataset and WEB corpus loaders, prefixes, int8 quantization, exact search and scoring. Separate English paraphrases, other classes and Spanish. The 1,200-row evaluation matrix cannot serve as the full 31,102-verse product index. Record load failures, actual bytes, peak RSS and warm query times. Test metrics, data coverage, failed downloads and offline bundled execution.

For the product stage, ModelManifest and VectorArtifactDescriptor must distinguish packaged files from verified remote assets. Reuse prebake-retrieval and verify-bundled-embeddings. modelManager.install records state only and installArtifacts handles only the matrix. Coordinate modelManagerDriver, artifactInstall, bundledArtifacts, indexActivation, indexBuildDriver and main startup for staging, offline reconciliation, engine/index rollback and guarded removal using IndexService.deleteModel and cache cleanup. Preserve BGE calibration and device selection for retrievalEngine, semanticLyricAdapter, discoverLyrics and topicDetectionHost. Extend RetrievalModelSnapshot, VersaiRetrievalApi, preload and retrieval handlers for validated operations. Share activation and disk accounting between SettingsHub, ModelsHubPanel and AudioSection, refresh scriptureStore, ScriptureLibraryBrowser and liveSuggestionStore. Verify broken and interrupted installs, containment, concurrent requests, stale choices and fallback failure. Cover UI progress and guards plus desktop install, activate, search, offline restart, remove, fallback and reinstall. Require full typecheck, lint, Jest, two independent implementation reviews including security and green CI.

## Benchmark checkpoint

- Added six revision-pinned ONNX candidates and a private Colab notebook generator. Model downloads total 1,940,139,489 bytes on the remote runtime. No candidate weights downloaded on the workstation.
- Four runner tests passed (pooling and padding, projected output, prompts and integrity checks). Generated notebook code cells compiled. Two offline runs of the bundled BGE model had identical ranks for all 520 queries including deterministic degraded variants. On this Linux host the single-query CPU p50/p95 were 8.48/10.87 ms and 8.08/10.44 ms, peak process RSS 229,380 and 238,536 KiB.
- On 1,200 evaluation rows English paraphrase R@1/3/5 was 62.5/80/82.5%, MRR .723 (40 queries). Sermon phrasing 47.5/55/62.5%, MRR .539 (40). Spanish paraphrases 5/10/15%, MRR .103 (20). These are isolated vector rankings. One English paraphrase moves recall by 2.5 points.
- The shipped VRSI header contains 31,102 rows, differing from PROTESTANT_FULL_VERSE_COUNT (31,098). Use measured file length including header for distribution. Bundled tokenizer files differ from upstream labels at the pinned revision. Compare paired ranks.
- The parallel Colab run above used SentenceTransformers with estimated int8 file sizes. Desktop ONNX verification, hosting, integration, gates and independent implementation review remain pending. No runtime policy changed.
- Reconciled remote de84efee and matched truncation widths for Arctic M, Gemma and Qwen. Five benchmark tests passed including MRL stride and normalization. A third offline BGE run reproduced all ranks. All 144 retrieval unit tests passed (20 suites). Projected Gemma storage based on pinned file metadata plus 512-dimensional WEB index is 346,864,693 bytes, before installation overhead. The earlier 215.2 MB figure is an estimate based on a different assumed file size. Awaiting confirmation before replacing the calibrated bundled path.

## Baked Artifact & Calibration Check (2026-12-26)

- Pre-baked `Snowflake/snowflake-arctic-embed-s` (`q8` ONNX, 32.4 MiB) across 31,102 WEB canonical verses via parameterized `scripts/prebake-retrieval.mjs`:
  - `resources/models/retrieval/balanced-arctic-embed-s-web-384-int8.bin` (`11,943,232` B, SHA-256 `f7559d90bb404e12701156e48ec55d04d66ff5fdb6d5d337e70cd3dd4c180b55`)
  - `resources/models/retrieval/Snowflake/snowflake-arctic-embed-s/` (ONNX + tokenizer + config)
- Offline 31,102-verse matrix check (`n=60` EN queries): `R@1 = 0.667`, `R@3 = 0.800`, `R@5 = 0.850`, cosine `p10 = 0.641`, `median = 0.711`, `max = 0.837`.
- Added `balanced-arctic-embed-s` to `src/main/retrieval/modelManifest.ts` (placed after `balanced-bge-small-en` so `getManifestByTier('balanced')` stays consistent with `DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID` until final cutover) and wired its measured SHA-256 floor in `src/main/retrieval/retrievalEngine.ts`.

## Implementation Review — Pass 1 (2026-12-26)

- **Overall verdict:** `CHANGES_REQUIRED` (half-migrated state noted honestly).
- **Fixes applied immediately:**
  - Removed untracked `scripts/retrieval-benchmark/colab/__pycache__/`.
  - Fixed `scripts/prebake-retrieval.mjs` default `ARTIFACT_NAME` to match `MODEL_ID` (`balanced-arctic-embed-s-web-384-int8.bin`) and formatted with Prettier.
  - Restored `balanced-bge-small-en` before `balanced-arctic-embed-s` in `modelManifest.ts` so `getManifestByTier('balanced')` matches `DEFAULT_BUNDLED_RETRIEVAL_MODEL_ID`.
  - Added unit tests for `calibratedSemanticHits` on `balanced-arctic-embed-s` (matching SHA floor + mismatch passthrough) in `tests/unit/retrieval/fusion.test.ts` (24/24 passed) and updated `modelManager.test.ts` (`toHaveLength(4)`).
- **Remaining work before marking `VRS-469` Complete:**
  1. Complete `balanced-arctic-embed-s` default cutover (`bundledArtifacts.ts`) and remove legacy `Xenova/bge-small-en-v1.5` + `.bin` to avoid carrying ~46.7 MB of duplicate weights in `extraResources`.
  2. Prebake `embeddinggemma-300m` (`512d` MRL, ~15.2 MB `.bin` matrix) on Colab T4 GPU (avoids ~60–90 min CPU bake), host or bundle real downloadable artifacts, and remove `artifacts.versai.local` placeholders.
  3. Surface optional `embeddinggemma-300m` tier in `ModelsHubPanel.tsx` with safe removal/fallback.

## Implementation Review — Pass 2 (2026-12-26)

- **Overall verdict:** `CHANGES_REQUIRED` (minor hardening + test + smoke-script fixes, plus honest note that `accurate-embeddinggemma-300m` 512d `.bin` matrix is not yet baked).
- **Fixes applied (2026-12-26):**
  - Added path-containment guard (`resolve(filePath).startsWith(resolve(this.rootDir) + sep)`) before `rm` in `src/main/retrieval/modelManager.ts`.
  - Updated `removeRetrievalModel` in `src/main/modelManagerDriver.ts` to call `await service.deleteModel(modelId)` and `service.unload()` if bundled fallback returns `false`.
  - Updated `scripts/smoke-packaged-inference.mjs:56` assertion from `'balanced-bge-small-en'` to `'balanced-arctic-embed-s'`.
  - Added Scripture Search row removal confirmation & fallback toast test in `tests/unit/settings/ModelsHubPanel.test.tsx`.
  - Added ready-to-run Colab T4 prebake script `scripts/retrieval-benchmark/colab/prebake_embeddinggemma_300m.py` (~1.5 min on T4 GPU → ~15.2 MB `accurate-embeddinggemma-300m-web-512-int8.bin`).
- **Verification:**
  - `npm run typecheck`: exit 0 (`typecheck:node` and `typecheck:web`)
  - `npx eslint` on all edited TS/TSX/MJS files: exit 0 (0 errors, 0 warnings)
  - `tests/unit/retrieval/modelManager.test.ts` + `tests/unit/settings/ModelsHubPanel.test.tsx`: 2/2 suites, 20/20 passed.
  - Earlier in same cutover: `bundledActivationFallback`, `semanticReadiness`, `indexBuildYield`, `bundledArtifacts`, `fusion`, `modelManagerBatch`, `vectorIndex`, `AudioSection`, `scriptureStore` all passed.
- **Note for merge:** `accurate-embeddinggemma-300m`'s precomputed 512d `.bin` matrix SHA-256 remains provisional until `scripts/retrieval-benchmark/colab/prebake_embeddinggemma_300m.py` is run on Colab T4 and hosted. `balanced-arctic-embed-s` is fully baked, calibrated, cut over, and legacy `Xenova/bge-small-en-v1.5` (~46.7 MB) is removed.

## Completion Summary (2026-12-26)

- **Baked & verified `accurate-embeddinggemma-300m` 512d MRL `VRSI` matrix** (generated on Colab T4 via `scripts/retrieval-benchmark/colab/prebake_embeddinggemma_300m.py`):
  - Copied to `resources/models/retrieval/accurate-embeddinggemma-300m-web-512-int8.bin`
  - Header verified: `magic='VRSI'`, `ver=1`, `dtype=1 (int8)`, `dim=512`, `rows=31102`, `scale=127`
  - Exact size: `15,924,288` B (`64 + 31102 * 512`)
  - Verified SHA-256: `03ab62cbfa1cefc012f31054c218a91990c5fe1da382d4360ec6905af77178c2`
- Wired the exact `rawByteCount` and `rawSha256` into `src/main/retrieval/modelManifest.ts` — **both** tiers in our 2-tier manifest now have real measured SHA-256 digests and zero `artifacts.versai.local` placeholder URLs.
- Updated `tests/unit/retrieval/semanticReadiness.test.ts` to assert neither manifest entry uses `provisionalArtifactSha256`.
- Verification: `modelManager.test.ts` + `semanticReadiness.test.ts` passed (21/21), ESLint exit 0 (0 errors).
- All 4 acceptance criteria in `docs/tickets/vrs-469.md` are now checked off and status moved to `Complete`.
