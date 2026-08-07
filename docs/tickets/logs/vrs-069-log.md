# VRS-069 - Settings Hub Log

**Ticket:** VRS-069  
**Epic:** 17 (Settings Hub)  
**Status:** Complete  
**Opened:** Epic 17 settings hub  
**Updated:** 2026-08-07 (docs pass; shipped in PR #19 / merge before Agenda work)

## Summary

Replace the single-scroll Application Settings modal with a two-pane Settings Hub so operators can find day-to-day preferences without hunting through one long dialog. Existing controls stay on the same `settingsStore` / IPC path; Appearance and Shortcuts sections are ready to host VRS-070 / VRS-071.

## Key Changes

### Two-pane hub (`SettingsHub`)

- Gear / menu still open the same Settings flow via `SettingsHub` from `App`.
- **Left:** flat sidebar of sections (Discord / VS Code style).
- **Right:** one section at a time with shared chrome (title, blurb, rows, Reset where appropriate).
- **Top:** title, search field, close. Modal footer hidden (`footer={null}`).
- `Modal`/`Dialog` extended with `headerExtra`, `bodyClassName`, and `footer={null}` so the hub can own layout without the default Close footer.

### Section map

| Section                  | Content                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| General                  | Startup, language, auto-update, default project location, performance mode, recent projects, custom templates |
| Appearance               | Operator theme (light/dark/system); ready for VRS-070 branding                                                |
| Outputs & Displays       | Display routing, output enablement, stream/chroma (OBS / green-screen keywords)                               |
| Media / Library / Import | Song library import/export, Bible translations, scripture version display                                     |
| Shortcuts                | Existing shortcut binding UI; ready for VRS-071                                                               |
| Backup                   | Backup & restore                                                                                              |
| Diagnostics              | System status & diagnostics (export logs, FFmpeg checks, etc.)                                                |
| About                    | App version / build                                                                                           |

Shared chrome lives in `SettingsSectionChrome`; section bodies under `components/settings/sections/`.

### Search

- Catalog + resolver in `settingsSearch.ts` (`SETTINGS_SEARCH_INDEX`, `resolveSettingsSearch`, `isSettingsRowVisible`).
- Query matches labels, section names, and keywords (e.g. `OBS` → Outputs).
- Matching filters sidebar + rows; jumps to the best-matching section; empty query shows everything.
- Unit tests: `tests/unit/settingsSearch.test.ts` — **10 passed** (`npx jest tests/unit/settingsSearch.test.ts --forceExit`).

### App extraction

- Settings UI and related handlers moved out of the monolithic `App` settings modal into hub sections (diagnostics, shortcuts recording, library import, etc. now live in section components).

## How to verify

1. Open Settings from gear / menu — two-pane hub with sidebar sections and no preference regressions.
2. Search for labels/keywords (e.g. `OBS`, `backup`, `theme`) — sidebar/rows filter and active section jumps.
3. Confirm Backup and Diagnostics still work; Shortcuts and Appearance sections open and are ready for 070/071.
4. Run `npx jest tests/unit/settingsSearch.test.ts --forceExit`.

## Out of scope

- Output / presentation branding (logo, default presentation font) — **VRS-070** (hosted in Appearance)
- Shortcut conflict / advanced shortcut UX — **VRS-071** (hosted in Shortcuts)
- Full dual source-of-truth settings cleanup — **VRS-083**
- Backup safety hardening — **VRS-086**
- Empty AI / Plugins / API Integrations tabs; full theme editor; output engine changes (Epic 13)

## Epic

Settings UX epic starts with this hub; merge when proceeding to the next ticket (do not merge until then).
