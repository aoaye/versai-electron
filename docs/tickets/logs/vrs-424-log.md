# VRS-424 Log — Log non-Agenda live songs and bind live lyric tracking

## Design Review

**Date:** 2026-12-22
**Reviewer:** Independent `research` subagent (`62d3eacf-318b-4c7d-a4e3-4009c9520564`)
**Verdict:** Proceed, but **split the ticket** and correct the ticket text first (see Scope).

**Evidence caveat:** The reviewer read the ticket, `serviceEventInstrumentation.ts`, `lyricTrackingLiveBind.ts`, `serviceStartPromptStore.ts`, `presentationStore.ts` (L100-260), `documentPresentationBridge.ts` (L1-90), the lyric coordinator VAD code and the `serviceEvents.ts` schemas. It only grepped `SlideEditor`, `LyricFollowPanel`, `liveLog.ts` and `recapAndExports.ts`, and read no test bodies. Items marked (unverified) must be confirmed during implementation.

### 1. Blast radius

- `presentationStore.goLive` (L107-139): the ticket cites `presentPreview` at L135, but the code is `goLive`. L135 is `nextLiveId: activeServiceId || previousLiveId`. `goLive` clears `liveId` to `''` when `activeId` is empty (L126), then passes the stale `previousLiveId` to `recordLiveTransition`. Fix: pass `nextLiveId: activeServiceId` (`''` for a transient take).
- `documentPresentationBridge.applyTransientPreview` (L32-42) sets `activeId` to `''` and is shared by `previewLibrarySong`, `previewLibrarySlideDeck` and `previewScriptureSlides`. Do not change its `activeId` handling.
- `serviceEventInstrumentation.ts`: `agendaItemEvents`, `songBoundaryEvents` (Agenda-only), `recordLiveTransition`, `recordLiveSlideChange`.
- `lyricTrackingLiveBind.syncLyricTrackingForLiveItem` takes `ProjectItem | undefined`.
- `serviceStartPromptStore.confirm` (L101-190) has two success paths (run already ACTIVE, L121-133; `startServiceSession`, L156-182). Neither replays anything.
- `src/shared/serviceEvents.ts`: `songBoundaryPayloadSchema` (L113-117) has only `payloadVersion`, `itemId`, `title`; `agendaItemDisplayedPayloadSchema` (L98-104) has `itemType`, `title`, `triggerSource`. These are plain `z.object`, so unknown keys such as `author`/`ccliNumber` are silently stripped unless added.
- Consumers: lyric coordinator (`song_started` L321, unbind on `song_ended` L606), `materializeFactualOccurrences`, `evidenceScorer`, `worshipSpanGuard.ts:73`, `liveLog.ts` (L85-106), `recapAndExports` (`usage(events)`).

### 2. Duplication check

- The ad-hoc scripture fallback is already copied twice (`agendaItemEvents` L131-144, `recordLiveSlideChange` L261-274). Adding a song branch to both would make four copies. Extract one helper (e.g. `transientAgendaItemEvent`) used by both, after pinning existing scripture behaviour with tests.
- Do not add a parallel song-boundary function. Introduce a normalized `LiveSongIdentity` (`itemId`, `title`, `librarySongId?`, `author?`, `ccliNumber?`, `source: 'agenda' | 'transient'`) and a resolver consumed by `songBoundaryEvents`, `agendaItemEvents` and `syncLyricTrackingForLiveItem`.
- Reuse `parseLibrarySongIdFromAgendaItemId` / `resolveLibrarySongId`. A library slide deck uses the same `createTransientPreviewSource`, so do not treat every transient source as a song; discriminate with `slide.generatedContentType === 'song'` or the slides' `songId` (confirm which survives on `ProjectSlide`).
- Reuse the existing `serviceLyrics` inline-lyrics bind branch for songs without a library id.

### 3. Interface proposal

