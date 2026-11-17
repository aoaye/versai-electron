### CLN-07 — Unify Live Take, Agenda/Library/Suggestion presentation & Scripture alignment

**Epic:** Consolidation & Clean-up (Wave 2)
**Status:** Not started
**Blocked by:** CLN-06
**Blocks:** CLN-11

### Background

1. `handleDoubleClickItem` (`App.tsx:874,897`) calls `setPreviewBackgroundMedia('')` after `presentAgendaItem`, pausing the just-promoted Live video; `applyAgendaMediaLive` and `applyMediaHotTake` (`goLiveSequences.ts:105-143`) leave stale `liveSlides` superimposed over video and skip `FIRST_LIVE` service-run creation.
2. `SongLibraryBrowser` (`+` button), `ScriptureLibraryBrowser` (Enter & context menu), and `liveSuggestionStore.acceptCard` bypass `useAlignedScriptureSlides` and drop secondary Bible translations.
3. `LyricFollowPanel.tsx:35-43` (`cueToPreview`) sets `activeSlideId` without aligning `activeServiceId` or clearing `transientPreviewSlides`, breaking when Preview != Live.

### Proposal

- Consolidate `presentationStore.goLive()` and `goLiveSequences.ts` into a single Take coordinator.
- Extract `buildAlignedAndFittedScriptureSlides` and use it across `ScriptureViewer`, `SongLibraryBrowser`, `ScriptureLibraryBrowser`, and `liveSuggestionStore.acceptCard`.
- Align `activeServiceId` and clear `transientPreviewSlides` in `LyricFollowPanel` `cueToPreview`.

### Acceptance criteria

- [ ] Double-clicking an agenda item does not pause Live video; double-clicking media clears `liveSlides` and records `FIRST_LIVE`.
- [ ] All 4 scripture entry points + live suggestions honour `secondaryTranslationId`.
- [ ] `npm run typecheck`, `npm run lint`, and targeted unit tests pass.
