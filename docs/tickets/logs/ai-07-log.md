# AI-07 — Wire Local SLM (`node-llama-cpp`) for Song Authoring & Re-Enable SongEditor AI Tools

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Findings from Code Inspection

1. **Runtime (`src/main/structuredGeneration/runtime/createRuntime.ts:8-15`):** Only `'deterministic'` is implemented; `'llama-cpp-gguf'` and `'transformers-js-onnx'` return `UnavailableStructuredGenerationRuntime`.
2. **Model Manager (`src/main/structuredGeneration/modelManager.ts:105-143`):** `install(modelId)` writes a synthetic JSON stub (`package.json`) instead of downloading GGUF weights, and `createRuntime` does not receive the resolved GGUF `modelPath`.
3. **Utility Process (`src/main/structuredGeneration/utilityProtocol.ts`, `host.ts`, `utilityEntry.ts`):** `HostToUtility` `{ type: 'load' }` passes `modelId` and `runtime`, but not `modelPath`.
4. **SongEditor (`src/renderer/src/components/workspace/SongEditor.tsx:664-716`):** All four AI buttons (`Structure lyrics`, `Coach projection`, `Check anomalies`, `Suggest themes`) are hardcoded `disabled` with `"Requires local neural runtime (disabled in this build)"`, even though their hooks (`useLyricStructureProposal`, `useSlideGroupingProposal`, `useAnomalyReview`, `useTaxonomySuggestion`) and review dialogs are already wired to `window.api.structuredGeneration.run`.
5. **Settings (`src/renderer/src/components/settings/sections/GeneralSection.tsx`, `settingsSearch.ts`):** No UI exists yet to list, download, or activate `qwen3-0.6b` / `qwen3-1.7b`.

### Blast Radius

| Area | Files |
| ---- | ----- |
| Dependency & Packaging | `package.json`, `package-lock.json` (`node-llama-cpp`) |
| Task JSON Schemas | `src/shared/structuredGeneration/taskJsonSchemas.ts` (new: JSON schemas for `lyric-formatting`, `slide-grouping`, `anomaly-classification`, `taxonomy-suggestion`) |
| Llama-cpp Runtime | `src/main/structuredGeneration/runtime/llamaCppRuntime.ts` (new), `src/main/structuredGeneration/runtime/createRuntime.ts` |
| Model Manifest & Download | `src/main/structuredGeneration/modelManifest.ts`, `src/main/structuredGeneration/modelManager.ts`, `src/main/structuredGeneration/driver.ts` |
| Utility Host / Protocol | `src/main/structuredGeneration/utilityProtocol.ts`, `src/main/structuredGeneration/host.ts`, `src/main/structuredGeneration/utilityEntry.ts`, `src/main/structuredGeneration/engine.ts` |
| Settings UI | `src/renderer/src/components/settings/sections/GeneralSection.tsx`, `src/renderer/src/components/settings/settingsSearch.ts` |
| SongEditor UI | `src/renderer/src/components/workspace/SongEditor.tsx` |
| Tests | `tests/unit/structuredGeneration/llamaCppRuntime.test.ts` (new), `tests/unit/structuredGeneration/modelManagerDownload.test.ts` (new), `tests/unit/workspace/songEditorAiGating.test.tsx` (new) |

### Duplication Check

- Reuse `writeAndInstallRawArtifact` / `installRawArtifact` (`src/main/retrieval/artifactInstall.ts`) and the streaming HTTP download pattern from `src/main/retrieval/modelManager.ts` rather than inventing a second artifact installer.
- Reuse existing `SongEditor.tsx` hooks and review dialogs without duplicating proposal state machines.
- Reuse `UI-01` primitives (`Button`, `Badge`, `SettingsRow`) in `GeneralSection.tsx` and `SongEditor.tsx`.

### Interface Proposal

- `getTaskJsonSchema(taskId: StructuredTaskId)` in `src/shared/structuredGeneration/taskJsonSchemas.ts` returning a JSON Schema object for `llama.createGrammarForJsonSchema`.
- `LlamaCppStructuredGenerationRuntime` in `src/main/structuredGeneration/runtime/llamaCppRuntime.ts` implementing `StructuredGenerationRuntimeAdapter` with injectable `loadLlamaModule` for deterministic unit testing and `AbortController` cancellation support.
- `StructuredGenerationModelManagerOptions.download?: StructuredGenerationDownloadFn` and `slmModelsDir?: string` (defaulting to `userData/models/slm` in `driver.ts`).

### Edge Cases & Failure Modes

- **No SLM installed / `deterministic-parser` active:** `SongEditor.tsx` keeps the 4 AI buttons disabled and shows a subtle inline prompt to install Local AI Assistant in Settings; `qwen3-0.6b` only enables its approved tasks (`anomaly-classification`, `taxonomy-suggestion`), while `qwen3-1.7b` enables all 4.
- **Download failure / SHA-256 mismatch:** `modelManager.install()` cleans up temp files, emits `error` progress, and does not mark the model installed.
- **Missing GGUF file on disk at load time:** `loadRuntime()` throws a clear error before activating; `LlamaCppStructuredGenerationRuntime.load()` fails cleanly.
- **Cancellation / Timeout:** `LlamaCppStructuredGenerationRuntime` wires `AbortSignal` into `LlamaChatSession.prompt` and aborts cleanly in `cancel()`.
- **ESM `node-llama-cpp` in CommonJS/Jest:** Loaded via dynamic `import('node-llama-cpp')` (and injectable in tests) so Jest and Electron main/utility processes load cleanly.

