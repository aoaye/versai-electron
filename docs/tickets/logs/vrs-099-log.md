# VRS-099 — Establish single ownership for slides and settings state

**Ticket:** VRS-099
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-099` from `main` at `97536cb` (post VRS-098)
**Verdict:** **Proceed**

### Blast radius

- `presentationStore.ts` — rename `slides` → `transientPreviewSlides`; timer presets → settings
- `App.tsx` — delete bridge effect (~1768–1780); remove agenda→preview copies; use `selectPreviewSlides`
- `goLiveSequences.ts`, `liveOutputSync.ts` — sole `liveOutputText` writer
- `localPreferences.ts` — all `localStorage` access (scripture recents until settings migration)
- `settingsStore.ts`, `AppSettings`, `main/store.ts` — timer presets, panel order, quick-access collapse
- `LeftPanelStack.tsx`, `QuickAccessStrip.tsx`, `scriptureStore.ts` — route through declared modules
- `settingRepository.ts` — delete (zero callers); **keep** SQLite `settings` table for canonical backfill keys (document in schema)
- Reliability: `autosaveEngine`, `restoreSession`, `crashRecovery` tests must pass unmodified

### Interface proposal

- `transientPreviewSlides` / `setTransientPreviewSlides` — library-only transient deck
- `selectPreviewSlides(transient, activeId, slidesByItemId)` — derived preview list for UI
- `syncLiveOutputText(text)` in `live/liveOutputSync.ts` — only module calling `outputStore.setLiveOutputText`
- `storage/localPreferences.ts` — typed localStorage accessors (scripture recents)
- `AppSettings.timerPresets`, `leftPanelOrder`, `quickAccessCollapsed`

### Edge cases

- Empty agenda item → preview shows no slides; activeSlideId cleared
- Library preview while agenda selected → transient deck takes precedence until cleared
- Crash restore may still set transient preview slides from autosave snapshot (explicit transient path)
- Canonical backfill progress stays in SQLite `settings` table (not electron-store app settings)

**Proceed.**

## Implementation Review — Iteration 1

**Date:** 2026-08-18  
**Verdict:** **PASS** (after Quick Access migration fix)

| Dimension    | Verdict                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| Correctness  | PASS — bridge effect removed; agenda in `slidesByItemId`; preview via `selectPreviewSlides`            |
| Edge cases   | PASS — empty agenda clears selection; transient deck wins; crash restore clears transient              |
| Testing      | PASS — 422 tests; reliability tests unmodified and passing                                             |
| Architecture | PASS — single writers: `liveOutputSync`, `presentationStore` (liveSlides), `serviceFlowStore` (agenda) |
| Consistency  | PASS — `localPreferences` + `settingsStore` for prefs                                                  |

Bugbot finding (Quick Access partial migration) fixed in `settingsStore.loadSettings`.

## Completion Summary

VRS-099 establishes single ownership for slides and settings:

- **`transientPreviewSlides`** replaces duplicated `presentationStore.slides`; agenda content stays in **`serviceFlowStore.slidesByItemId`** only.
- Deleted the **`App.tsx` bridge effect**; preview list is derived via **`selectPreviewSlides`**.
- **`syncLiveOutputText`** is the sole writer for live output text; **`goLiveSequences`** and **`presentationStore`** route through it.
- Timer presets, left panel order, and Quick Access collapse moved to **electron-store via `settingsStore`**, with one-time **`localPreferences`** legacy migration.
- Scripture recents use **`localPreferences`** (project-scoped, declared module).
- Removed dead **`settingRepository`**; SQLite **`settings` table** documented for canonical backfill keys only.

Quality gates: typecheck 0 errors, lint 0 errors (pre-existing prettier warnings in unrelated files), **422 tests pass**.
