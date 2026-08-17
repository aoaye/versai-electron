# VRS-093 — Extract a single content-to-slides pipeline

**Ticket:** VRS-093
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](543caea8-0ea3-4c62-ac6b-ed754e25ff07)
**Tree:** `vrs-093` at `5f0af80` (main after VRS-092)
**Verdict:** **Proceed as scoped, with the plan shrunk.** Do not split. Do not create a pipeline package.

Independence note: VRS-091 already extracted the three conversion functions. Remaining live bug is `buildScriptureSlidesFromSongLibrary`. This ticket is a deletion + retarget + ID-helper extraction.

### MUST-follow decisions

1. Do not create a pipeline package, barrel, or new directory. Keep the VRS-091 modules.
2. Do not rewrite those three functions. No second copy.
3. Delete `buildScriptureSlidesFromSongLibrary` and retarget `SongLibraryBrowser` to `buildScriptureSlides`.
4. Pipeline stays pure — no settings store. Caller supplies `layout` / `versionSuffix` / range.
5. Song library verse set stays `loadedVerses` as loaded. Range = first and last verse in that array. Do not mimic Viewer “no selection → first verse only.”
6. Extract `perVerseScriptureSlideId` and `continuousScriptureSlideId` in `scriptureSlides.ts`. `buildScriptureSlides` and ScriptureViewer click / per-verse `isVerseActive` must use them.
7. Do not change the continuous `isVerseActive` heuristic.
8. Agenda _item_ ids (`scripture-${now}`) are not slide ids. Leave them.
9. Do not unify `parseSlideDeckContent` options. Optionally fix the stale comment.
10. Keep existing function signatures (`lyricsToSlides(lyrics, idPrefix)`, `parseSlideDeckContent(content, options?)`).
11. Do not pull VRS-094, Epic 25, Epic 26, or VRS-104.
12. Leave `startsWith('scripture-')` in `outputPayloads.ts` and `OutputPreview.tsx`.
13. Do not route document import through `lyricsToSlides`.
14. Do not re-extract lyrics/deck call sites.
15. One commit is enough.

### Corrections (stale ticket claims)

VRS-091 already extracted the three functions. App song/deck line numbers are stale. `startsWith('scripture-')` lives in `outputPayloads.ts` / `OutputPreview.tsx`, not App. A new pipeline package is YAGNI.

**Proceed.**

## Implementation

**Date:** 2026-08-17

Followed the shrunk plan. Deleted `buildScriptureSlidesFromSongLibrary`. Song library Add-to-Flow calls `buildScriptureSlides` with caller-supplied layout/versionSuffix/first–last range. Scripture slide ids go through helpers in `scriptureSlides.ts`.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors; 1 pre-existing `OutputPreview.tsx` warning
- Pipeline unit tests — 17 passed. Full `npm test` 54/354 passed (local obsolete `dist/*.snap` can make Jest exit 1; those files are gitignored).

## Implementation Review — iteration 1

**Date:** 2026-08-17
**Reviewers:** independent [bugbot](a44ec7e3-7318-413b-af5f-1bd78bd0b17e) (no bugs) + [generalPurpose](ca77caa1-d3ef-4a1d-9351-a3f633b901a8)
**Overall verdict:** **PASS**

All seven dimensions PASS. Song library Add-to-Flow now uses `buildScriptureSlides` and respects continuous layout. No required fixes. Ready for commit / PR.

## Completion

**Date:** 2026-08-17
**Merged:** https://github.com/aoaye/versai-electron/pull/24 (`dd85d79`)

Song library Add-to-Flow uses `buildScriptureSlides`; `buildScriptureSlidesFromSongLibrary` is gone. Branch `vrs-093` deleted after merge.
