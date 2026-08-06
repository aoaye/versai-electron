# VRS-061 — Implement Recents / Favorites System Log

## Summary

Productivity hub for Epic 14: usage tracking for media and slide decks (songs already logged), separate Pinned / Recent / Frequent quick-access strips, favorite pins on media and decks, recent services labeling, and empty-flow “Frequently used” starter suggestions. Search ranking consumes media favorites and frequency via `buildUsageSignals`.

## Key Changes

- **Migration `0008_favorites_usage`**: `media.is_favorite`, `slides.is_favorite`.
- **`usageRepository.ts`**: `logItemUsage`, recent/most-used/favorites for media and slides, `getSuggestedStarterSongIds`.
- **IPC / preload / types**: media + slides favorite/usage APIs; `songs:getSuggestedStarters`.
- **Stores**: `mediaStore` / `slideStore` usage lists + toggle/log.
- **UI**: `QuickAccessStrip` in Song Library and Media Browser; Service Flow empty-state suggestions; home “Recent Services”.
- **Search**: `buildUsageSignals` includes media favorites and most-used.

## How to verify

1. Open songs — Pinned / Recent / Frequent chips appear after usage/favorites exist.
2. Preview a song / select media / preview a deck — Recent lists update after re-open or refresh.
3. Pin a media item or slide deck (deck context menu Pin) — appears under Pinned.
4. Empty service flow shows Frequently used songs; click adds to flow.
5. Home screen lists Recent Services (formerly Recent Projects).
6. Global search boosts favorited / frequently used songs and media.

## Phase notes

- True pairwise co-occurrence across saved services is deferred; starters use most-used / favorites (ticket phase 5 lite).
- Multi-select insert / drag remain VRS-060 phase 2.

## Polish (follow-up)

- Quick Access strip is **collapsed by default** (expand header to show Pinned / Recent / Frequent); collapse state remembered per panel via `localStorage`.

## Epic 14

Closes the Search + Productivity epic with VRS-059 / VRS-060 / VRS-061.
