# VRS-060 — Add Quick Insert Commands Log

## Summary

Palette-scoped keyboard actions on universal search results: preview, go live, add to flow (context-aware insert), and edit. Shortcuts only apply while the search bar is focused — Song Editor Enter still inserts newlines.

## Key Changes

- **`src/renderer/src/search/insertServiceItem.ts`**: `insertAfterActive` + `searchActionFromEnterKey` helpers.
- **`GlobalSearchBar.tsx`**: Enter / ⇧Enter / ⌃Enter / ⌥Enter → `onResultAction`; footer hint; click still previews.
- **`App.tsx`**: `handleGlobalSearchAction` wires preview / go live / add / edit; song/media/deck/scripture add helpers insert after `activeServiceId` (else append). Standalone `action:` rows execute go-live or prompt for content.
- **Tests**: `tests/unit/insertServiceItem.test.ts`.

## How to verify

1. Focus search (Ctrl+F / Ctrl+K), select a song → Enter previews.
2. Shift+Enter on a song → preview goes live.
3. Select a flow item, Ctrl+Enter on another song → new item inserts **after** the selected one.
4. With nothing selected, Ctrl+Enter appends to end.
5. Alt+Enter on a song opens Song Editor.
6. Type lyrics in Song Editor — Enter still makes a new line (shortcuts not global).
7. `action:live` → Go Live uses current preview.

## Phase 2 (not in this PR)

- Multi-select insert
- Drag search result → Service Flow

## Notes

- Deck Alt+Enter explains import-only authoring (VRS-046 retracted).
- Media add requires a library match (path-only results cannot invent MediaInfo).
