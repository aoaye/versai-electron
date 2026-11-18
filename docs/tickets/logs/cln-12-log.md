# CLN-12 — Link Agenda items to Library resources & unify Search/PPTX

## Design Review

- **Reviewer:** Independent `self` subagent (`0054c659`)
- **Scope & Entanglement Note:** `cln-12` spans 3 distinct workstreams: (A) Structural Dedup (OOXML PPTX parser unification in `pptxParser.ts`/`presentationImport.ts`, `createDocumentController<THandle>()`, `MediaBrowser` convert-to-native dedup), (B) Search Unification (`songs_fts` `tags` column + migration + `RetrievalEngine.searchSongs` + removing client-side `songStore` tag fallback + `archiveFts` query helper reuse), and (C) Agenda ↔ Library Linking & Live/Preview Sync (`ProjectItem.librarySlideId`/`libraryMediaId`, `reconcileAgendaWithLibrary.ts`, `SongEditor`/`songDocumentSave` `latestVersionId` preservation, `media:autoRelinkFolder` relinked items payload, `presentationStore`/`mediaStore`/`useOutputStore`/`lyricTrackingLiveBind` reconciliation).
- **Blast radius:**
  - **Shared / IPC / DB:** `src/shared/types.ts` (`ProjectItem`), `src/shared/mediaPath.ts`, `src/shared/ipc/versaiApi.ts`, `src/db/songFts.ts`, `src/db/songFtsHelpers.ts`, `src/db/archiveFts.ts`, `src/db/migrations/0037_songs_fts_tags.sql`, `src/db/repositories/songRepository.ts`.
  - **Main:** `src/main/services/pptxParser.ts`, `src/main/presentationImport.ts`, `src/main/services/pptxService.ts`, `src/main/ipc/handlers/media.ts`, `src/main/retrieval/retrievalEngine.ts`, `src/main/ipc/handlers/songs.ts`.
  - **Renderer:** `src/renderer/src/agenda/addToAgendaBuilders.ts`, `useAddToAgenda.ts`, `reconcileAgendaWithLibrary.ts`, `src/renderer/src/documents/createDocumentController.ts`, `songDocumentController.ts`, `slideDeckDocumentController.ts`, `songDocumentSave.ts`, `slideDeckDocumentSave.ts`, `src/renderer/src/components/workspace/SongEditor.tsx`, `MediaBrowser.tsx`, `src/renderer/src/stores/songStore.ts`.
- **Key Edge Cases & Pre-existing Gaps Identified:**
  1. `SongEditor.tsx` (L229–256) discards `res.data.versionId` from `saveContentVersion`, and `songDocumentSave.ts:55` hardcodes `latestVersionId: null`; plus `songVersionPolicy` (`pinned` vs `follow_latest`) must be respected carefully during song reconciliation.
  2. Existing DBs with 4-column `songs_fts` pass row-count checks in `ensureSongsFtsReady()` and fail without a `PRAGMA table_info(songs_fts)` column check + migration `0037`. Also `updateSong`/`saveContentVersion` must preserve existing `song_tags` in `songs_fts` when `tags === undefined`.
  3. `media:autoRelinkFolder` only returns `{ relinkedCount }` without `relinkedItems`, so `MediaBrowser` needs the relinked `{ id, oldFilePath, newFilePath, media }` list or store diff + normalized Windows/UNC/`local-file://` path matching (`normalizeMediaPathKey`).
  4. `pptxParser.ts` and `presentationImport.ts` have opposite `&amp;` double-decoding bugs and need a single-pass XML entity decoder in `pptxParser.ts` (without top-level `electron` imports).
  5. Active live presentation reconciliation must update `presentationStore.liveSlides`, `useOutputStore.liveOutputText`, `mediaStore` (`previewBackgroundMedia`/`liveBackgroundMedia`), and `syncLyricTrackingForLiveItem` — not just `serviceFlowStore.slidesByItemId`.
- **Test plan:** Unit tests for `mediaPath`, `reconcileAgendaWithLibrary`, `createDocumentController`, `songs_fts` `tags` migration & query, `RetrievalEngine.searchSongs`, PPTX entity decoding; update `songStore.test.ts` and expand `addToAgendaBuilders.test.ts`, `projectRoundTrip.test.ts`, `pptxService.test.ts`, `presentationImport.test.ts`, `songFtsHelpers.test.ts`; run `npm run typecheck`, `npm run lint`, and targeted/full Jest suites.

