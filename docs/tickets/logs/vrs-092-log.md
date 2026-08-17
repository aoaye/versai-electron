# VRS-092 — Consolidate shared domain types

**Ticket:** VRS-092
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](91f593ac-a268-40a1-a78e-5656de88f34e)
**Tree:** `vrs-092` at `c9f393c` (main after VRS-090)
**Verdict:** **Split**, then proceed on the re-scoped ticket.

Keep this ticket as a pure domain-type merge (`Slide`/`ProjectSlide`, `ServiceItem`/`ProjectItem`, inline `{ id, text }`, subset slide aliases). Carve the `VersaiAPI` per-domain interface split out of VRS-092 and into VRS-098. Do not implement the original ticket text.

Independence note: several ticket claims are stale. Implementation follows the verified facts here where they conflict with the ticket text.

### MUST-follow decisions

1. **Do not split `VersaiAPI` in this ticket.** Do not update the preload bridge. VRS-098 extracts `VersaiFsApi`, `VersaiProjectApi`, etc. Leave `src/preload/index.ts` and `src/preload/index.d.ts` untouched.
2. **Do not keep `Slide` or `ServiceItem` as deprecated aliases.** Canonical names are `ProjectSlide` and `ProjectItem`.
3. **Add only `scriptureRef` to `ProjectItem`.** `filePath`, `mediaType`, `loop`, and `preload` are already declared. Extract the inline scripture object to named `ScriptureRef` with current fields only. No Epic 24 payloads or VRS-104 segments.
4. **Replace subset slide types with `ProjectSlide`:** `LyricSlide`, `ScriptureSlide`, `LiveSlide`, `ParsedDeckSlide`, and every inline `{ id: string; text: string }[]`. Do not change runtime object construction.
5. **Leave `BookCategory` and `ScriptureSubTab` in `ScriptureLibraryBrowser.tsx`.** They are file-private.
6. **Do not treat Toast imports in stores as in-scope.** `mediaStore` / `bibleStore` importing `ToastType` is UI, not domain.
7. **Do not merge `SlideInfo`, `ServiceItemInfo`, `SlideElement`, or `SongWithTags`.**
8. **Do not create `src/shared/domain/`.** Section banners only in `types.ts`. File split rides with VRS-098 if needed.
9. **Do not change runtime behaviour**, including preload `project.create` arity, `isValidProjectData` stripping, `classifyItemsChange`, or `buildScriptureSlidesFromSongLibrary`.
10. **VRS-091 characterization tests stay unmodified except import paths/type names.** Assertion bodies, expected values, and test names must not change. Allowed import-only edits: `presentationStore.test.ts`, `addToAgendaBuilders.test.ts`.
11. **New round-trip test must import production modules.** Export `isValidProjectData` from `ipcHandlers.ts`. Do not copy it. Persist mapping is `JSON.stringify` of `{ metadata, items, slidesData }` with no field picking.

### Corrections to stale ticket claims

| Ticket claim                                                   | Actual                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ProjectItem` lacks `filePath`, `mediaType`, `loop`, `preload` | **False.** Those four are already on `ProjectItem`. Only undeclared persisted field is `scriptureRef`. |
| Only `presentationStore` imports a component type              | Also `serviceFlowStore` and `addToAgendaBuilders`.                                                     |
| Inline `{ id, text }[]` only on three browser props            | Also `LyricSlide`, `ScriptureSlide`, `LiveSlide`, `ParsedDeckSlide`, `App.tsx` callbacks.              |
| Move `BookCategory` / `ScriptureSubTab` into shared            | Both private to `ScriptureLibraryBrowser.tsx`. Stay there.                                             |
| AC: no store/main file imports a type from a component         | As written also hits Toast types. Narrow to domain types.                                              |

### Blast radius (re-scoped)

Must change: `src/shared/types.ts`; `SlideEditor`, `ServiceFlow`, `SlideDeckEditor`, `MediaPreview`, `ScriptureViewer`, `ScriptureLibraryBrowser` (prop types only), `SongLibraryBrowser` (prop types only); `presentationStore`, `serviceFlowStore`, `addToAgendaBuilders`; `App.tsx` annotations; `lyricsToSlides`, `scriptureSlides`, `parseSlideDeckContent`, `goLiveSequences`; export `isValidProjectData`; two VRS-091 tests import-only; new round-trip test.

Must not change: preload, `useApi.ts`, IPC handler bodies, `classifyItemsChange`, VRS-091 assertion bodies, e2e specs.

### Test plan

- **Unmodified VRS-091 characterization tests** (import path only where listed).
- **New unit:** JSON round-trip of `ProjectItem` including `scriptureRef` (full, omitted, `verseEnd: null`); autosave snapshot round-trip; `isValidProjectData` rejects missing metadata / non-array items.
- **Optional additive:** new `buildScriptureAgendaItem` test that `scriptureRef` is copied onto `plan.item`.
- **No new e2e.** Do not mount `App.tsx`.

**Proceed** on the re-scoped ticket.

## Implementation

**Date:** 2026-08-17

Followed the design review. `VersaiAPI` split left to VRS-098. `BookCategory` / `ScriptureSubTab` stayed in the component. Preload untouched.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors; 1 pre-existing `OutputPreview.tsx` warning
- `npm test` — 54 suites / 354 tests

Known mismatch left as-is: preload `project.create` still forwards only `(name, path)` while the type and `App.tsx` pass template items.

## Implementation Review — iteration 1

**Date:** 2026-08-17
**Reviewers:** independent [bugbot](9450d69e-213c-4e8e-aa24-59f8f78f9c3e) (no bugs) + [generalPurpose](9bf92fe9-56f6-49b8-b715-40c303eca2af)
**Overall verdict:** **PASS**

All seven dimensions PASS. Reviewer-executed gates: typecheck 0 errors; lint 0 errors (pre-existing `OutputPreview.tsx` warning); Jest 54/354. `VersaiAPI` split, preload, Toast imports, and `SlideInfo` were left to their owning tickets.

No required fixes. Ready for commit / PR.

## Completion

**Date:** 2026-08-17
**Merged:** https://github.com/aoaye/versai-electron/pull/23 (`5f0af80`)

`ProjectSlide` / `ProjectItem` are the only presentation-slide and agenda-item types. `VersaiAPI` split remains on VRS-098. Branch `vrs-092` deleted after merge.
