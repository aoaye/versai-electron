# VRS-113 Log

## Design Review

**Verdict:** Proceed

**Blast radius:** `settingsStore`, `bibleStore`, `scriptureStore`, `ScriptureLibraryBrowser`, `ScriptureViewer`, `SongLibraryBrowser`, `TranslationPicker`, `useTranslationSelection`, `useAddToAgenda`, `liveSuggestionStore`, `useScriptureBrowse`, `App.tsx`, `MediaSection`, `scriptureSlides`, shared `translationSelection.ts`, tests.

**Duplication check:** Three inline label formatters and two translation rails consolidated into `formatTranslationLabel` and `TranslationPicker`.

**Interface proposal:** `TranslationSelection` resolver in shared; persisted `primaryTranslationId` / `secondaryTranslationId` / `translationLabelFormat` in settings; `ScriptureSelection.secondaryTranslationId` for agenda persistence.

**Edge cases:** Uninstalled primary/secondary, primary equals secondary, single translation (no secondary UI), legacy `bibleVersionDisplay` hydrate.

**Test plan:** Unit tests for resolver, label format, settings swap/reconcile/persist, project round-trip for `secondaryTranslationId`, updated component/store tests.

## Implementation Review (iteration 1)

**Verdict:** PASS (after fixes)

Bugbot flagged boot race (fixed: `loadSettings` then `fetchInstalled`), nullish secondary on add-to-agenda (fixed), and single-translation picker in viewer (fixed: hidden when one installed).

Quality gates: typecheck 0 errors, lint 0 warnings, 1010 tests passed.

## Completion Summary

Replaced ephemeral `bibleStore.activeTranslationId` with persisted `primaryTranslationId` / `secondaryTranslationId` in `settingsStore`, resolved via `resolveTranslationSelection` on hydrate and install/uninstall. Added shared `translationSelection.ts`, `TranslationPicker`, and `useTranslationSelection`. Both scripture surfaces use the shared picker; `formatTranslationLabel` is the single label formatter (`versionSuffix` renamed to `translationLabel`). `ScriptureSelection.secondaryTranslationId` round-trips on agenda items. Settings row retitled "Translation label format" with legacy `bibleVersionDisplay` read on hydrate.
