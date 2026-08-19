# VRS-132 Log

## Design Review

**Verdict:** Proceed as one ticket. Manual search UI consumes VRS-131 `retrieval.search`; no second search stack. Sensitivity is a UI preset over profile knobs (limit / semanticK), not raw cosine.

**Date:** 2026-08-19

### Decisions locked

- Home: extend Scripture library **Search → By Keyword** into semantic retrieval (reference mode unchanged).
- One path: `window.api.retrieval.search({ surface: 'manual' })`. FTS lexical remains inside the engine when semantic is partial.
- LIKE `bible.search` is an **explicit fallback** only when the operator chooses it after a degraded/empty retrieval result — not the default.
- Sensitivity presets Low / Normal / High map to `{ limit, semanticK }` overrides on the manual profile (RRF weights stay VRS-131).
- Hydrate candidates via `bible:hydrateCanonicalRefs` using Protestant bookId→bookNumber + `getVersesByRange` (VRS-133 owns multi-translation display policy).
- Keyboard: search input uses existing `text-entry`; result list registers new scope `result-list` so arrows move highlight without advancing live slides.
- Selection → existing `loadPassage` / `applyScriptureRef` / `onPreviewScripture` pipeline (no fork).
- Degraded UI: banner when `partial.semantic` or no active model/index — never silent empty.

### Blast radius

`src/shared/retrieval/sensitivity.ts`, scripture store + `ScriptureLibraryBrowser`, keyboard `scope.ts`, bible hydrate IPC/preload/API, unit tests for store/scope/sensitivity.

### Duplication

Do not add renderer FTS or re-score candidates. Do not fork GlobalSearchBar.

### Edge cases

Empty query; debounce; missing translation; missing model/index; span candidates (verseStart–verseEnd); hydration miss (skip row); focus in input vs result list.

### Test plan

Unit: sensitivity mapping; store calls retrieval + hydrates; degraded flag; keyboard scope blocks live arrows (extend existing shortcut tests). No e2e required for this ticket.

## Implementation Review — Iteration 1

**Date:** 2026-08-19

| Source          | Outcome                                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| Security        | No medium+ issues.                                                               |
| Bugbot          | High: stale retrieval race; medium: LIKE fallback stale rows.                    |
| Seven-dimension | **CHANGES_REQUIRED** — race, hydrate/IPC error messaging, cross-chapter hydrate. |

### Fixes applied

1. `retrievalSearchGeneration` ignores stale search/hydrate completions.
2. `retrievalSearchError` distinct from `partial.semantic`; hydrate miss with candidates surfaces a banner.
3. LIKE fallback clears `retrievalResults`.
4. `hydrateCanonicalRefs` supports same-book cross-chapter spans (`endChapter`); UI loadPassage builds multi-segment selection.
5. Unit tests for race, hydrate-empty-with-candidates, cross-chapter hydrate.

Re-run full implementation review after quality gates.

## Implementation Review — Iteration 2

**Date:** 2026-08-19

| Source          | Outcome                                                                           |
| --------------- | --------------------------------------------------------------------------------- |
| Bugbot          | High: LIKE vs in-flight retrieval race; medium: context menu `endChapter`. Fixed. |
| Seven-dimension | **PASS** (prior items closed).                                                    |

Additional fixes: `performSearch` bumps `retrievalSearchGeneration` and clears `retrievalPartialSemantic`; context menu carries `endChapter`.

Quality gates: typecheck 0; lint 0; npm test 136+ passed / 867+ tests.

**Overall:** PASS.
