# VRS-465 Log

## Design Review (2026-12-26)

### Blast radius

- **Main process (safe uninstall/remove):**
  - `src/main/structuredGeneration/modelManager.ts` — adds `remove(modelId, options?)` to safely delete GGUF weights, refuse removing `deterministic-parser`, refuse when in use, and fall back to `deterministic-parser` if the active SLM is removed.
  - `src/main/structuredGeneration/driver.ts` — adds `removeStructuredGenerationModel(modelId)` checking active runs / cleanup jobs before removing.
  - `src/main/transcription/packInstaller.ts` — adds `removeAsrPack(root, id)`.
  - `src/main/ipc/handlers/structuredGeneration.ts` — adds `operatorFrame`-guarded `structuredGeneration:removeModel`.
  - `src/main/ipc/handlers/transcription.ts` — adds `operatorFrame`-guarded `transcription:removePack` checking transcription host phase is idle.
- **IPC contracts & preload:**
  - `src/shared/ipc/versaiApi.ts`, `src/preload/index.ts` — exposes `structuredGeneration.removeModel` and `transcription.removePack`.
- **Renderer (centralized hub-and-spoke UI):**
  - `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx` (new) — unified panel listing Live Transcription (ASR packs), Service Review & Authoring (`granite-4.0-h-1b`), and Transcript Cleanup (`spokenly-cleanup-1`), with plain-English descriptions, download sizes, installed state, total local AI storage used, and **Download / Activate / Remove** buttons.
  - `src/renderer/src/components/settings/SettingsHub.tsx` — mounts `ModelsHubPanel` inside the `ai` (_AI & intelligence_) section.
  - `src/renderer/src/components/settings/sections/GeneralSection.tsx` — removes the duplicate standalone SLM download block (replacing it with a clean pointer to _AI & intelligence_).
  - `src/renderer/src/components/settings/sections/AsrModelControl.tsx` — adds/exposes remove option for installed ASR packs (delegating to the centralized hub).

### Duplication check

- Reuses existing `StructuredGenerationModelManager`, `packInstaller`, `operatorFrame`, `wrapHandler`, and `Button` / `Badge` / `useToast` UI primitives.
- Removes the duplicate standalone SLM download block in `GeneralSection.tsx` rather than keeping two download UIs.

### Edge cases & failure modes

- Attempting to delete `deterministic-parser` → rejected with clear error.
- Attempting to delete a model while an active cleanup/inference/transcription job is running → rejected with clear `"in use"` error.
- Deleting the currently active SLM (`granite-4.0-h-1b`) → unloads runtime host, deletes file, updates `state.json`, and falls back cleanly to `deterministic-parser`.
- Removing a model whose file was already deleted on disk → succeeds idempotently (`rm(..., { force: true })`) and cleans up persisted state.

### Test plan

- Unit tests in `tests/unit/structuredGeneration/modelRemoval.test.ts` covering:
  - Removing inactive installed SLM deletes file and updates snapshot.
  - Removing active SLM falls back cleanly to `deterministic-parser`.
  - Removing `deterministic-parser` is blocked.
  - `inUse` guard rejects removal while running.
  - `removeAsrPack` removes directory idempotently.
- Run `npm run typecheck`, `eslint`, and Jest tests, then run independent read-only implementation review.

## Implementation Review — Pass 1 (2026-12-26)

- **Overall verdict:** `CHANGES_REQUIRED`
- **Dimension verdicts:** UX `CHANGES_REQUIRED`, Correctness `CHANGES_REQUIRED`, Edge cases `CHANGES_REQUIRED`, Performance `PASS`, Testing `CHANGES_REQUIRED`, Architecture `PASS`, Consistency `CHANGES_REQUIRED`.
- **Changes made for Pass 2:**
  - Added `data-settings-row="local-ai-assistant"` on `ModelsHubPanel` root so `SettingsHub` deep-link focus/scroll works.
  - Gated `<ModelsHubPanel />` in `SettingsHub.tsx` using `matchingIds === null || pageRows.has('local-ai-assistant')`.
  - Added confirmation `Modal` before deleting any model file, **Disable** button on active SLM (switches back to `deterministic-parser` without deleting files), `loading` / `loadError` states with `try/catch`, manifest-driven byte size for `spokenly-cleanup-1`, and error handling for auto-activation after installing Granite.
  - Moved `Manage & download models →` link out of `<details>` in `AsrModelControl.tsx` to sit right beside the mode selector.
  - Re-read `manager.getActiveModelId()` inside `isInUse()` in `driver.ts` to avoid stale snapshot across lock wait.
  - Removed optional `?` on `removePack` and `removeModel` in `src/shared/ipc/versaiApi.ts`.
  - Noted in `docs/tickets/vrs-465.md` that scripture embedding packs use provisional `artifacts.versai.local` URLs and are out of scope until CDN artifacts ship.
  - Expanded `tests/unit/structuredGeneration/modelRemoval.test.ts` (driver `beginCleanup` guard) and added `tests/unit/settings/ModelsHubPanel.test.tsx`.

