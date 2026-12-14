# VRS-353 Implementation Log

**Ticket:** VRS-353 — Replace manual ASR model picker with 4-tier automatic quality routing (Basic / Standard / High / Ultra)  
**Branch:** `vrs-353`

---

## Design Review (2026-12-14)

- **Reviewer:** `58b7bd5e` (`research`, `Model: 'pro'`)
- **Scope Verdict:** **Keep as one cohesive ticket** (do not split; `SystemPerformanceMode` and `AppSettings` are shared across `src/shared/`, `src/main/`, and `src/renderer/` under strict `tsconfig.node.json` + `tsconfig.web.json`).

### 1. Blast Radius (All `SystemPerformanceMode` & `liveTranscriptionBackend` Callers)

- **Shared:** `src/shared/transcription.ts`, `src/shared/transcription/modelPacks.ts`, `src/shared/transcription/liveAsrProfiles.ts`, `src/shared/transcription/languagePolicy.ts`, `src/shared/types.ts` (add `spokenLanguage?: SpokenLanguage` & `asrTierMigrated?: boolean` on `AppSettings`; keep `liveTranscriptionBackend` optional/deprecated for migration), `src/shared/ipc/versaiApi.ts`.
- **Main:** `src/main/store.ts` (`getAppSettings` + `restoreAppSettings`), `src/main/ipc/handlers/transcription.ts`, `src/main/ipc/handlers/settings.ts`, `src/main/transcription/transcriptionHost.ts`, `src/main/transcription/utilityProtocol.ts`, `src/main/transcription/utilityEntry.ts`, `src/main/transcription/sherpaZipformerEngine.ts` (decouple `disableSecondPass` from `'basic'` so `Basic` keeps `Zipformer + Whisper Tiny`), `src/main/transcription/transcriptDisplayPolisher.ts`, `src/main/structuredGeneration/driver.ts`.
- **Renderer:** `src/renderer/src/stores/settingsStore.ts`, `src/renderer/src/hooks/useLiveTranscription.ts` (pass `{ performanceMode, spokenLanguage }` instead of `liveTranscriptionProfile(backend)`), `src/renderer/src/components/settings/sections/AsrModelControl.tsx`, `AudioSection.tsx`, `GeneralSection.tsx` (remove duplicate `System Performance Mode` row), `settingsSearch.ts`, `src/renderer/src/components/workspace/NeatGradientBg.tsx`.
- **Docs, Scripts, & Tests:** `docs/operator-manual/topics.json` & `index.html`, `scripts/live-transcription-benchmark/corpus.ts`, `hybridReplay.ts`, `scripts/lyric-field-benchmark/replayElectron.mjs`, `tests/unit/components/AudioSection.test.tsx`, `OutputsAndGeneralSection.test.tsx`, `tests/unit/ipc/transcriptionHandlers.test.ts`, `tests/unit/transcription/liveTranscriptionReplay.test.ts`, `sherpaZipformerEngine.test.ts`, `transcriptDisplayPolisher.test.ts`, `tests/unit/store.test.ts`, `settingsSearch.test.ts`.

### 2. Duplication Check & Shared Interface Proposal

- Extract a single pure authority `src/shared/transcription/qualityRouting.ts` (re-exported from `src/shared/transcription.ts`) containing:
  - `SYSTEM_PERFORMANCE_MODES = ['basic', 'standard', 'high', 'ultra'] as const`
  - `normalizePerformanceMode(value, fallback = 'basic')`
  - `isHighOrUltraPerformanceMode(mode)`
  - `migrateLegacyAsrSettings(input)` (maps `'low-power' → 'basic'`, `'balanced' → 'standard'`, `'quality' → 'high'`, and preserves legacy `parakeet-tdt-en` / `nemotron-multi` / `qwen-mixed` selections)
  - `resolveTranscriptionTierPlan(tier, spokenLanguage)` (shared by both React UI & main IPC)
  - `resolveTranscriptionStart(tier, spokenLanguage, installedPackIds)` (main IPC route + graceful fallback to `'basic'` or single-pass when optional packs are missing)
- Add internal `disableSecondPass?: boolean` on `TranscriptionConfig` (stripped from renderer IPC `configSchema`) so `Basic` runs `Zipformer + Whisper Tiny` while Pass-1-only benchmarks/tests (`corpus.ts`, `hybridReplay.ts`, `sherpaZipformerEngine.test.ts`) can disable Pass 2 explicitly.

### 3. Key Edge Cases & Design Decisions

