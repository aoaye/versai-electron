# VRS-127 Log

## Design Review

**Verdict:** Proceed as one ticket. Scope is coherent: manifest + staged artifact install + production `EmbeddingEngine` + IPC for list/install/activate/progress. Do **not** implement VRS-128’s binary index or SQLite mapping here. Do **not** ship polished Settings chrome beyond the IPC surface needed to satisfy “operator can install and activate a tier”.

**Date:** 2026-08-19

### Blast radius

| Area                                                                  | Impact                                                                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/shared/retrieval/types.ts`                                       | `ModelTier`, `ModelManifest`, `VectorArtifactDescriptor`, `IndexKey`, install/active status |
| `src/shared/retrieval/prefixes.ts`                                    | Add `gemma-retrieval` convention                                                            |
| `src/main/retrieval/embeddingEngine.ts`                               | Keep interface; add `appliesPrefixes` so harness avoids double-prefix                       |
| `src/main/retrieval/modelManifest.ts`                                 | Committed Fast/Balanced/Accurate shortlist                                                  |
| `src/main/retrieval/artifactInstall.ts`                               | Staged checksummed raw install (shared with VRS-128 later)                                  |
| `src/main/retrieval/transformersEmbeddingEngine.ts`                   | Transformers.js ONNX wrapper (`dtype: 'q8'`), optional dep                                  |
| `src/main/retrieval/modelManager.ts`                                  | Download/install/activate state machine; active-vs-desired; embed epoch                     |
| `src/main/store.ts` / `AppSettings`                                   | Persist `desiredEmbeddingTier`                                                              |
| `src/main/ipc/handlers/retrieval.ts` + preload + `VersaiRetrievalApi` | list/install/activate/progress                                                              |
| `scripts/retrieval-benchmark/src/transformersEngine.ts`               | Re-export production module                                                                 |
| `tests/unit/retrieval/`                                               | Prefix, install, atomic switch tests                                                        |

### Duplication

- Reuse `EmbeddingEngine`, `applyEmbeddingPrefix`, `maybeTruncate` / MRL.
- Promote nest CLI transformers engine into main; nest becomes a thin re-export.
- Mirror bible/media progress IPC and autosave temp→verify→rename.
- No transport envelope (VRS-125 rejected compression).

### Interfaces

- `ModelManager`: `list()`, `install(modelId)`, `activate(modelId)`, `getActiveEngine()`, `getInstalledArtifactPath(indexKey)`, `setIndexReady(modelId, ready)` (VRS-128 handoff).
- Activation: model install alone never claims search-active; `active` requires model ready **and** index-ready flag (VRS-128 sets true after import; tests may stub ready).
- IPC: `retrieval:listModels`, `retrieval:installModel`, `retrieval:activateModel`, `retrieval:getModelStatus`, push `retrieval:model-install-progress`.

### Edge cases

Corrupt/truncated/interrupted install leaves prior active untouched. In-flight embeds use an epoch so each call finishes on old or new engine. Wrong `IndexKey` never activates. Double-prefix avoided via `appliesPrefixes`. Offline/URL failure fails closed.

### Test plan

Unit: Gemma/BGE/none prefixes; MRL 768→512; staged install happy/corrupt/interrupt; atomic switch epoch; manifest validation; artifact path handoff. No HF download in CI. Harness/hash tests remain green.

### Scope

One ticket. No VectorIndex, no Settings Hub polish, no transport decode.

### VRS-128 activation contract

`ModelManager` owns the active **engine** pointer. VRS-128 owns index readiness. `activate(modelId)` loads the engine and flips `activeModelId` only when `indexReady[modelId] === true` **or** when no artifact is expected and the caller is engine-only (tests). For production search, VRS-128 calls `setIndexReady` after importing the precomputed matrix (or building one), then `activate`. VRS-127 exposes verified raw artifact paths so VRS-128 can skip on-device embedding when present.

## Implementation Review — Iteration 1

**Overall: CHANGES_REQUIRED**

| Dimension    | Verdict                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------- |
| UX           | CHANGES_REQUIRED — fake download progress; silent hash fallback                           |
| Correctness  | CHANGES_REQUIRED — silent HashEmbeddingEngine; desired tier / indexReady persistence gaps |
| Edge cases   | CHANGES_REQUIRED — related to fallback / persistence                                      |
| Performance  | PASS                                                                                      |
| Testing      | CHANGES_REQUIRED — missing fail-closed and persistence tests                              |
| Architecture | CHANGES_REQUIRED — silent fallback; dual persistence                                      |
| Consistency  | CHANGES_REQUIRED — `unknown` IPC snapshot types                                           |

Bugbot: high — silent hash engine; medium — desired tier not persisted to state.json.
Security: no medium+ issues.

## Implementation Review — Iteration 2

Fixes applied:

- `defaultEngineFactory` fails closed (no hash substitute); `@huggingface/transformers` added as `optionalDependencies`.
- `setDesiredTierAndPersist` + `setIndexReady` persist `state.json`.
- `install()` emits honest `installed` only (no fake downloading/verifying).
- Tests for fail-closed activate and persistence across `ModelManager.create`.
- `VersaiRetrievalApi` typed with `RetrievalModelSnapshot`.

Gates: typecheck 0, lint 0, **715 tests**.

Awaiting dimension re-verdict.

## Implementation Review — Iteration 2 (verdict)

**Overall: PASS** (all seven dimensions). Security: no medium+. Bugbot highs from iteration 1 addressed.

Gates (implementer): typecheck 0, lint 0, **715 tests**.

## Completion Summary

Shipped the Epic 27 model manager and embedding runtime on top of VRS-125 decisions:

- Committed Fast / Balanced / Accurate manifests with `gemma-retrieval` prefixes and IndexKey artifact descriptors.
- Staged raw checksum install (`artifactInstall`) and `ModelManager` under `userData/retrieval` with atomic engine switch + embed epoch.
- Transformers.js ONNX engine (`dtype: q8`) as optional dependency; activate fails closed if the runtime is missing (hash only via injected test factories).
- IPC: list / install / activate / setDesiredTier / progress; desired tier also in AppSettings.
- Handoff for VRS-128: `setIndexReady`, `shouldSkipOnDeviceIndexing`, `getInstalledArtifactPath`.
- Nest CLI transformers module re-exports the production engine.

Issues fixed during review: silent hash fallback, fake install progress, non-persisted desired tier / indexReady, untyped IPC snapshots.
