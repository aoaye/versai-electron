# AI-01 — Pre-Bake BGE-Small WEB Vector Index & Auto-Activate Semantic Search

## Design Review

**Date:** 2026-11-19  
**Verdict:** Proceed

### Blast radius

| Area                        | Files                                                                                                                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build / Pre-bake script     | `scripts/prebake-retrieval.mjs` (or `.ts` under `scripts/`), `package.json` (`prebake:retrieval`), `resources/models/retrieval/`                                                                                                              |
| Packaging                   | `electron-builder.yml` (`resources/**` already in `asarUnpack`; add `extraResources` entry for `resources/models/retrieval` so `process.resourcesPath` resolves reliably in packaged builds)                                                  |
| ML / Transformers env       | `src/main/ml/huggingfaceTransformers.ts`, `src/main/index.ts` (set `VERSAI_TRANSFORMERS_CACHE_DIR` + `VERSAI_BUNDLED_RETRIEVAL_DIR` env vars inherited by utility processes, plus `configureTransformersEnv` in `huggingfaceTransformers.ts`) |
| Retrieval manifest & driver | `src/main/retrieval/modelManifest.ts`, `src/main/modelManagerDriver.ts`, `src/main/retrieval/bundledArtifacts.ts` (new helper), `src/main/store.ts`                                                                                           |
| Startup orchestration       | `src/main/chunkGenerationDriver.ts` (`whenChunkGenerationIdle()` / completion hook), `src/main/index.ts` (`startRetrievalAutoActivation()` post-`renderer-ready`)                                                                             |
| Tests                       | `tests/unit/retrieval/bundledArtifacts.test.ts`, `tests/unit/retrieval/modelManifest.test.ts`, `tests/unit/retrieval/huggingfaceTransformers.test.ts`                                                                                         |

### Duplication check

- Reuse `InMemoryVectorIndex.seal()`, `validateVectorArtifactBuffer()`, `ModelManager.installArtifactFromBytes()`, and `activateRetrievalModel()` rather than writing custom `.vrsi` binary writers or SQLite importers.
- Reuse `importHuggingfaceTransformers()` in `src/main/ml/huggingfaceTransformers.ts` so both `transcription` and `retrieval` utility processes automatically inherit `env.cacheDir` and offline `localModelPath` configuration.

### Interface proposal

1. **Pre-bake script (`scripts/prebake-retrieval.mjs`):**
   - Reads `src/db/data/` (canonical verses & WEB texts — or initializes an in-memory/temp SQLite DB via `initDatabase` + `generateChunksForPivot` in `FULL_VERSE` order matching `listFullVerseCanonicalTextIds()`).
   - Downloads/loads `Xenova/bge-small-en-v1.5` (`dtype: 'q8'`), applies `bge-query` prefix (`Represent this sentence for searching relevant passages: `), embeds all 31,102 WEB `FULL_VERSE` rows in batches of 32, seals the `VRSI` `int8` matrix via `InMemoryVectorIndex.seal()`, writes `balanced-bge-small-en-web-384-int8.bin` + `manifest.json` (measured `rawByteCount` and `rawSha256`) and copies the quantized ONNX model files into `resources/models/retrieval/Xenova/bge-small-en-v1.5/`.
2. **Manifest update (`src/main/retrieval/modelManifest.ts`):**
   - Update `balanced-bge-small-en`'s `rawSha256` and `rawByteCount` to the measured pre-baked values (keeping `validateManifest` strict).
3. **Environment configuration (`src/main/ml/huggingfaceTransformers.ts`):**
   - Set `transformers.env.cacheDir` from `process.env.VERSAI_TRANSFORMERS_CACHE_DIR` (set by `src/main/index.ts` to `join(app.getPath('userData'), 'models', 'transformers')`).
   - When `process.env.VERSAI_BUNDLED_RETRIEVAL_DIR` exists, set `transformers.env.localModelPath` to it and prefer local bundled files (without breaking remote downloads for non-bundled models).
4. **Bundled artifact discovery & startup auto-activation (`src/main/retrieval/bundledArtifacts.ts`, `src/main/modelManagerDriver.ts`, `src/main/index.ts`):**
   - `resolveBundledRetrievalDir()` checks `join(process.resourcesPath, 'models', 'retrieval')` and dev fallback `join(app.getAppPath(), 'resources', 'models', 'retrieval')`.
   - Before `activateRetrievalModel('balanced-bge-small-en')`, if the bundled `.bin` exists and isn't yet installed in `userData/retrieval/artifacts/`, install it via `ModelManager.installArtifactFromBytes()` (verifying SHA-256) so `ensureIndexForModel` imports it in milliseconds without running 31k embeddings.
   - Default `desiredEmbeddingTier` in `src/main/store.ts` and `src/main/modelManagerDriver.ts` becomes `'balanced'`.
   - `src/main/index.ts` chains `startChunkGeneration()` → `startRetrievalAutoActivation()` post-`renderer-ready`, non-blocking and fail-safe (logs warning on error without crashing startup).

### Edge cases & failure modes

