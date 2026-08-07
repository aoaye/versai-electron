# VRS-071 - Hotkey Customization Log

## Summary

Make keyboard shortcuts fully remappable from Settings → Shortcuts: shared catalog, 1–9 preview slide jump, remappable preview nav, conflict/reserved checks, Esc-cancel capture, restore defaults, and footer sync.

## Key Changes

### Shared catalog (`src/shared/keyboardShortcuts.ts`)

- `DEFAULT_SHORTCUTS`, action metadata + categories, `RESERVED_SHORTCUTS` (incl. Ctrl+K)
- Helpers: `normalizeChord`, `mergeWithDefaults`, `findConflicts`, `matchShortcut`, jump index helpers
- Extended `KeyboardShortcuts` type with `previewNextSlide` / `previewPrevSlide` / `jumpSlide1`–`9`

### Shortcuts UI

- Categories: Navigation, Presentation, Outputs, Application
- Capture: Esc cancels; reserved + conflict reject with toast
- Per-row Reset + Restore Defaults
- Search keywords: jump, 1-9, remap, restore defaults

### App handlers

- Preview Shift+arrows replaced by remappable bindings
- Digits 1–9 jump to preview deck slide N (no-op if out of range)
- Footer bindings read from `mergeWithDefaults(shortcuts)`

## Tests

- `tests/unit/keyboardShortcuts.test.ts` — **12 passed** (`npx jest tests/unit/keyboardShortcuts.test.ts --forceExit`)

## Out of scope

- Remapping pointer gestures / double-click
- Remappable undo/redo
- Auto Live / Follow Preview
