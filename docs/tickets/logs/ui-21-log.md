# UI-21 Log — Redesign Song Editor Layout & Collapsible Stage Chord Controls

## Design Review

Reviewed by subagent `53e143c1` (2026-12-01) before implementation.

### Blast Radius

- **Modified components & hooks:**
  - `src/renderer/src/components/workspace/SongEditor.tsx` — Pinned top metadata/save header, single consolidated section-marker toolbar, hidden inactive AI tool buttons, flexible Lyrics & Chords body, and bottom collapsible Stage accordion.
  - `src/renderer/src/components/workspace/SongMusicControls.tsx` — Collapsible `"Music & Chords (Stage)"` accordion (`defaultOpen = false`) with collapsed metadata summary `<Badge>` pills and sibling `<InfoTooltip>`.
  - `src/renderer/src/hooks/useSongEditorHistory.ts` — Discovered during component testing that React 19 defers `setState` updater callbacks, causing synchronous `dispatch()` to throw `Cannot read properties of null (reading 'conflicts')`; updated hook to track `stateRef.current` synchronously alongside React state.
  - `src/renderer/src/components/workspace/SongEditorHelpModal.tsx` — Updated Section Tags instructions to match the consolidated `+ Verse` / `+ Chorus` / etc. toolbar buttons (replacing stale `[verse]` palette instructions).
- **Modified / added tests:**
  - `tests/unit/workspace/songEditorAiGating.test.tsx` — Updated assertions from disabled buttons + prompt to hidden inactive buttons.
  - `tests/unit/workspace/songEditorLayout.test.tsx` — New tests for top-pinned header & `Save Song` (empty-title validation + happy path), single section-marker toolbar (mouse `mouseDown` + keyboard `Tab` bulk marker insertion vs structured sections), imperative/header undo/redo sync, and collapsible Stage accordion (badges, `InfoTooltip`, toggle).
  - `tests/unit/workspace/useSongEditorHistory.test.ts` — Unit tests for synchronous `dispatch()`, `resolveConflicts: 'block'`, `undo()`, `redo()`, `markSaved()`, and `replaceDocument()`.
- **Verified callers:**
  - `src/renderer/src/components/workspace/SongDocumentPanel.tsx` is the sole production caller of `SongEditor`; `SongEditorProps` and `SongEditorRef` stay unchanged.
  - `SongEditor.tsx` is the sole caller of `SongMusicControls` and `useSongEditorHistory`.

### Duplication & Primitive Reuse

- Reuse `InfoTooltip`, `Badge`, `Input`, and `Button` from `src/renderer/src/components/ui`.
- Follow existing button + `aria-expanded`/`aria-controls` + `CaretRight`/`CaretDown` accordion convention (`OutputManager.tsx`, `MediaBrowser.tsx`, `ProductionPreflightDialog.tsx`), keeping summary `<Badge>` pills and `<InfoTooltip>` as siblings of the toggle `<Button>` (never nested inside `<button>`).

### Edge Cases & Decisions

- Root editor container uses `@container` + `@[420px]:grid-cols-3` so narrow Dockview panels (`minWidthPx: 320`) stack `Artist` / `Composer` / `Tags` instead of squeezing 3 columns.
- Empty song state omits `min-h-[240px]` on the sections container (`orderedOccurrences.length === 0`) to avoid ~200px of blank vertical space above `Music & Chords (Stage)`.
- Collapsed accordion displays active summary badges (`Key`, `Display`, `Capo`, `BPM`, time signature) as siblings of the toggle button so stage settings remain glanceable and the toggle button's accessible name stays `"Music & Chords (Stage)"`.
- `SongSectionType` (`src/shared/types.ts:564`) defines 5 section types (`verse`, `chorus`, `bridge`, `tag`, `outro` — no `pre-chorus` in model); consolidated toolbar keeps those 5 valid types.
- Single section-marker toolbar supports both mouse (`onMouseDown={(e) => e.preventDefault()}`) and keyboard (`bulkToolbarTargetRef` tracking focus between Bulk textarea and toolbar) marker insertion, falling back to structured `insert_section` (and bumping `bulkDraftSyncEpoch` when in sync) outside Bulk lyrics.
- `useImperativeHandle` `undo()` / `redo()` bump `bulkDraftSyncEpoch` to match toolbar/keyboard undo/redo.