## Implementation Review — Iteration 1

- **Reviewer:** Independent `self` subagent (`df4043bb`)
- **Verdict:** `CHANGES_REQUIRED`
- **Findings addressed:**
  1. Returned `relinkedItems` (`{ id, oldPath, newPath }[]`) from `media:autoRelinkFolder` (`src/main/ipc/handlers/media.ts`, `src/shared/ipc/versaiApi.ts`) and handled `oldPath: null` + `videoPath`/`posterPath` elements in `reconcileAgendaMediaRelink`.
  2. Extracted `normalizeMediaPathForMatch` / `mediaPathsMatch` into `src/shared/mediaPath.ts` and reused `parseLibrarySongIdFromAgendaItemId`, `syncLiveOutputText`, and `presentationStore.setLoop` in `reconcileAgendaWithLibrary.ts`, eliminating prefix-collision risk and mid-await deletion races.
  3. Added `reconcileAgendaDeckUpdate` to `slideDeckDocumentConvert.ts` and `slideStore.updateSlideDeck`, removed `MediaBrowser.tsx`'s inline `convertToNative` duplicate, awaited `reconcileAgendaSongUpdate` in `songDocumentSave.ts`, and aligned `versionId?: string | null` in `SongDocumentPanel.tsx`.
  4. Consolidated `parseXfrm`, `parsePptxTextShape`, and single-pass `decodeXmlEntities` (clamped `0..0x10ffff`) in `src/main/services/pptxParser.ts` and removed duplicates from `src/main/presentationImport.ts`.
  5. Cached `songs_fts` schema readiness in `src/db/songFts.ts`, added `ensureSongsFtsTable()` to `deleteSongFromFts`, quoted `-`/`'` tokens in `songFtsHelpers.ts` for FTS5 hyphenated tag queries, exposed `RetrievalEngine.searchSongs` (`src/main/ipc/handlers/songs.ts` -> `getRetrievalEngine().searchSongs`), and removed the client tag-scan fallback from `src/renderer/src/stores/songStore.ts`.
  6. Added unit tests covering `media:autoRelinkFolder` (`tests/unit/ipc/mediaAutoRelink.test.ts`), `RetrievalEngine.searchSongs`, hyphenated/`deleteSong` `songs_fts` behavior, prefix-collision & `oldPath: null` & `videoPath`/`posterPath` & save/convert wiring (`reconcileAgendaWithLibrary.test.tsx`), `librarySlideId`/`libraryMediaId` round-trip (`projectRoundTrip.test.ts`), out-of-range XML entities (`pptxService.test.ts`), and FTS tag search (`songStore.test.ts`).

## Implementation Review — Iteration 2

- **Reviewer:** Independent fresh `self` subagent (`9e425dd3`)
- **Verdict:** `PASS` across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Verified gates:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors).
  - Targeted CLN-12 Jest suites (19 suites: 18 `node` [107 tests] + 1 `jsdom` [7 tests] = 114/114 tests passed) and `tests/unit/retrieval` excluding pre-existing Windows `|` artifact tests (`modelManager|vectorIndex`): 9/9 suites, 94/94 tests passed.

## Completion Summary

- Added `librarySlideId` and `libraryMediaId` to `ProjectItem` (`src/shared/types.ts`), populated them in `addToAgendaBuilders.ts` / `useAddToAgenda.ts`, and implemented `reconcileAgendaWithLibrary.ts` (`src/shared/mediaPath.ts` for normalized path matching) wired from `SongEditor`, `songDocumentSave`, `slideDeckDocumentSave`, `slideDeckDocumentConvert`, `slideStore.updateSlideDeck`, and `MediaBrowser` (`handleRelinkItem` / `media:autoRelinkFolder`).
- Consolidated OOXML PPTX/ODP text/shape/transform/entity parsing into `src/main/services/pptxParser.ts`, extracted `createDocumentController<THandle>()` in `src/renderer/src/documents/createDocumentController.ts` for both Song and Slide Deck controllers, indexed song `tags` in `songs_fts` (with legacy 4-col auto-upgrade, schema caching, and FTS5 hyphen quoting), and routed `songs:search` through `RetrievalEngine.searchSongs`.
