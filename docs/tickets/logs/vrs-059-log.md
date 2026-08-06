# VRS-059 — Build Universal Search Engine Log

## Summary

Expanded the top-bar search into a palette-ready universal search across songs, media, slide decks, agenda items/slides, and recents. Scripture stays in its dedicated bar. Ranking hooks, type prefixes, and an action-capable result model land here; insert chords and usage DB belong to VRS-060 / VRS-061.

## Key Changes

- **`src/renderer/src/search/globalSearch.ts`**: Shared result model (content + optional actions), prefix parser (`song:`, `media:`, `slide:`, `agenda:`, `action:`), ranked scoring (exact / prefix / includes + recent / favorite / frequency boosts).
- **`media:search` IPC**: `searchMedia` in media repository (title/path LIKE), wired through preload + types.
- **`GlobalSearchBar`**: Debounced popover with type pills, loading/empty states, ↑/↓/Enter/Esc; Ctrl+F and Ctrl+K focus.
- **`App.tsx`**: Fan-out search and click-to-open handlers; ranking consumes song `isFavorite`, `recentSongs`, and `mostUsedSongs` via `buildUsageSignals` (media usage/favorites still VRS-061).

## How to verify

1. Ctrl+F or Ctrl+K focuses the search bar.
2. Type a song title / lyric word → Song result opens library preview.
3. `song:grace` only returns song-typed results; `media:`, `slide:`, `agenda:` likewise.
4. Search a media filename → Media Preview or background path as appropriate.
5. Search a slide deck title → deck preview opens.
6. Search an agenda item or slide text → selects that service item/slide.
7. Arrow keys + Enter select a result; Esc clears. Enter in Song Editor still inserts newlines (palette-scoped).

## Notes

- Quick-insert chords (VRS-060) and favorites/usage productization (VRS-061) remain separate.
- Media search is SQL LIKE on title/path (no FTS); large-library virtualization is VRS-066.
- Semantic search is VRS-073 — out of scope.
