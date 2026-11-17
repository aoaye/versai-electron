### CLN-12 — Link Agenda items to Library resources & unify Search/PPTX

**Epic:** Consolidation & Clean-up (Wave 4)
**Status:** Not started
**Blocked by:** CLN-01
**Blocks:** None

### Background

Agenda items copy `slidesByItemId` or raw `filePath` strings without propagating library edits or media relinks (and `lyricTrackingLiveBind` reads SQLite while Display renders stale snapshots). `presentationImport.ts` and `pptxParser.ts` duplicate OOXML PPTX parsing; `songDocumentController.ts` and `slideDeckDocumentController.ts` duplicate session boilerplate; and Song search (`songs_fts` + client tag scan) is separate from `RetrievalEngine`.

### Proposal

- Add `librarySlideId` and `libraryMediaId` to `ProjectItem` and reconcile agenda items when library songs, decks, or media paths update.
- Merge `presentationImport.ts` and `pptxParser.ts` into one OOXML parser; extract `createDocumentController<THandle>()`.
- Index song tags in `songs_fts` and consolidate search behind a shared interface.

### Acceptance criteria

- [ ] Editing a song/deck or relinking media in the library updates referencing agenda items.
- [ ] Single OOXML PPTX parser and single generic document controller exist.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
