# VRS-070 - Theme / Branding Controls Log

**Ticket:** VRS-070  
**Epic:** 17 (Settings Hub)  
**Status:** Complete  
**Opened:** Epic 17 branding  
**Updated:** 2026-08-07 (docs pass; shipped in PR #18 / merge before Agenda work)

## Summary

Add church logo (logo output mode) and default presentation font under Settings → Appearance. Operator chrome theme stays as-is; scripture typography remains separate.

## Key Changes

### Settings

- `AppSettings.churchLogoPath` — absolute path to uploaded logo; empty = VersAI fallback
- `AppSettings.defaultPresentationFont` — `sans | serif | mono | outfit | playfair`
- Persisted via existing `settingsStore` / `electron-store` path; defaults in `main/store.ts`

### Appearance UI

- Church logo preview (black plate), Upload/Replace, Remove restores VersAI
- Default presentation font pill picker
- Search keywords for logo / branding / presentation font

### Output wiring

- Shared helpers: `resolveOutputLogoSrc`, `getPresentationFontClass` (`utils/outputBranding.ts`)
- Logo mode uses church logo when set: `LiveRenderer` (audience + preview), `StageApp`, `StreamApp` (logo branch added)
- Non-scripture slide text uses `defaultPresentationFont` on LiveRenderer / Stage / Stream / OutputPreview preview pane
- Sync payloads include `churchLogoPath` + `defaultPresentationFont`

## Tests

- `tests/unit/outputBranding.test.ts` — **4 passed**
- Search coverage extended in `tests/unit/settingsSearch.test.ts` — **12 passed** (suite)
- Combined: `npx jest tests/unit/outputBranding.test.ts tests/unit/settingsSearch.test.ts --forceExit` — **16 passed**
- Jest `moduleNameMapper` updated so `.png` imports mock cleanly in unit tests

## Out of scope (per ticket)

- Full operator chrome re-theme
- Theme packs / neat loops
- Hotkey remapping (VRS-071)
