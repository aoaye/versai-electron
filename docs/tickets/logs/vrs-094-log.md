# VRS-094 — Unify go-live and add-to-agenda into shared hooks

**Ticket:** VRS-094
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-17

## Design Review

**Date:** 2026-08-17
**Reviewer:** independent [generalPurpose](a5d2c8d5-010f-4018-9eaa-8d07e6a5de25)
**Tree:** `vrs-094` at `dd85d79` (main after VRS-093)
**Verdict:** **Proceed with plan shrunk.** Do not split if the MUST-follow list is obeyed.

Independence note: VRS-091 already extracted `goLiveSequences` and `addToAgendaBuilders`. Ticket line numbers, “7+ go-live copies”, “variations are not deliberate”, and “exactly one writer after this ticket” are stale or false. Follow this review where it conflicts with the ticket.

### Corrections (verified)

| Ticket claim                                        | Actual                                                                                                                     |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 7+ inline go-live copies                            | Five named sequences plus `presentationStore.goLive()`. Remaining inline: App media-item double-click (`App.tsx` 756–761). |
| Variations are bugs                                 | Intentional. Characterization tests in `tests/unit/live/goLiveSequences.test.ts` name each divergence.                     |
| `usePresentLive` covers three cases                 | Six operator go-live behaviours (seven after extracting the App residual).                                                 |
| One writer of `setLiveSlides` / `setLiveOutputText` | Impossible without VRS-099 and without moving `nextSlide` / `prevSlide` / `restoreSession`.                                |
| `handleAddItem` is 350 lines of duplicated builders | Builders already exist. Remaining body is picker + PPTX/PDF IPC/raster + commit glue.                                      |
| Libraries reimplement add-to-agenda                 | They call App callbacks. They do not mutate agenda stores themselves.                                                      |

### Blast radius

New: `usePresentLive`, `useAddToAgenda`, `commitAgendaPlan`, `importDocumentToAgenda`, `applyAgendaMediaLive`.

UI callers of `goLive()` / sequences / App add handlers switch to the hooks. Do not touch restore, next/prev, VRS-095/096/099/088, or reimplement the VRS-091 modules.

### MUST-follow decisions

1. Do not reimplement `goLiveSequences` or `addToAgendaBuilders`. Hooks are facades.
2. Do not unify onto `presentationStore.goLive()`. Divergences are real operator behaviours.
3. Do not “fix” omitted `setLiveId` on library present / generated slides. Ticket AC “every path including `setLiveId`” is rejected.
4. Extract `applyAgendaMediaLive` from `App.tsx` 756–761. Do not fold into hot-take or background-only.
5. Media-only stays two functions plus agenda-media. Ticket `presentMediaOnly` is too coarse.
6. Honest AC: every **operator** go-live UI path calls `usePresentLive`. Restore / next / prev / `goLive()` internals still write live state. VRS-099 owns structural single-writer enforcement.
7. `presentationStore.goLive()` remains the preview→live store action. Hook is the only UI caller. Do not delete `goLive()`.
8. PPTX/PDF/LibreOffice is not rewritten. Move the async body to a named helper the hook calls.
9. `handleAddItem` becomes `addFromToolbar`. Extract commit + import helper, not new builders.
10. Libraries keep add-to-agenda callbacks into App (`hasUnsavedChanges` is App local state).
11. Library present paths switch to `usePresentLive` (`ScriptureLibraryBrowser`, `MediaBrowser`). OutputPreview / keyboard / search / MediaPreview use `presentPreview`.
12. Hooks do not absorb preview chrome. `handleSelectService` stays in App.
13. Preserve toast copy, including MediaBrowser’s extra add toast stacked on App’s toast.
14. Do not pull VRS-095, VRS-096, VRS-099, or VRS-088.
15. Characterization tests stay unmodified except new `applyAgendaMediaLive` cases. Default: no behaviour change.

**Proceed.**

## Implementation

**Date:** 2026-08-17

Followed the shrunk plan. Hooks are facades over VRS-091 modules. Extracted `applyAgendaMediaLive` from the App media-item residual. `commitAgendaPlan` owns insert/slides/dirty/select. PPTX/PDF/txt import moved as-is to `importDocumentToAgenda`. `handleAddItem` is `addFromToolbar`. Library add callbacks stay; library present paths use `usePresentLive`. Go-live divergences unchanged.

### Quality gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors; 1 pre-existing `OutputPreview.tsx` warning
- `npm test` — 55 suites / 358 tests passed (local obsolete `dist/*.snap` can make Jest exit 1; those files are gitignored)

## Implementation Review — iteration 1

**Date:** 2026-08-17
**Reviewers:** independent [bugbot](4b05b61a-0481-428a-a2dc-24bc223df8b6) (no bugs) + [generalPurpose](5737b05b-5ed1-4e54-810d-cd4c75a7e801)
**Overall verdict:** **PASS**

All seven dimensions PASS. Operator go-live UI paths call `usePresentLive`. App agenda commits go through `commitAgendaPlan`. Go-live divergences were not folded into `goLive()`. No required fixes. Ready for commit / PR.

## Completion

**Date:** 2026-08-17
**Merged:** https://github.com/aoaye/versai-electron/pull/25 (`f559d67`)

Operator go-live goes through `usePresentLive`; agenda commits through `commitAgendaPlan`. Branch `vrs-094` deleted after merge.
