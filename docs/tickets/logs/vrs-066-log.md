# VRS-066 - Optimize Large Libraries Log

## Summary

Scale large song/media libraries so browsing, search, and import stay responsive: virtualize primary lists with react-window, add SQLite FTS5 for capped keyword search with deferred lyrics payloads, chunk bulk imports with progress, and generate media thumbnails on demand instead of on library open.

## Key Changes

### Virtualized lists (react-window)

- Added `react-window` and a thin `VirtualList` / grid wrapper under `src/renderer/src/components/ui/VirtualList.tsx`.
- Wired virtualization into `SongLibraryBrowser` and `MediaBrowser` so long libraries do not mount every row.
- Global/search surfaces reuse the same pattern where lists are large.

### FTS5 search + deferred lyrics

- Migration `0009_songs_fts.sql`: `songs_fts` FTS5 virtual table (title, artist, lyrics; porter unicode61).
- `songFts` / `songFtsHelpers` keep the index in sync on create/update/delete; IPC `songs:search` returns capped hits (100–200).
- Library list projection omits lyrics/verseArrangement (`NULL`); full lyrics load only when opening/editing a song.
- `songStore` debounces FTS search; `globalSearch` uses `searchSongs` instead of scanning in-memory lyrics.

### Chunked / non-blocking import

- Song import in `App.tsx` processes pending items in chunks of 20 with progress updates so the UI can breathe.
- Media import continues to emit `media:importProgress` from main for operator feedback during large folder imports.

### On-demand thumbnails

- `thumbnailQueue` caps concurrent thumbnail generation.
- `MediaBrowser` enqueues thumbs for visible/needed items only — opening the Media Library no longer forces a full generation storm; completed thumbs remain cacheable via existing paths.

### Tests / deps

- Unit tests: `songFtsHelpers`, `thumbnailQueue`, `songStore`, `globalSearch` (plus jest setup tweaks).
- `package.json` / lock: `react-window`.
- Re-run: `npx jest` on those four suites — **49 passed**.

## How to verify

1. Scroll a large song library and media browser — only nearby rows render; scrolling stays smooth.
2. Search library / global search with a multi-thousand song DB — results stay capped and responsive; lyrics are not in list payloads.
3. Import a large song or media batch — progress updates; workspace remains usable.
4. Open Media Library with many files — thumbs generate gradually via the queue, not all at once.
5. Unit tests above pass.

## Out of scope

- Startup ordering / cold-start work — **VRS-067**
- Leak/cache teardown and long-session memory policy — **VRS-068**
- Semantic / meaning-based search — **VRS-073**
- Crash session restore UI (VRS-063) and related diagnostics polish already covered elsewhere
