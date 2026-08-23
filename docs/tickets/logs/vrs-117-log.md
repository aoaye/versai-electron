# VRS-117 Log

## Design Review

**Verdict:** Proceed

**Blast radius:** `scriptureRepository.ts`, bible IPC/preload, `scriptureStore`, `ScriptureLibraryBrowser`, tests.

**Duplication check:** Extends existing `getVersesForSelection` / `toCanonicalSpans` / `getVersesByCanonicalIds`; does not duplicate VRS-116 alignment (render-time only).

**Interface proposal:** `ScriptureSelectionVerses { primary, secondary? }`; `resolveSelectionVerses(selection, { includeSecondary })`; store fields `loadedSecondaryVerses`, `searchResults` enriched with `secondarySnippet`.

**Edge cases:** No secondaryTranslationId → secondary omitted; generation token on preview load; search without dual skips secondary fetch.

**Test plan:** Repository dual/single paths; store load uses one IPC; search enrichment test.

## Implementation Review (iteration 1)

**Verdict:** PASS — typecheck 0 errors, lint 0 warnings, 1041 tests passed. Security surface mirrors VRS-116 bible IPC (read-only, Zod validated).

## Completion Summary

Added `resolveSelectionVerses` and `enrichSearchHitsWithSecondary` repository functions with `bible:resolveSelectionVerses` and `bible:enrichSearchHitsWithSecondary` IPC. `scriptureStore.loadPreviewVerses` uses one round trip for primary and optional secondary (`loadedSecondaryVerses`); secondary fetch gated by `shouldFetchSecondaryVerses` against output profiles. Keyword search results show secondary snippets in `ScriptureLibraryBrowser` when dual mode is active. Search clicks continue to set selection by book/chapter/verse coordinates resolved canonically on load.
