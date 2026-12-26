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
