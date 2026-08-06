# VRS-059 — Build Global Search Engine Log

## Summary

Expanded the top-bar Ctrl+F search from agenda-only matching into a unified global search across songs, scriptures, media, slide decks, agenda items/slides, and recents.

## Key Changes

- **`src/renderer/src/search/globalSearch.ts`**: Shared result model + `runGlobalSearch` orchestrator with per-source limits and scoring.
- **`media:search` IPC**: `searchMedia` in media repository (title/path LIKE), wired through preload + types.
- **`GlobalSearchBar`**: Debounced popover with type pills, loading/empty states, ↑/↓/Enter/Esc keyboard navigation.
- **`App.tsx`**: Replaced agenda-only parser with fan-out search and click-to-open handlers for each result type.

## How to verify

1. Ctrl+F focuses the search bar.
2. Type a song title / lyric word → Song result opens library preview.
3. With a Bible installed, search a common word → Scripture result loads the verse.
4. Search a media filename → Media Preview opens.
5. Search a slide deck title → deck preview opens.
6. Search an agenda item or slide text → selects that service item/slide.
7. Arrow keys + Enter select a result; Esc clears.

## Notes

- Quick-insert-to-agenda (VRS-060) and favorites productization (VRS-061) are out of scope.
- Media search is SQL LIKE on title/path (no FTS); large-library virtualization is VRS-066.