- `serviceEvents.ts` (additive, `payloadVersion` stays 1): add optional `author`, `ccliNumber`, `librarySongId` to both payload schemas. Confirm where `author`/`ccliNumber` live on `SongWithTags`; if they need an async lookup it must not run on the render path.
- New `src/renderer/src/live/liveSongIdentity.ts`: `LiveSongIdentity`, `resolveLiveSongIdentity(item, slide, liveTakenFrom)`.
- Transient song itemId convention: `song:${librarySongId}` (parallel to `scripture:${ref}`). Decide up front; the Song Report aggregates by `itemId`/title.
- `syncLyricTrackingForLiveItem` accepts an identity; keep `unbindLiveSong('not_live_song')` only for non-songs.
- One `backfillLiveItemEvents()` exported from instrumentation, called by `serviceStartPromptStore.confirm` on both success paths. Beware the circular import (instrumentation already imports the store): use a lazy import or move the shared part out.
- SlideEditor: a pure `getLyricSlideHighlight(session, slideId)` selector plus a scoped hook; reuse `buildLyricFollowViewModel`. The reviewer could not find `useLyricTrackingSession` in `hooks/` (unverified).

### 4. Edge cases and failure modes

- Library, Search and Editor all go through `applyTransientPreview` then `goLive`; decks must not emit `SONG_*`.
- Song with no `librarySongId`: still log it; bind from `serviceLyrics`/slide text, skip the bind if neither exists.
- ServiceStartDialog: on confirm, replay song/agenda/slide events only (do not fabricate an extra `take` OPERATOR_ACTION). Cancel records nothing (existing behaviour, document it). Backfill once on both success paths; a second take while the dialog is open reflects the latest live state only.
- Double-emit: exactly one boundary per song start; retaking the same transient song must not emit a duplicate (matches Agenda same-id rule).
- `SONG_ENDED` when switching: `liveId` is cleared to `''`, so track the last live song identity (module scope or store); reset on service end and run change.
- Rapid takes: `recordLiveTransition` is an async IIFE; capture a monotonic token and skip bind/append if stale after an await.
- VAD: the ticket says `audioVadSensitivity: 0.05`, but the default is 0.35 (`store.ts:83`, `settingsStore.ts:323`); 0.05 is a user setting. `instrumentalSilenceDelayMs` defaults to 2000 ms (coordinator L121). Raising it delays genuine instrumental detection and affects `lyricTrackingCoordinator.test.ts` / `lyricFollowingReplay.test.ts`; the `capabilityRecord` calibration gate and the ticket's own out-of-scope clause argue against tuning by guess.
- `lyricStep`: `nextSlide()/prevSlide()` bump `lyricStep` and return early with no `recordLiveSlideChange` and no `liveSlideId` change, so the tracker already points at the source slide. Emitting per-step events would flood the log; define the semantics (preferably `pageIndex` in `textPreview` only).
- No `SONG_ENDED` on blackout/clear today (out of scope; note for Song Report durations).
- Verify what `usage(events)`/the Song Report CSV actually read before widening the payload schema; the fields may be redundant if CCLI is read from the library.

### 5. Test plan

- Extend `serviceEventInstrumentation.test.ts`: transient song take emits `AGENDA_ITEM_DISPLAYED` (`itemType: 'song'`), `SONG_STARTED`, `SLIDE_DISPLAYED`; song to song emits `SONG_ENDED` then `SONG_STARTED`; same song retaken emits no duplicate; scripture then transient song does not reuse the scripture itemId; deck take emits no `SONG_*`; dialog-open take emits nothing; backfill after confirm emits once.
- `presentationStore.test.ts`: `goLive` with `activeId=''` after a scripture passes `nextLiveId: ''`.
- New `lyricTrackingLiveBind` test: transient song binds, no-library-id binds from inline lyrics, non-song unbinds.
- Schema test: new optional fields round-trip; old payloads still parse.
- `liveLog.test.ts` / `recapAndExports.test.ts`: transient-song events appear in the Live Log and the Song Report CSV.
- New `serviceStartPromptStore` confirm test: backfill on both success paths, none on failure.
- Component: SlideEditor highlights tracked and suggested slides, none when unbound, no re-render storm.
- e2e: Library Go Live, then Service Review shows the song; first-take via ServiceStartDialog "Start & Record".
- Gates: typecheck, lint, tests. The change touches shared interfaces and the live path, so rule §6 requires at least two independent reviewers.

