## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed

### Blast radius

| Area             | Files                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| Shared contracts | `src/shared/structuredGeneration/types.ts`, new `ipcTypes.ts`, `index.ts`                              |
| Main engine      | `src/main/structuredGeneration/**` (engine, host, governor, modelManager, runtime, driver, provenance) |
| IPC              | `src/main/ipc/handlers/structuredGeneration.ts`, `registerIpcHandlers.ts`, `serviceEvents.ts` hook     |
| Preload/API      | `src/preload/index.ts`, `src/shared/ipc/versaiApi.ts`, `src/shared/types.ts`                           |
| Build            | `electron.vite.config.ts`, `electron-builder.yml`                                                      |
| Tests            | `tests/unit/structuredGeneration/**`                                                                   |

### Duplication check

Mirrors retrieval `modelManager` + transcription `TranscriptionHost` patterns. Reuses `artifactInstall`, `withMlLock`, and VRS-209 shared validators. Spike adapters stay under `scripts/`.

### Interface proposal

- `LocalStructuredGenerationEngine.run(taskId, input, { priority, runId, signal })`
- `StructuredGenerationGovernor` with service-run preemption
- `StructuredGenerationHost` (in-process + supervised utility entry)
- IPC: task ID + typed input only; `structuredGeneration:run|cancel|getStatus|listModels|installModel|activateModel`

### Edge cases

Invalid JSON, schema mismatch, task validator failure, timeout, cancellation, utility crash, corrupt install checksum, service-start preemption, concurrent ASR via `withMlLock`.

### Test plan

Unit tests for governor preemption, model manager atomic install/rollback, engine validation gate, host crash recovery, IPC task-id enforcement.

---

## Implementation Review (iteration 1)

**Date:** 2026-09-01  
**Verdict:** PASS (pending CI)

**Evidence:** typecheck, lint, npm test (1874 passed).

---

## Completion Summary

VRS-210 adds the production local structured-generation service for Epic 37.

**Engine (`src/main/structuredGeneration/`):** `LocalStructuredGenerationEngineImpl` orchestrates task registry lookup, prompt building in main, deterministic/placeholder runtime adapters, schema + task validation gates, provenance recording (source hash only), and priority scheduling via `StructuredGenerationGovernor` with `withMlLock` integration.

**Model management:** Separate `StructuredGenerationModelManager` under `userData/structured-generation` with checksum-verified atomic installs (reusing `artifactInstall`), default `deterministic-parser` activation, and VRS-209 manifest mapping for approved task tiers.

**Host:** Supervised utility entry (`utilityEntry.ts`) mirrors transcription ml-lock bridging; in-process path used for deterministic runtime and tests.

**IPC:** Narrow `structuredGeneration:*` channels accept task ID + typed input only; service run start/end hooks preempt authoring jobs.

**Manual follow-up:** Wire real llama.cpp GGUF runtime adapter when native bindings land; until then non-deterministic tiers install but return structured `RUNTIME_UNAVAILABLE` errors from placeholder adapters.
