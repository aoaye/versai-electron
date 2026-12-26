# VRS-470 Log

## Design Review (2026-12-26)

### Blast radius

- **Shared contracts & routing:**
  - `src/shared/transcription/modelPacks.ts` — remove `'qwen-mixed'` from `ASR_PACK_IDS` and `ASR_PACKS`.
  - `src/shared/transcription/liveAsrProfiles.ts` — remove `'qwen-mixed'` branch in profile notes.
  - `src/shared/transcription/qualityRouting.ts` — migrate any legacy persisted `'qwen-mixed'` backend ID to `'standard'` (`nemotron-multi`), route `en-zh-mixed` to `nemotron-multi`, and remove the `'qwen-mixed'` plan branch.
- **Main process:**
  - `src/main/transcription/packFiles.json` — remove the `"qwen-mixed"` pack manifest entry (941.3 MiB).
  - `src/main/transcription/asrThreads.ts` — remove `'qwen-mixed'` from `AsrThreadBackendId` and `resolveAsrNumThreads`.
  - `src/main/transcription/packedAsrEngine.ts` — simplify `offline` / `languages` checks (only `parakeet-tdt-en` is offline among the remaining 3 packs: `nemotron-en`, `nemotron-multi`, `parakeet-tdt-en`).
- **Renderer UI:**
  - `src/renderer/src/components/settings/sections/AsrModelControl.tsx` — remove `'qwen-mixed'` branches (`displayTier`, `describeMode`, and lock mixed `en+zh` to `['standard']`).
  - `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx` — remove `'qwen-mixed'` entry from `ASR_LABELS`.
- **Tests:**
  - `tests/unit/ipc/transcriptionHandlers.test.ts` — verify legacy `backendId: 'qwen-mixed'` is no longer a valid pack ID.
  - `tests/unit/transcription/asrPackInstaller.test.ts` — update pack ID list & fixture pack from `'qwen-mixed'` to `'nemotron-multi'`.
  - `tests/unit/transcription/asrThreads.test.ts` — update thread scaling test (remove retired `'qwen-mixed'`).
  - `tests/unit/transcription/packedAsrEngine.test.ts` — remove/update `'qwen-mixed'` tests.
  - `tests/unit/transcription/qualityRouting.test.ts` — assert legacy `liveTranscriptionBackend: 'qwen-mixed'` migrates cleanly to `standard` / `nemotron-multi`, and `mixed:en+zh` routes to `nemotron-multi`.

### Duplication check

- Reuses existing `nemotron-multi` (650.6 MiB, 28 languages with auto-detect including English and Mandarin).
- Zero new modules or abstractions added.

### Edge cases & failure modes

- Existing saved settings with `liveTranscriptionBackend: 'qwen-mixed'` → migrated cleanly to `performanceMode: 'standard'` + `spokenLanguage: { mode: 'mixed', languages: ['en', 'zh'] }` (which routes to `nemotron-multi`).
- Existing saved settings with `spokenLanguage: { mode: 'mixed', languages: ['en', 'zh'] }` and `performanceMode: 'high'` → routed cleanly to `nemotron-multi` (`standard`) with `languageDegradedFromTier: true` rather than throwing or failing to start.
- Direct IPC call with `backendId: 'qwen-mixed'` → treated as unknown pack ID cleanly by `isAsrPackId`.

### Test plan

- Run `npm run typecheck`, `eslint` on all touched files, and `npx jest tests/unit/transcription/ tests/unit/ipc/transcriptionHandlers.test.ts tests/unit/components/AudioSection.test.tsx tests/unit/settings/ModelsHubPanel.test.tsx --no-coverage`.
- Run fresh independent read-only implementation review before opening PR.

## Implementation Review

### Pass 1 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `97f39ae1-8ac1-4c83-ab0e-9be9568e1d4e`):

- **UX:** `CHANGES_REQUIRED` — `AsrModelControl.tsx:414-420` still rendered `"Mixed English and Mandarin uses phrase-by-phrase recognition for this preference."` even though `en-zh-mixed` now routes to streaming `nemotron-multi`.
- **Correctness, Edge cases, Performance, Testing, Architecture, Consistency:** `PASS` (with 2 minor cleanup notes: unused `'OfflineRecognizer'` union member in `packedAsrEngine.ts:388-391` and duplicate `en-zh-mixed` return block in `qualityRouting.ts:220-242`).

Fixes applied after Pass 1:

- Simplified degraded copy in `src/renderer/src/components/settings/sections/AsrModelControl.tsx:414-418` to `"Streaming is the only mode for this language."`.
- Narrowed the `sherpa-onnx-node` cast in `src/main/transcription/packedAsrEngine.ts:387-391` to `'OnlineRecognizer'`.
- Collapsed the duplicate `en-zh-mixed` return block in `src/shared/transcription/qualityRouting.ts:220-230` into the `nemotron-multi` fallback.

### Pass 2 (2026-12-26) — `PASS`

Fresh independent read-only review (`research` subagent `561b0470-bbc0-445b-aab2-5dc256ecdb19`):

- **UX:** PASS
- **Correctness:** PASS
- **Edge cases:** PASS
- **Performance:** PASS
- **Testing:** PASS
- **Architecture:** PASS
- **Consistency:** PASS
- Non-blocking minor notes recorded: stale test description at `tests/unit/transcription/packedAsrEngine.test.ts:43` (now asserting `parakeet-tdt-en`) and `'en-zh-mixed'` category label retained in `SpokenLanguageCategory`.

## Completion Summary

Retired the `qwen-mixed` English–Mandarin ASR pack (`sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25`, 941.3 MiB) across manifest, routing, main-process engine, thread sizing, Settings, Models Hub UI, and tests:

- Removed `'qwen-mixed'` from `ASR_PACK_IDS` / `ASR_PACKS` (`src/shared/transcription/modelPacks.ts`), `src/main/transcription/packFiles.json`, `src/shared/transcription/liveAsrProfiles.ts`, `src/main/transcription/asrThreads.ts`, `src/main/transcription/packedAsrEngine.ts`, `src/renderer/src/components/settings/sections/AsrModelControl.tsx`, and `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx`.
- Migrated legacy persisted `liveTranscriptionBackend: 'qwen-mixed'` cleanly to `standard` (`nemotron-multi`) with `mixed: ['en', 'zh']` in `src/shared/transcription/qualityRouting.ts`, and removed the unused `'missing-mixed-fallback-multi'` degraded reason.
- Rejected unknown/retired explicit `backendId`s at the IPC boundary in `src/main/ipc/handlers/transcription.ts` using `hasTranscriptionBackend` from `src/main/transcription/backends.ts`.
- Verified with `eslint` (0 errors, 0 warnings on edited files; 1 pre-existing Prettier warning in `liveAsrProfiles.ts:11`), `npm run typecheck` (exit 0), and targeted Jest suites (`AudioSection.test.tsx`, `ModelsHubPanel.test.tsx`, `asrPackInstaller.test.ts`, `asrThreads.test.ts`, `packedAsrEngine.test.ts`, `qualityRouting.test.ts`, `transcriptionHandlers.test.ts`).