## Implementation Review — Iteration 1

**Reviewer:** `75952042` (`research` subagent)
**Verdict:** `CHANGES_REQUIRED` (Correctness, Performance, Architecture: `PASS`; UX, Edge cases, Testing, Consistency: `CHANGES_REQUIRED`).

**Findings & Fixes Applied:**

1. **`SongMusicControls.tsx`:** Moved collapsed summary `<Badge>` container out of `<Button>` as a sibling in a `flex-wrap` row (avoiding flow `<div>` inside `<button>`, preserving toggle button accessible name, and preventing narrow-panel truncation); set `side="left"` on `<InfoTooltip>` so it never clips at the right edge of the scrollable container.
2. **`SongEditorHelpModal.tsx`:** Updated Section Tags guide copy (`lines 158-169`) from removed `[verse]` palette buttons to the consolidated `+ Verse` / `+ Chorus` toolbar workflow.
3. **`SongEditor.tsx`:** Added `@container` + `@[420px]:grid-cols-3` for narrow Dockview panels, conditional `min-h-[240px]` when `orderedOccurrences.length > 0`, `title` tooltips on toolbar buttons, and `bulkToolbarTargetRef` focus/blur handling so keyboard navigation from Bulk lyrics to the toolbar inserts `[type]` markers cleanly.
4. **Tests & Log:** Added `tests/unit/workspace/useSongEditorHistory.test.ts`, expanded `tests/unit/workspace/songEditorLayout.test.tsx` (happy-path Save, header/ref undo/redo, real `mouseDown` + keyboard `Tab` focus preservation, dynamic `Capo` / `Display` summary badges, `InfoTooltip` reveal), and documented `useSongEditorHistory.ts`, `SongEditorHelpModal.tsx`, and 5 `SongSectionType` types in this log.

## Implementation Review — Iteration 2

**Reviewer:** `16c13103` (`research` subagent)
**Verdict:** `CHANGES_REQUIRED` (Correctness, Performance, Architecture, Consistency: `PASS`; UX, Edge cases, Testing: `CHANGES_REQUIRED`).

**Findings & Fixes Applied:**

1. **`SongEditor.tsx` DOM focus order (`Shift+Tab`):** `Apply lyrics` previously sat between `section-marker-toolbar` and the Bulk lyrics `Textarea`, causing `Shift+Tab` from `Textarea` to blur through `Apply lyrics` and reset `bulkToolbarTargetRef`. Moved `Apply lyrics` into the Bulk lyrics footer row below `Textarea`, so `Shift+Tab` from `Textarea` moves directly into `section-marker-toolbar` (and `Tab` moves naturally to `Apply lyrics`). Also added `items-end` on `@[420px]:grid-cols-3` and updated empty-state copy to reference the toolbar above.
2. **`songEditorLayout.test.tsx`:** Replaced synthetic `bridgeBtn.focus()` with real `userEvent` `await user.tab({ shift: true })` + `Enter` testing, and added a test covering `SongEditorHelpModal` copy after clicking `How to use`.
3. **`SongEditorHelpModal.tsx`:** Added `role="dialog"`, `aria-modal="true"`, and `aria-label="Lyrics Editor — How It Works"` to the modal panel.

## Implementation Review — Iteration 3

**Reviewer:** `b2dd8035` (`research` subagent)
**Verdict:** `PASS` across all 7 dimensions (`UX`, `Correctness`, `Edge cases`, `Performance`, `Testing`, `Architecture`, `Consistency`).

**Quality Gates Verified by Implementer (`task-3347`) and Reviewer (`b2dd8035`):**

