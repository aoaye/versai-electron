# UI-24 Log — Redesign Live Audio & AI Settings Page & Add Persistent Mic-Active Indicator

## Design Review

Reviewed by subagent `87ea54eb` (2026-12-02) before implementation.

### Blast Radius
- **Modified components & wiring:**
  - `src/renderer/src/components/workspace/TitleBar.tsx` — Add persistent green mic-active privacy indicator (`data-testid="titlebar-mic-active-indicator"`) in the right `no-drag` zone (left of window controls) subscribed to `useAudioCaptureStore((s) => s.isCapturing)`, with optional `onOpenAudioSettings?: () => void`.
  - `src/renderer/src/components/settings/SettingsHub.tsx` — Add optional `initialSection?: SettingsSectionId` prop so opening Settings from the mic indicator lands directly on `'audio'`.
  - `src/renderer/src/App.tsx` — Track `settingsSection` (default `'general'`, reset on close) and wire `onOpenAudioSettings` on `TitleBar` + `initialSection` on `SettingsHub`.
  - `src/renderer/src/components/settings/sections/AudioSection.tsx` — Remove `Show live transcript` (`live-transcript-visible`) and locked `Automation level` (`live-automation-level`) dropdown jargon; standardize rows on `SettingsToggleRow` / `SettingsFieldLabel` + `InfoTooltip` without `max-w-lg` right-rail caps; split cleanly into **Essential** vs. **`advancedMode`-gated** Advanced controls (revealing matching advanced rows when `matchingIds !== null` during Settings search).
  - `src/renderer/src/components/settings/settingsSearch.ts` — Remove `live-transcript-visible` and `live-automation-level` entries from `SETTINGS_SEARCH_INDEX`.
- **Impacted tests:**
  - `tests/unit/titleBar.test.tsx`, `tests/unit/components/AudioSection.test.tsx`, `tests/unit/settingsSearch.test.ts`.

### Duplication & Primitive Reuse
- Reuse `SettingsSectionChrome`, `SettingsRow`, `SettingsFieldLabel`, and `SettingsToggleRow` from `SettingsSectionChrome.tsx` instead of hand-rolled `<Label>`/`<Switch>` blocks and `.max-w-lg` width caps.
- Reuse `useSettingsStore((s) => s.advancedMode)` (`UI-19`) and `useAudioCaptureStore((s) => s.isCapturing)` (avoiding `levelRms` subscriptions in `TitleBar`).

### Edge Cases & Decisions
- Hide mic indicator whenever `isCapturing === false` (including permission denied / capture error when `audioCaptureEnabled` is true).
- Keep the indicator inside TitleBar's `no-drag` right container so clicks, hover tooltips, and keyboard focus work above fullscreen overlays (`ServiceReviewWorkspace`, `ArchiveWorkspace`).
- Render matching advanced rows in `AudioSection.tsx` when `matchingIds !== null` even if `advancedMode` is off so global Settings search never lands on an empty section.

## Implementation Review

Reviewed independently by two fresh subagents (`0af88de9` and `ed420fab`, 2026-12-02) against the `ui-24` diff (`origin/main` `035b5f8` + working tree changes).

- **Verdict:** **PASS** (both reviewers, across all seven dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Quality gate verification:**
  - `npm run typecheck` (`tsconfig.node.json` & `tsconfig.web.json`): **PASS** (0 errors).
  - `npx eslint` on changed/new `.ts`/`.tsx` files & `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:999`).
  - Targeted UI-24 Jest suites: **3/3 suites, 40/40 tests passed** (`tests/unit/titleBar.test.tsx`, `tests/unit/settingsSearch.test.ts`, `tests/unit/components/AudioSection.test.tsx`).

## Implementation Review — Iteration 2 (Side-Thread Plan Delta)

Reviewed independently by two fresh subagents (`847f3f80` and `a660dcef`, 2026-12-02) against the updated `ui-24` branch (red non-pulsing `LiveMicIcon` in `TitleBar`, `ToastOptions.icon` / `ToastItem.icon`, and `useAudioCaptureToast` transition handoff).

- **Verdict:** **PASS** (both reviewers, across all seven dimensions: UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Quality gate verification:**
  - `npm run typecheck`: **PASS** (0 errors).
  - `npx eslint` on changed files & `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:1001`).
  - Targeted UI-24 Jest suites: **3/3 suites, 41/41 tests passed** (`tests/unit/titleBar.test.tsx`, `tests/unit/settingsSearch.test.ts`, `tests/unit/components/AudioSection.test.tsx`).

## Completion Summary

- **Persistent Mic-Active Privacy Indicator (`TitleBar.tsx`, `Toast.tsx`, `useAudioCaptureToast.tsx`, `SettingsHub.tsx`, `App.tsx`):**
  - Added `data-testid="titlebar-mic-active-indicator"` as a non-pulsing red `LiveMicIcon` (`Microphone` `text-status-recording`, distinct from the left-side green Save dot and pulsing `REC` badge) in `TitleBar`'s right `no-drag` zone subscribed to `useAudioCaptureStore((s) => s.isCapturing)`. Displays tooltip/label and opens `SettingsHub` directly to `'audio'` via `initialSection`.
  - Extended `Toast.tsx` (`ToastOptions.icon` / `ToastItem.icon`) and added `useAudioCaptureToast` to fire a `"Microphone active — live audio capture enabled"` toast with the identical `LiveMicIcon` on a `false -> true` capture transition.
- **Restructured Live Audio & AI Settings (`AudioSection.tsx`, `settingsSearch.ts`):**
  - Removed redundant `Show live transcript` (`live-transcript-visible`) and locked `Automation level` (`live-automation-level` `"field calibration"`) controls from both `AudioSection.tsx` and `SETTINGS_SEARCH_INDEX`.
  - Standardized all rows onto uniform full-width `SettingsToggleRow` and `SettingsFieldLabel` + `(i)` `InfoTooltip` primitives with `SelectTrigger size="sm"` and `Input inputSize="sm"`, removing `.max-w-lg` row caps.
  - Separated **Essential** controls (capture, input device, conditional stereo channel, level meter, transcription backend, scripture search quality, auto-agenda, recording default, transcript retention) from **Advanced & Production** controls (`ADVANCED_ROW_IDS`: topology, routing matrix, mic processing, VAD, diagnostics, LTC/MTC time code, recording retention/wipe), gated behind `advancedMode` while revealing matching rows during Settings search.
- **Tests:** Updated and expanded `tests/unit/titleBar.test.tsx`, `tests/unit/components/AudioSection.test.tsx`, and `tests/unit/settingsSearch.test.ts`. Also tracked user-requested UI audit/ticket files (`docs/tickets/ui-cleanup/ui-27.md`, `docs/ui-checklist.md`, `scripts/ui-tour.mjs`, `.agents/skills/`) in the branch commit.