## Implementation Review — Pass 2 (2026-12-26)

- **Overall verdict:** `CHANGES_REQUIRED`
- **Dimension verdicts:** UX `CHANGES_REQUIRED`, Correctness `CHANGES_REQUIRED`, Edge cases `PASS`, Performance `PASS`, Testing `CHANGES_REQUIRED`, Architecture `PASS`, Consistency `PASS`.
- **Changes made for Pass 3:**
  - Added `Manage AI models →` deep-link in `src/renderer/src/components/workspace/LyricReviewTools.tsx` (`operatorCommandBus.dispatch('app.open_settings', { row: 'local-ai-assistant' })`).
  - Updated `ArchiveWorkspace.tsx` `onOpenAiSettings` to fallback to `operatorCommandBus.dispatch('app.open_settings', { row: 'local-ai-assistant' })` when `onOpenSettings` prop is not provided.
  - Added `catch` blocks with warning toasts to all 5 async IPC handlers in `ModelsHubPanel.tsx` (`handleInstallAsr`, `handleRemoveAsr`, `handleSlmAction`, `handleDisableSlm`, `handleRemoveSlm`), and aligned `formatBytes` to use `1024 ** 3`.
  - Expanded `tests/unit/structuredGeneration/modelRemoval.test.ts` to test `activeRunId` guard + `host.unload()` when removing active SLM via `driver.ts`.
  - Expanded `tests/unit/settings/ModelsHubPanel.test.tsx` to cover ASR removal confirmation and IPC rejection warning toast.

## Implementation Review — Pass 3 (2026-12-26)

- **Overall verdict:** `PASS` across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Non-blocking notes carried forward:**
  1. `src/main/structuredGeneration/driver.ts`: `manager.remove(...)` currently deletes the GGUF file before calling `engine.getHost().unload()`; consider unloading first if Windows reports `EBUSY`/`EPERM` on an open handle during manual testing.
  2. Aligned AC1 wording in `docs/tickets/vrs-465.md` with the documented scripture-embedding deferral in Out of scope.

## Completion Summary

- **Centralized Hub (`ModelsHubPanel.tsx`):** Mounted under _Settings → AI & intelligence_ (`SettingsHub.tsx`), gated by Settings search (`pageRows.has('local-ai-assistant')`), and tagged with `id="local-ai-assistant"` + `data-settings-row="local-ai-assistant"` for deep-link focus/scroll. Displays Granite 4.0 H-1B (`granite-4.0-h-1b`), Spokenly Cleanup 1 (`spokenly-cleanup-1`), and all 4 ASR packs (`nemotron-en`, `nemotron-multi`, `qwen-mixed`, `parakeet-tdt-en`) with plain-English descriptions, approximate sizes (reading `spokenly-cleanup-1` size from `decision-manifest.v1.json`), total installed disk usage badge, **Download / Activate / Disable / Remove** controls, confirmation `Modal` before destructive delete, loading/error states, and `try/catch` warning toasts.
- **Safe Removal IPC:** Added `StructuredGenerationModelManager.remove` (blocks `deterministic-parser`, honors `isInUse`, deletes files, falls back to `deterministic-parser`), `isCleanupRunning()` in `cleanupJob.ts`, `removeStructuredGenerationModel` in `driver.ts` (guards `CLEANUP_MODEL_ID` cleanup jobs and active engine runs, unloads active host), `removeAsrPack` in `packInstaller.ts`, and `operatorFrame`-guarded IPC handlers `structuredGeneration:removeModel` and `transcription:remove-pack` (blocking removal while `phase === 'running' || phase === 'loading'`). Wired cleanly through `versaiApi.ts` (non-optional) and `src/preload/index.ts`.
- **Hub-and-Spoke Cleanup:** Removed the duplicate standalone SLM download block from `GeneralSection.tsx`, updated `settingsSearch.ts` (`AI Models & Downloads` with Granite/Spokenly/storage keywords), and wired contextual deep-links in `AsrModelControl.tsx`, `TranscriptCleanup.tsx`, `LyricReviewTools.tsx`, and `ArchiveWorkspace.tsx`.
- **Verification:**
  - `npm run typecheck`: exit 0 (`typecheck:node` and `typecheck:web`)
  - `npx eslint` on all touched/added files: exit 0 (0 errors, 0 warnings)
  - `npx jest tests/unit/structuredGeneration/modelRemoval.test.ts --no-coverage`: 3/3 passed
  - `npx jest tests/unit/settings/ModelsHubPanel.test.tsx --no-coverage`: 4/4 passed
  - `npx jest tests/unit/structuredGeneration/ --no-coverage`: 12/12 suites, 135/135 passed (run prior to adding the `driver.ts` test; `modelRemoval.test.ts` re-run above passed 3/3)