1. **Fresh-install default vs migrated default:** Fresh installs default to `'basic'` + `{ mode: 'fixed', language: 'en' }` (`~220 MB` bundled, zero download prompt); existing `'balanced'` installs migrate to `'standard'` and fall back gracefully to `'basic'` until the user confirms download.
2. **Non-English languages:** `Basic` supports English only (UI blocks/guards non-English on `Basic`); `High`/`Ultra` on non-English (`fr`, `auto`) route to `nemotron-multi` with an honest note, and `en+zh` on `High`/`Ultra` routes to `qwen-mixed` (falling back to `nemotron-multi` if installed).
3. **Metered-connection explicit consent (`Modal`):** Selecting `Standard`, `High`, or `Ultra` with missing packs opens a confirmation dialog showing exact remaining MiB (`632 MiB`, `631 MiB`, or `1,263 MiB` combined for `Ultra`), metered-connection warning, and legal attribution (`CC-BY-4.0` / `Apache-2.0` placed in a muted licence footnote, keeping tier labels/options 100% model-name-free). Cancelling reverts cleanly with zero `installPack` calls; partial `Ultra` failure preserves already-downloaded packs without saving `'ultra'`.
4. **Non-ASR `performanceMode` callers:** Update `GeneralSection.tsx` (remove duplicate `System Performance Mode`), `NeatGradientBg.tsx` (`basic` / `standard` / `high|ultra` canvas scale), `TranscriptDisplayPolisher`, and `driver.ts` (`isHighOrUltraPerformanceMode`).

### 4. Test Plan

- New `tests/unit/transcription/qualityRouting.test.ts` (routing matrix, partial/missing fallbacks, legacy migration).
- Updated `store.test.ts`, `transcriptionHandlers.test.ts`, `AudioSection.test.tsx`, `OutputsAndGeneralSection.test.tsx`, `settingsSearch.test.ts`, `sherpaZipformerEngine.test.ts`, `liveTranscriptionReplay.test.ts`, `transcriptDisplayPolisher.test.ts`.
- Quality gates: `npm run typecheck`, targeted `eslint --max-warnings=0`, `npm test`, and `node scripts/build-operator-manual.mjs --check`.

---

## Implementation Review (2026-12-14)

### Iteration 1 — `CHANGES_REQUIRED`

- **Reviewer 2 (`2105bbd2`, Defect-First + Security):** **PASS** (verified `configSchema` stripping of `packDirectory` / `secondPassPackDirectory` / `disableSecondPass`, `isOperatorSender` + `isAsrPackId` + `asrPackDirectory` path derivation, `migrateLegacyAsrSettings` idempotency, `startGeneration` race guard, and `disableSecondPass` decoupling).
- **Reviewer 1 (`eb116dd6`, All 7 Dimensions):** **CHANGES_REQUIRED** on UX / Correctness / Edge cases / Testing:
  - `AsrModelControl.tsx`: `stageChange` skipped consent when `!packsLoaded` (still loading or failed `listPacks()`).
  - `AsrModelControl.tsx`: inline fallback text assumed `Basic` even when non-English or partial `Ultra` (`nemotron-en` installed), regional subtags (`en-GB`) lacked select fallback, and partial `Ultra` retry didn't recompute remaining MiB.
  - Tests needed for `listPacks` failure guard, non-English spoken language auto-upgrade, partial `Ultra` retry MiB, and `disableSecondPass` IPC stripping.
- **Fixes applied:** Added on-demand `listPacks()` check in `stageChange`, `selectedLanguageOptionValue`, `consentRemainingIds` / `consentRemainingBytes`, accurate inline fallback text, `GeneralSection.tsx` stale search condition removal, and the 4 new tests in `AudioSection.test.tsx` and `transcriptionHandlers.test.ts`.

### Iteration 2 — `CHANGES_REQUIRED`

- **Reviewer 2 (`87c19b60`, Defect-First + Security):** Security **PASS**, Defect-First **CHANGES_REQUIRED**:
  1. Async `stageChange` across `await listPacks()` lacked a monotonic sequence (`stageSeqRef`) and unmount (`mountedRef`) guard against rapid tier/language switches.
  2. `activeProgressPct` read `consentRemainingIds` after pack 1 installed and shrunk `consentRemainingIds` to length 1, jumping to `100%` during pack 2 of `Ultra`.
- **Reviewer 1 (`dfe12d8b`, All 7 Dimensions):** Architecture / Performance / Consistency **PASS**, UX / Correctness / Edge cases / Testing **CHANGES_REQUIRED**:
  - Flagged the same `activeProgressPct` pack-2 `100%` bug, `activeFallbackHint` ordering for `en+zh` / non-English `Ultra` with `nemotron-en` installed / `Ultra` with only `parakeet-tdt-en` installed, inline `Download required pack` tier guard, and `mixed` tag display fallback.