- **Offline first launch:** If `resources/models/retrieval/Xenova/bge-small-en-v1.5/` is present locally, `createTransformersEmbeddingEngine` must load from disk without network access.
- **Database not yet chunked:** `startRetrievalAutoActivation()` must wait for `FULL_VERSE` chunk generation (`listFullVerseCanonicalTextIds().length > 0`) before calling `activateRetrievalModel()`.
- **Corrupted or missing bundled `.bin`:** `installArtifactFromBytes` validates byte count and SHA-256; if missing or invalid, auto-activation logs a warning and leaves lexical/reference fallback intact (never crashes app).
- **Existing user with `desiredEmbeddingTier: 'fast'` or custom index:** If an active index is already loaded on disk (`indexService.getActive()`), auto-activation respects it instead of overwriting user preference.
- **Test environment (`jest` / no Electron):** `resolveBundledRetrievalDir()` and `configureTransformersEnv()` guard `app` / `process.resourcesPath` cleanly.

### Test plan

- Unit tests for `configureTransformersEnv` (`env.cacheDir` and `localModelPath` behavior).
- Unit tests for `bundledArtifacts.ts` (path resolution, installing valid bundled `.bin`, rejecting checksum mismatch, skipping when active index already exists).
- Unit tests for `modelManifest.ts` (`validateManifest` passes with measured pre-baked hash).
- Run `npm run typecheck`, `npm run lint`, and retrieval Jest unit suites.

## Implementation Review — Iteration 1

**Date:** 2026-11-19  
**Reviewer:** Independent `self` subagent (`11234bf6`)  
**Verdict:** `CHANGES_REQUIRED`

- **Passed (6/7):** `UX`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency` (`npm run typecheck` 0 errors, `npm run lint` 0 errors, `16/16` retrieval suites / `121/121` tests pass).
- **Finding 1 (Correctness — AC1):** `scripts/prebake-retrieval.mjs` cached HuggingFace downloads under `resources/models/retrieval/.cache/`, which `electron-builder.yml` would duplicate into packaged `models/retrieval`.
  - **Fix:** Moved `transformersCache` in `scripts/prebake-retrieval.mjs` to `.cache/transformers` and deleted `resources/models/retrieval/.cache/`.
- **Finding 2 (Edge cases, minor):** `autoActivateBundledRetrievalModel()` returned early if `service.getActive()` was truthy even if `activeModelId` was `null`.
  - **Fix:** Updated guard to `if (service.getActive() && manager.list().activeModelId)`.

## Implementation Review — Iteration 2

**Date:** 2026-11-19  
**Reviewer:** Independent `self` subagent (`2c04464c`)  
**Verdict:** **PASS** across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

- `npm run typecheck`: PASS (0 errors)
- `npm run lint`: PASS (0 errors; 2 pre-existing warnings in unrelated `App.tsx` and `useOutputPayloadSync.test.tsx`)
- `npx jest tests/unit/retrieval/ --no-coverage`: PASS (`16/16` suites, `121/121` tests)
- `npm run build`: PASS (`electron-vite build` succeeded)

## Completion Summary

- **Pre-baked `VRSI` index & bundled model:** Added `scripts/prebake-retrieval.mjs` (`npm run prebake:retrieval`) and generated `resources/models/retrieval/balanced-bge-small-en-web-384-int8.bin` (`11,943,232` bytes, SHA-256 `caa81676ddd94f6d473f76725d4f0230f33a2649f4d2ce35156984fc2516073e`) along with the quantized `Xenova/bge-small-en-v1.5` (`q8`) ONNX model. Updated `src/main/retrieval/modelManifest.ts` with the measured byte count and hash, and configured `electron-builder.yml` to package `resources/models/retrieval` under `extraResources` (`models/retrieval`).
- **Offline Transformers.js configuration:** Updated `src/main/ml/huggingfaceTransformers.ts` (`configureTransformersEnv`) and `src/main/index.ts` to set `VERSAI_TRANSFORMERS_CACHE_DIR` (`userData/models/transformers`) and `VERSAI_BUNDLED_RETRIEVAL_DIR` (`env.localModelPath`, `env.allowLocalModels = true`) so packaged builds never write to `node_modules/.cache` and run offline.
- **Zero-setup startup activation & Windows-safe filenames:** Added `indexKeyFileStem` in `src/shared/retrieval/types.ts` (replacing `|` with `_` in `.bin` filenames for Windows compatibility in `ModelManager` and `IndexService`), added `src/main/retrieval/bundledArtifacts.ts` and `autoActivateBundledRetrievalModel()` in `src/main/modelManagerDriver.ts` (invoked post-`renderer-ready` in `src/main/index.ts`), defaulted `desiredEmbeddingTier` to `'balanced'` in `src/main/store.ts` and `modelManagerDriver.ts`, and added `canonical_verses` fallback mapping in `indexBuildDriver.ts` / `retrievalEngine.ts` so the pre-baked index works even before a `WEB` translation pack is imported.
- **Measured offline query latency:** Verified `Xenova/bge-small-en-v1.5` (`q8`) offline query embedding + exact `int8` dot-product scan over all 31,102 rows in `47.2 ms` (returning row `26136`, John 3:16).
