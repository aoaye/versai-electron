# UI-20 Log — Settings Info Tooltips, Uniform Settings Row Alignment, Scannable Production Preflight & Unified Service Start / Recording Consent Prompt

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `a8652ea3-9159-45df-8351-364e77a5f8bb`)
- **Blast Radius:**
  - `src/shared/types.ts`, `src/main/store.ts`, `src/renderer/src/stores/settingsStore.ts` — add `promptBeforeAutoStartService?: boolean` (default `true`).
  - `src/renderer/src/components/settings/sections/SettingsSectionChrome.tsx` — add `SettingsFieldLabel` and `SettingsToggleRow` using `InfoTooltip` (`UI-22`) with uniform full-width right-edge toggle alignment.
  - `src/renderer/src/components/settings/sections/GeneralSection.tsx`, `AccountSection.tsx`, `AudioSection.tsx`, `AppearanceSection.tsx`, `MediaSection.tsx`, `BackupSection.tsx`, `settingsSearch.ts` — remove redundant static descriptions, move technical explanations into `InfoTooltip`s, remove `max-w-lg` toggle caps in `AudioSection.tsx`, resolve `Documents/VersAI` default path for `defaultLocation`, hide unwired V1 controls (`Application Language`, `Render Performance Mode`) and developer fixture badge noise.
  - `src/renderer/src/components/preflight/ProductionPreflightDialog.tsx` — compact single-line checklist rows with per-item `InfoTooltip` and scannable status `Badge`s.
  - `src/renderer/src/components/service/ServiceStartDialog.tsx` + `src/renderer/src/stores/serviceStartPromptStore.ts` (replaces standalone `RecordingPreflightDialog.tsx`) + `src/renderer/src/live/serviceEventInstrumentation.ts` + `src/renderer/src/stores/serviceRecordingStore.ts` + `src/renderer/src/App.tsx` — unified Service Start / Auto-Start & Recording Consent dialog with `"Also record audio"`, preserved consent disclosure, `"Review Preflight"`, and persisted `"Don't ask again on auto-start"`.
- **Key Decisions:**
  1. Reuse `<InfoTooltip>` from `UI-22` (`src/renderer/src/components/ui/InfoTooltip.tsx`) via shared `SettingsFieldLabel` / `SettingsToggleRow` helpers in `SettingsSectionChrome.tsx`.
  2. Reuse `startServiceSession` (`src/renderer/src/live/serviceLifecycle.ts`) inside the unified `ServiceStartDialog`; when a run is already `ACTIVE` and the operator clicks `Record Audio`, show the recording consent disclosure and call `startRecording(true)` without starting a second run.
  3. Never block Live slide projection on the auto-start prompt; `"Don't ask again"` only suppresses unprompted auto-start, never explicit `Record Audio` consent.
- **Test Plan:**
  - `tests/unit/components/OutputsAndGeneralSection.test.tsx`, `tests/unit/settingsSearch.test.ts`, `tests/unit/components/AudioSection.test.tsx`
  - `tests/unit/components/productionPreflightDialog.test.tsx`
  - `tests/unit/components/ServiceStartDialog.test.tsx`

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED (2026-11-22, Independent Reviewer `ab96288c-f8ac-44c3-8afd-de4801853583`)
- **Findings addressed:**
  1. Updated `tests/unit/live/serviceEventInstrumentation.test.ts` for `promptBeforeAutoStartService: false` on existing auto-start tests and added coverage for `promptBeforeAutoStartService: true` (`FIRST_LIVE` / `TRANSCRIPTION` opening `ServiceStartDialog` non-blockingly).
  2. Updated `App.tsx` `handleOpenRecordingPreflight` to call `useServiceStartPromptStore.getState().openPrompt({ trigger: 'record-audio', defaultRecord: true })` directly without async `import()` race.
  3. Replaced empty-label `SettingsFieldLabel` in `AccountSection.tsx` with `<InfoTooltip>` directly, aligned `settingsSearch.ts` `account-capabilities` label (`'Plan feature limits'`), and updated `GeneralSection.tsx` description.
  4. Added full-width (no `max-w-lg`) and `InfoTooltip` assertions in `tests/unit/components/AudioSection.test.tsx`.

### Iteration 2 — PASS (2026-11-22, Independent Reviewer `146a3675-053d-4f1d-b948-c9c0dc877e3b`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck:web` — passed (0 errors; `typecheck:node` has a pre-existing unrelated `node-llama-cpp` missing declaration in `llamaCppRuntime.ts:59`)
  - `npx eslint` on all touched files — passed (0 errors, 1 pre-existing warning at `App.tsx:928`)
  - `npx jest` on 7 targeted suites — 63/63 passed

## Completion Summary

- Added `promptBeforeAutoStartService?: boolean` (default `true`) across `src/shared/types.ts`, `src/main/store.ts`, and `src/renderer/src/stores/settingsStore.ts`.
- Added shared `SettingsFieldLabel` and `SettingsToggleRow` (`InfoTooltip` + full-width right-aligned switches) in `src/renderer/src/components/settings/sections/SettingsSectionChrome.tsx`, removed all `max-w-lg` toggle caps in `AudioSection.tsx`, decluttered `GeneralSection.tsx` / `AccountSection.tsx` / `AudioSection.tsx` / `AppearanceSection.tsx`, resolved `Documents/VersAI` default location, and hid unwired V1 controls (`Application Language`, `Render Performance Mode`) from `GeneralSection.tsx` and `settingsSearch.ts`.
- Redesigned `src/renderer/src/components/preflight/ProductionPreflightDialog.tsx` into compact scannable rows with status dots, `InfoTooltip` details, and `Badge`s.
- Created unified `src/renderer/src/components/service/ServiceStartDialog.tsx` and `src/renderer/src/stores/serviceStartPromptStore.ts` (replacing standalone `RecordingPreflightDialog.tsx`) and wired `App.tsx`, `serviceRecordingStore.ts`, and `serviceEventInstrumentation.ts`.
- Added `tests/unit/components/ServiceStartDialog.test.tsx` and updated `OutputsAndGeneralSection.test.tsx`, `productionPreflightDialog.test.tsx`, `settingsSearch.test.ts`, `AudioSection.test.tsx`, and `serviceEventInstrumentation.test.ts`.
