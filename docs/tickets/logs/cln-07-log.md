# CLN-07 — Unify Live Take, Agenda/Library/Suggestion presentation & Scripture alignment

## Completion Summary

- Fixed `handleDoubleClickItem` in `src/renderer/src/App.tsx` by removing the trailing `setPreviewBackgroundMedia('')` calls that paused just-promoted Live video.
- Unified `goLiveSequences.ts`: `applyMediaHotTake` and `applyAgendaMediaLive` now clear stale `liveSlides`/`liveSlideId`/`liveOutputText` and record live transitions (`FIRST_LIVE`); `applyAgendaItemLive` clears stale `liveBackgroundMedia` when taking a slide item without a preview background.
- Fixed `LyricFollowPanel.tsx` `cueToPreview` to align `activeServiceId` and `transientPreviewSlides` with Live before calling `setActiveSlideId`.
- Extracted `buildAlignedAndFittedScriptureSlides` in `src/renderer/src/hooks/useAlignedScriptureSlides.ts` and wired `liveSuggestionStore.acceptCard` through it so accepted live suggestions honour `secondaryTranslationId`.
- Verified `npm run typecheck` and targeted Jest suites (`lyricFollowPanel.test.tsx`, `tests/unit/suggestions/`).

- **Blast radius:**
  - `src/renderer/src/live/goLiveSequences.ts` & `src/renderer/src/App.tsx` (`handleDoubleClickItem`, `applyAgendaMediaLive`, `applyMediaHotTake`, `presentAgendaItem`)
  - `src/renderer/src/components/workspace/LyricFollowPanel.tsx` (`cueToPreview`)
  - `src/renderer/src/hooks/useAlignedScriptureSlides.ts`, `src/renderer/src/stores/liveSuggestionStore.ts`, `src/renderer/src/components/workspace/SongLibraryBrowser.tsx`, `src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx` (shared aligned+fitted scripture slide builder)
- **Edge cases:**
  - `handleDoubleClickItem` must NOT call `setPreviewBackgroundMedia('')` after `presentAgendaItem` (which paused Live video).
  - `applyAgendaMediaLive` and `applyMediaHotTake` (for foreground media) must clear `liveSlides`, `liveSlideId`, and `liveOutputText`, and `applyMediaHotTake` should record live transition (`FIRST_LIVE`).
  - `LyricFollowPanel` `cueToPreview` must align `activeServiceId` and clear `transientPreviewSlides` when Preview holds a different item than Live.
- **Test plan:** `tests/unit/workspace/lyricFollowPanel.test.tsx`, `tests/unit/live/*.test.ts`, `tests/unit/suggestions/*.test.tsx`, `npm run typecheck`.