### 6. Scope assessment

The ticket mixes four independently verifiable concerns:

1. Instrumentation (steps 1, 2, 4, schema fields, `SONG_ENDED` tracking).
2. Lyric bind for transient songs (step 3).
3. SlideEditor tracking highlight (step 5), a UI change on a hot render component.
4. VAD grace and `lyricStep` mapping, which have ambiguous requirements and no plan step or acceptance criterion.

**Recommendation:** keep VRS-424 as (1)+(2); move (3) to its own ticket; move (4) to a calibration ticket tied to `capabilityRecord`.

Required ticket corrections before implementation: change `presentPreview` to `goLive`; correct the `audioVadSensitivity` claim (default 0.35); add acceptance criteria for `SONG_ENDED` on transient switch, no double-emit, and the author/ccliNumber schema (or drop that item); state the transient itemId convention.

## Scope Split and Pause (2026-12-22)

On the user's instruction the ticket was split as the design review recommended: the SlideEditor tracked-slide highlight moved to [VRS-448](../vrs-448.md) and the VAD grace period and lyricStep semantics moved to [VRS-449](../vrs-449.md). VRS-424 was rewritten to cover instrumentation and lyric binding only, with the review's corrections applied (goLive rather than presentPreview, audioVadSensitivity default 0.35, new acceptance criteria for SONG_ENDED, no double-emit and schema fields).

Work on VRS-424 is **paused** at the user's request, pending dedicated attention. No implementation code has been written. Branch `vrs-424` holds only the ticket and log changes.

## Resumed after queue authorization

Preserved the previous split from 8a432d88 as VRS-448 and VRS-449 because main already completed unrelated VRS-436 and VRS-437. Rechecking the original design against current main before implementation.

## Current design review

design424 confirmed the split on 6659c90c. Resolve identity from the captured Live source and actual slide, preserve version policy, handle inline lyrics, and guard async lookups and stage cache by current run and take. Keep slide advances behind their take and avoid duplicate song counts. Only replay a deferred Live fact after prompt confirmation, never a synthetic operator action. CSV uses title, count and first time from item display events, with no author or CCLI lookup. SongWithTags has no CCLI and artist/composer are not necessarily authors. Omit unused schema fields and keep the existing version 1 itemId linking to the library. Existing editor preview is local, so expose a saved-song action through the same safe App preview callback. Test scripture parity, agenda/transient identity, decks, races, confirmation/cancel, logging, editor and Live flows. Two fresh reviewers required.

## Implementation review 1 — CHANGES_REQUIRED

review424b and ux424b independently identified stale Agenda identity across explicit services on 58256ea3 despite 3,772 Jest passes (one skipped), 119 focused passes, successful typecheck, lint (three existing warnings), build and 11 X11 passes. Both new cross-service tests failed before the fix. Removed the unscoped previousLiveId input entirely. Boundaries now use only facts committed in this run. Exercise two real Agenda takes instead of directly seeding the previous id. Added real deck take, missing lyrics, deleted library entry and recording retry coverage.

## Implementation review 2 — CHANGES_REQUIRED

review424c requested success-aware boundary writes. ux424c passed with advisories on write failure and imported titles in spreadsheets. On aafde8aa typecheck, lint (three existing warnings), build, 124 focused and 11 X11 cases passed with 3,777 Jest passes and one skip. Added delayed success, delayed refusal and rejected IPC regression tests and five spreadsheet title cases, all failing before the changes. Await only issued boundary writes in background instrumentation. Keep the tracker responsive, invalidate stale writes on run change, and commit history after acknowledgement. Escape formula prefixes on CSV export without modifying stored names. Both changed test suites passed all 34 tests.

## Implementation review 3 — CHANGES_REQUIRED

review424d passed 9c2fff1d and noted stale paths for the follow-ups. ux424d reproduced a template ID interpreted as a library link. Typecheck, lint (three existing warnings), build, 135 focused and 11 X11 cases passed with 3,785 Jest passes and one skip. Both new Full Church Service tests failed before correcting the shared parser. Distinguish a numeric template timestamp followed by a short item index from a legacy library ID followed by an epoch timestamp in milliseconds. Explicit library links still win. Verified 60 template, coordinator, instrumentation and reconciliation tests. Updated both follow-up references. Continuing independent reviews under the user's explicit queue-wide authorization.