### Test Plan

- Unit test `LlamaCppStructuredGenerationRuntime` with a mocked `node-llama-cpp` module: grammar creation per task (`lyric-formatting`, `slide-grouping`, `anomaly-classification`, `taxonomy-suggestion`), schema-valid JSON output, cancellation, and unload.
- Unit test `StructuredGenerationModelManager` GGUF download + SHA-256 verification + `modelPath` resolution into `createRuntime`.
- Component test `SongEditor.tsx` AI button gating (disabled + inline prompt when `deterministic-parser` active; task-scoped enablement for `qwen3-0.6b` vs `qwen3-1.7b`).
- Run `npm run typecheck`, `npm run lint`, and `npx jest tests/unit/structuredGeneration/ tests/unit/shared/structuredGeneration.test.ts --no-coverage`.

## Implementation Review

**Date:** 2026-11-22  
**Reviewer:** Independent `self` subagent (`ef3bbe62-a6b2-4f60-9351-84772082cfc4`)  
**Verdict:** **PASS** (all 7 dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency)

### Verified Quality Gates

- `npm run typecheck`: PASS (`typecheck:node` and `typecheck:web` exited 0)
- `npm run lint`: PASS (0 errors; 1 pre-existing warning in `src/renderer/src/App.tsx:920`)
- `npx jest tests/unit/structuredGeneration/ tests/unit/shared/structuredGeneration.test.ts tests/unit/workspace/songEditorAiGating.test.tsx --no-coverage`: PASS (11 suites, 54 tests passed)

## Completion Summary

- **GGUF Runtime (`node-llama-cpp`):** Added `node-llama-cpp` (`^3.22.3`), created `src/shared/structuredGeneration/taskJsonSchemas.ts` for schema-constrained JSON output (`lyric-formatting`, `slide-grouping`, `anomaly-classification`, `taxonomy-suggestion`), and implemented `LlamaCppStructuredGenerationRuntime` in `src/main/structuredGeneration/runtime/llamaCppRuntime.ts` wired via `createRuntime.ts`.
- **GGUF Model Download & Utility Host Wiring:** Updated `modelManifest.ts`, `modelManager.ts`, `driver.ts`, `engine.ts`, `host.ts`, `utilityProtocol.ts`, and `utilityEntry.ts` to stream-download Qwen3 GGUF weights into `userData/models/slm`, verify the GGUF header (and SHA-256 when specified), and execute `llama-cpp-gguf` inside the isolated `utilityProcess`.
- **Settings & SongEditor UX:** Added the `Local AI Assistant` card in `GeneralSection.tsx` (indexed in `settingsSearch.ts`) and shared capability helpers in `src/shared/structuredGeneration/modelCapabilities.ts` so `SongEditor.tsx` enables tier-approved AI authoring tools when a `llama-cpp-gguf` model is active and shows an inline Settings prompt otherwise.
- **Tests Added:**
  - `tests/unit/structuredGeneration/llamaCppRuntime.test.ts` (6 tests)
  - `tests/unit/structuredGeneration/modelManagerDownload.test.ts` (2 tests)
  - `tests/unit/workspace/songEditorAiGating.test.tsx` (3 tests)

## Implementation Review (Iteration 2 — Hardening Pass)

**Date:** 2026-11-22  
**Reviewer:** Independent `self` subagent (`55bfb82c-cdfb-4c70-81d0-24fa6e07b76f`)  
**Verdict:** **PASS** (all 7 dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency)

### Hardening Changes Applied

- **Deferred Main-Process Load & Live Service Eviction (`modelManager.ts`, `driver.ts`):** `StructuredGenerationModelManager.loadRuntime()` now verifies GGUF weight presence on disk without loading weights in the main process, deferring `node-llama-cpp` loading exclusively to `StructuredGenerationHost` in the `utilityProcess`. `setStructuredGenerationServiceRunActive(true)` unloads the utility host when a live service starts.
- **Prompt, Grammar & Qwen3 Alignment (`taskJsonSchemas.ts`, `tasks/*.ts`, `llamaCppRuntime.ts`, `engine.ts`, `host.ts`, `utilityProtocol.ts`, `utilityEntry.ts`):** Constrained `schemaVersion: 1`, `taskVersion: "1.0.0"`, and `sourceHash` via `enum` in `getTaskJsonSchema(taskId, sourceHash)`, included lyric atoms in `taxonomySuggestionTask` and `anomalyClassificationTask` prompts, set `contextSize: 4096`, `temperature: 0`, `/no_think` system prefix, and forwarded `maxOutputTokens`.
- **Verified GGUF URLs & SHA-256 Pins (`modelManifest.ts`):** Pinned `unsloth/Qwen3-0.6B-GGUF` (`396,705,472` bytes) and `unsloth/Qwen3-1.7B-GGUF` (`1,107,409,472` bytes) `Q4_K_M` URLs and SHA-256 digests so `installRawArtifact` enforces cryptographic integrity.
- **Electron Packaging (`electron.vite.config.ts`, `electron-builder.yml`):** Externalized `node-llama-cpp` in Vite and unpacked `node_modules/node-llama-cpp/**/*` and `node_modules/@node-llama-cpp/**/*` in `asarUnpack`.
- **Settings Disable Action (`GeneralSection.tsx`):** Added a `Disable` button to switch back to `deterministic-parser`.