- `npm run typecheck` (`typecheck:node` + `typecheck:web`): 0 errors (exit 0).
- `npx eslint` on all 7 changed/new source and test files: 0 errors, 0 warnings (exit 0).
- `npx jest tests/unit/workspace/songEditorAiGating.test.tsx tests/unit/workspace/songEditorLayout.test.tsx tests/unit/workspace/useSongEditorHistory.test.ts tests/unit/songDocumentAdapter.test.ts tests/unit/shared/songEditorCommands.test.ts`: 5/5 suites passed, 32/32 tests passed (exit 0).

## Completion Summary

Reorganized the Song Editor into a top-down operator workflow in `C:\Users\aoaye\OneDrive\Desktop\versai-electron-ui` on branch `ui-21`:

- **Pinned Top Header (`src/renderer/src/components/workspace/SongEditor.tsx`):** Moved `Title *`, `Undo`/`Redo`, optional `Delete Song`, `Cancel`, primary `Save Song`, compact `Artist` / `Composer` / `Tags (comma-separated)` inputs (`@container` / `@[420px]:grid-cols-3`), and validation/conflict/move banners into a fixed `song-editor-header` above the scrollable `song-editor-body`. Added `noValidate` on `<form>` so blank/whitespace `Title *` submissions reliably surface the `"Title is required"` alert banner instead of being swallowed by browser constraint popups. Synced `bulkDraftSyncEpoch` inside `useImperativeHandle` `undo()`/`redo()`.
- **Single Consolidated Section Toolbar & Bulk Footer (`SongEditor.tsx`, `SongEditorHelpModal.tsx`):** Replaced the duplicate `[verse]` palette and bottom `+ Verse` row with one `section-marker-toolbar` (`+ Verse`, `+ Chorus`, `+ Bridge`, `+ Tag`, `+ Outro`, aligned with `SongSectionType`). Supports mouse `onMouseDown.preventDefault()`, keyboard `Shift+Tab` via `bulkToolbarTargetRef` (with `Apply lyrics` placed below the Bulk `Textarea`), and structured `insert_section` outside Bulk lyrics. Updated `SongEditorHelpModal.tsx` Section Tags instructions and added `role="dialog"` + `aria-modal="true"`.
- **Collapsible Stage Controls (`src/renderer/src/components/workspace/SongMusicControls.tsx`):** Wrapped all 8 Stage chord/tempo/notation controls in a `"Music & Chords (Stage)"` accordion (`defaultOpen = false`), keeping summary `<Badge>` pills (`Key`, `Display`, `Capo`, `BPM`, time signature) and `<InfoTooltip side="left">` as siblings outside the toggle `<Button>`.
- **Hidden Inactive AI Tools (`SongEditor.tsx`):** Rendered each AI tool button only when its capability flag (`isSongAuthoringTaskEnabled`) is active, omitting the container and inline Settings prompt when none are enabled.
- **React 19 State Batching Fix (`src/renderer/src/hooks/useSongEditorHistory.ts`):** Diverged slightly beyond the original component files because new component tests caught `TypeError: Cannot read properties of null (reading 'conflicts')` in React 19 (where `setState` updater callbacks do not run synchronously inside `dispatch()`). Tracked `stateRef.current` synchronously across `dispatch`, `replaceDocument`, `undo`, `redo`, and `markSaved`, and covered it with unit tests in `tests/unit/workspace/useSongEditorHistory.test.ts`.
- **Tests (`tests/unit/workspace/songEditorAiGating.test.tsx`, `tests/unit/workspace/songEditorLayout.test.tsx`, `tests/unit/workspace/useSongEditorHistory.test.ts`):** Updated AI gating assertions for hidden inactive tools and added component/hook tests covering pinned header layout, title validation, happy-path save, single toolbar + `mouseDown` / `Shift+Tab` bulk marker insertion, help modal instructions, imperative/header undo/redo sync, and collapsible Stage accordion/badges/tooltip behavior.