- **Fixes applied:** Added `stageSeqRef` + `mountedRef` in `AsrModelControl.tsx`, snapshotted `installStep` `{ index, ids, bytes }` + `modalBytes`, drove `activeFallbackHint` from `resolveTranscriptionStart` (checking `parakeet-tdt-en` before `missing-second-pass-fallback-standard`), handled `mixed` tags in `selectedLanguageOptionValue`, updated `en+zh` note, and added tests for pack-2 `50%` progress, inline fallback hints, and `en-GB` display fallback.

### Iteration 3 — **PASS** (Dual Independent Reviewers)

- **Reviewer 1 (`71099865`, All 7 Dimensions):** **PASS** (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency — all PASS).
- **Reviewer 2 (`38142f48`, Defect-First + Security):** **PASS** (IPC security surface, `stageSeqRef`/`mountedRef`, `activeProgressPct` `50%` on pack 2, `modalBytes` `1262 → 631 MiB` retry, migration idempotency, `startGeneration` race guard, `disableSecondPass` decoupling — all PASS).

---

## Quality Gates

- `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (exit 0, 0 errors).
- `npx eslint --max-warnings=0` on all 27 touched/new TS/TSX files: **PASS** (exit 0, 0 warnings).
- `npx jest --maxWorkers=2` on all 9 affected suites (`qualityRouting.test.ts`, `sherpaZipformerEngine.test.ts`, `transcriptDisplayPolisher.test.ts`, `liveTranscriptionReplay.test.ts`, `transcriptionHandlers.test.ts`, `AudioSection.test.tsx`, `OutputsAndGeneralSection.test.tsx`, `settingsSearch.test.ts`, `store.test.ts`): **PASS** (`Test Suites: 9 passed, 9 total`; `Tests: 93 passed, 93 total`).
- `node scripts/build-operator-manual.mjs --check`: **PASS** (exit 0).
- _(Note: repo-wide `npm run lint` and full `npm test` were not run locally due to Windows ESLint runtime / pre-existing unrelated lint warnings; CI runs the full suite on the PR.)_

---

## Completion Summary

1. **Shared 4-Tier Quality Routing Authority (`src/shared/transcription/qualityRouting.ts`, `src/shared/transcription.ts`, `src/shared/types.ts`):**
   - Replaced `'low-power' | 'balanced' | 'quality'` with `'basic' | 'standard' | 'high' | 'ultra'`, added `spokenLanguage` + `asrTierMigrated` to `AppSettings`, deprecated `liveTranscriptionBackend`, and implemented `normalizePerformanceMode`, `isHighOrUltraPerformanceMode`, `migrateLegacyAsrSettings`, `resolveTranscriptionTierPlan`, and `resolveTranscriptionStart`.
2. **Main Process Persistence, Routing & Pass-2 Decoupling (`src/main/store.ts`, `src/main/ipc/handlers/transcription.ts`, `settings.ts`, `sherpaZipformerEngine.ts`, `transcriptionHost.ts`, `transcriptDisplayPolisher.ts`, `structuredGeneration/driver.ts`):**
   - Fresh installs default to `'basic'` + English (`~220 MB` bundled, zero download); existing installs migrate automatically once in `getAppSettings()` and `restoreAppSettings()`.
   - `transcription:start` strips internal `packDirectory`, `secondPassPackDirectory`, and `disableSecondPass` via Zod `configSchema` and routes automatically via `resolveTranscriptionStart`.
   - `SherpaZipformerEngine` gates Whisper Pass 2 via internal `disableSecondPass` so `Basic` keeps `Zipformer + Whisper Tiny` while Pass-1-only benchmarks (`corpus.ts`, `hybridReplay.ts`) remain unchanged.
3. **Renderer Settings UI, Consent Modal & Operator Manual (`AsrModelControl.tsx`, `AudioSection.tsx`, `GeneralSection.tsx`, `settingsStore.ts`, `useLiveTranscription.ts`, `NeatGradientBg.tsx`, `settingsSearch.ts`, `docs/operator-manual/`):**
   - Replaced raw model picker with model-agnostic `Transcription quality` + `Spoken language` selectors, removed duplicate `System Performance Mode` from `GeneralSection`, added explicit `Modal` download consent with exact MiB + metered warning + muted licence attribution footnote, and rebuilt operator manual topics/HTML.
