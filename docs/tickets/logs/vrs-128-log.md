# VRS-128 Log

## Design Review

**Verdict:** Proceed as one ticket. Scope is coherent: `VectorIndex` + int8 in-memory backend + SQLite metadata + versioned sidecar matrix + VRS-127 import / VRS-126 local-build paths. Do **not** implement `sqlite-vec`. Do **not** add `retrieval.search` or Settings chrome (VRS-131 / VRS-132). The acceptance line “if sqlite-vec backend exists…” is a leftover conditional — out of scope.

**Date:** 2026-08-19

### Blast radius

| Area                                         | Impact                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `src/main/retrieval/vectorIndex.ts`          | `VectorIndex` + `InMemoryVectorIndex`                                      |
| `src/main/retrieval/vectorArtifactFormat.ts` | Magic/header parse/serialize                                               |
| `src/main/retrieval/indexStore.ts`           | SQLite `embedding_indexes` / `embedding_entries`                           |
| `src/main/retrieval/indexActivation.ts`      | Import, activate, unload, restart                                          |
| `src/main/retrieval/indexBuildDriver.ts`     | Local WEB FULL_VERSE build when no precomputed artifact                    |
| `src/shared/retrieval/exactSearch.ts`        | Reuse typed-array top-k; no fork                                           |
| `src/db/schema.ts` + migration `0016`        | New tables                                                                 |
| `src/main/modelManagerDriver.ts`             | Wire import/build on activate; `allowEngineOnlyActivate: false` for search |
| `tests/unit/retrieval/`                      | Header/checksum/restart/interrupt/switch/ranking                           |

### Duplication

- Reuse `exactCosineTopK` kernel (canonical_text_id hits; no verse collapse in VectorIndex).
- Reuse `artifactInstall`, `IndexKey`, `sha256Buffer`, `quantizeInt8`.
- Skip on-device via `getInstalledArtifactPath(fullIndexKey)` after header validation.

### Interfaces

- Binary: 64-byte little-endian header (`VRSI`) + int8 matrix.
- `VectorIndex.upsert` / `search` / `deleteModel`; store activates one resident matrix.
- IPC: none for search; wire via activate / main driver.

### Edge cases

Corrupt/truncated/wrong key reject; prior active stays. Interrupted write leaves ready=0. Restart loads without re-embed. Model switch unloads previous buffer. Non-WEB pivot rejected.

### Test plan

Unit fixtures for ranking, each header rejection, interrupt, restart, switch, local-vs-import parity. No HF download / no 31k re-gate.

### Scope

One ticket. No sqlite-vec, fusion, or UI.

## Implementation Review — Iteration 1

**Overall: CHANGES_REQUIRED**

Bugbot highs: reimport deleted prior metadata before success; failed activate cleared unrelated resident index; indexReady set before activate; restart did not load matrix. Also: search rebuilt row metadata every query; incomplete rejection tests.

## Implementation Review — Iteration 2

Fixes: `commitReadyEmbeddingIndex` transaction; checksum unload only for matching resident; `setIndexReady` after activate; seal-time search caches; path containment; `loadActiveFromDisk` on `getIndexService`; expanded rejection/interrupt/reload tests.

Gates: typecheck 0, lint 0, **764 tests**. Seven dimensions **PASS**.

## Completion Summary

Shipped the first VectorIndex backend for Epic 27:

- 64-byte `VRSI` int8 artifact format with full validation.
- SQLite `embedding_indexes` / `embedding_entries` (migration 0016); no per-vector BLOBs.
- `InMemoryVectorIndex` + `IndexService` with one resident matrix, staged install, and model switch.
- `ensureIndexForModel` imports VRS-127 precomputed artifacts or builds from WEB FULL_VERSE chunks.
- Production activate requires index readiness; restart reloads the active matrix without re-embed.

No sqlite-vec (VRS-125 gate already met). Search IPC / fusion remain VRS-131.