## Implementation review 4 — CHANGES_REQUIRED

ux424e passed e876b2e2. review424e demonstrated that the tracker could hold the correct song but map no slides because preview and coordinator prefixes differed. Typecheck, lint (three existing warnings), build, 169 focused and 11 X11 cases passed with 3,787 Jest passes and one skip. Strengthening the X11 assertion to require the real tracker anchor and mapped lines reproduced the failure. Shared the transient ID and preview builder between library and document paths. For copied decks with foreign IDs only reconcile equal-length ordered groups with exact text, preserving repeated occurrences and pagination. Also shared the legacy parser with project duplication. New coordinator and duplicate tests failed before and passed after the fixes.

## Implementation review 5 — CHANGES_REQUIRED

review424f and ux424f identified missing or shifted anchors after custom splitting and on templates with internal blank lines. On 20a3a804 typecheck, lint (three existing warnings), build, 181 focused and 11 X11 cases passed with 3,789 Jest passes and one skip. Added coordinator assertions for the actual template bind payload, its duplicate and a repeated verse split into two-line slides. All three failed before the fix. Match the entire ordered text against the final pages independently of logical split boundaries. Retain the original ID fallback for partial material. An existing reversed repeated-page test caught a page ordering regression. Sorting by explicit page index before alignment and returning in incoming order passed all 123 tracking and related tests.

## Implementation review 6 — CHANGES_REQUIRED

Both review424g and ux424g confirmed that a word budget could split one line across pages and displace the chorus. Trailing whitespace could also prevent alignment. On 75027b81 typecheck, lint (three existing warnings), build, 217 focused and 11 X11 cases passed with 3,790 Jest passes and one skip. Four new tests failed. Replaced the whole-line cursor with shared ordered text alignment for both generation and binding. A single line can span pages. Updated all four tests to exercise renderer templates for word, character, mixed line and trailing space cases against the real coordinator. Verified each mapped page and anchor.

## Implementation review 7 — CHANGES_REQUIRED

ux424h passed d80eedfd. review424h reproduced blank and marker-only pages shifting or dropping anchors in portable songs. Typecheck, lint (three existing warnings), build, 221 focused and 11 X11 cases passed with 3,794 Jest passes and one skip. Both new original and copied song tests failed before correcting the mapping. Exclude blank spacers from tracking only, strip parsed markers from inline pages and warn the operator to advance manually if no lyrics map. All 84 focused mapper and split tests passed.

## Implementation review 8 — CHANGES_REQUIRED

review424i and ux424i independently reproduced different treatment of whitespace and carriage returns around imported section markers. On a7cf8447 typecheck, lint (three existing warnings), build, 223 focused and 11 X11 cases passed with 3,796 Jest passes and one skip. Expanded original and copied song tests failed before the fix. Normalize inline text once for both the page and the full song and use the same section parser on each. Projected text is unchanged. All 84 focused mapper and split tests passed.

## Implementation review 9 — PASS

review424j and ux424j passed all seven dimensions and the IPC security review at b09c25d1. Typecheck and lint exited zero with three formatting warnings in unchanged files. Production build completed. The 223 focused tests and 11 Linux X11 workflows passed. Full Jest passed 3,796 tests in 566 suites with one skip. The unplanned songs workflow verifies real coordinator anchors, Library, Search, editor preview safety, service log and CSV. Saved editor Preview was exercised at 1440 px, with a dirty editor in the compact layout.

## Completion summary

Use the captured live source for event history and the actual deck for lyric anchoring. Suppress stale lookups and confirm boundary writes before using them. Capture only the current live item on confirmation via a one-shot callback to avoid import cycles. Preserve the existing payload and song report fields. Keep display highlights and silence calibration in VRS-448 and VRS-449. This verifies binding and event handling, not acoustic tracking accuracy during a rehearsal.
