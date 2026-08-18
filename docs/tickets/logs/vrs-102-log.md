# VRS-102 — Scope keyboard shortcut dispatch to the focused surface

**Ticket:** VRS-102
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In progress
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-102` from `main` at `bf603fe` (post VRS-101 hotfix)
**Verdict:** **Proceed**

### Blast radius

- New `src/renderer/src/keyboard/`:
  - `scope.ts` — `KeyboardScopeId`, text-entry target helper, id guard
  - `KeyboardScopeProvider.tsx` — `focusin` → `[data-kbd-scope]` or inferred text-entry
  - `useKeyboardScope.ts` — register handlers, return root props
- `src/renderer/src/hooks/useGlobalKeyboardShortcuts.ts` — scoped dispatch before
  remaining global bindings; delete `isTyping()`
- `src/renderer/src/main.tsx` — wrap `App` with `KeyboardScopeProvider`
- `src/renderer/src/components/workspace/MediaBrowser.tsx` — first real `media-grid`
  consumer (claim arrows + Escape, no new media features)
- `src/renderer/src/components/settings/sections/ShortcutsSection.tsx` — note that
  scoped keys are not remappable
- Tests:
  - `tests/unit/hooks/useGlobalKeyboardShortcuts.test.tsx` — new scope cases; update
    the VRS-102-owned blackout-while-typing assertion (that behaviour is the bug)
  - new `tests/unit/keyboard/*.test.tsx`
  - `tests/unit/keyboardShortcuts.test.ts` — **unmodified** (VRS-091/071 matcher
    characterization)

Callers of `handleGlobalKeyDown` / `useGlobalKeyboardShortcuts`: only `App.tsx` and
the VRS-096 unit tests.

`GlobalSearchBar` already handles `Escape` locally (`preventDefault`, clear + blur).
The window listener still fires; scoping must stop Clear Output, not reimplement
search dismiss.

### Duplication check

- Chord matching stays in `matchShortcut` / `normalizeChord`. Do not add a second
  matcher.
- Do not add per-component `window` keydown listeners.
- Search-`Escape` stays in `GlobalSearchBar`; the global handler must not grow a
  second copy. Text-entry fallthrough-block is what generalises the old
  `isSearchFocused` special case for Clear Output.

### Interface proposal

- `KeyboardScopeId = 'text-entry' | 'media-grid' | 'verse-grid'`
  (`verse-grid` reserved for VRS-104; not registered here)
- `KeyboardScopeHandlers`: chord string → `(event) => boolean`
- `KeyboardScopeProvider` + `useKeyboardScope(id, handlers)` returning
  `{ 'data-kbd-scope': id, tabIndex: 0 }`
- `handleGlobalKeyDown` deps gain `activeScope` and `getScopeHandlers`
- Dispatch order:
  1. Application: `save`, `search` / `Ctrl+K` (fires from text-entry)
  2. Active scope handlers; `true` stops
  3. If `activeScope === 'text-entry'`, return (no blackout/logo/clear/nav/undo)
  4. Remaining globals unchanged (including `searchQuery` Escape-clears-search when
     no scope is focused)

Divergence from ticket wording: do **not** wipe arbitrary text fields on Escape
(that would destroy song/slide editors). Text-entry consumes Escape so it never
reaches Clear Output. Search keeps its existing local dismiss.

### Edge cases

- Unknown `data-kbd-scope` value → no scope
- Checkbox/button/file inputs are not text-entry
- Missing provider: context defaults to `activeScope: null` (globals unchanged)
- `media-grid` claims arrows and Escape; Space/Ctrl+B still fall through
- Native `Ctrl+Z` in fields: text-entry swallows the app undo path (same as today)

### Test plan

- Unit: provider resolves `data-kbd-scope` and inferred text-entry; unknown attr ignored
- Unit: `handleGlobalKeyDown` table for every `DEFAULT_SHORTCUTS` action with no scope
- Unit: text-entry blocks blackout/logo/clear/arrows; save/search still fire
- Component: focused `media-grid` + real `usePresentationStore` — arrows leave
  `liveSlideId` / `activeSlideId` unchanged
- `tests/unit/keyboardShortcuts.test.ts` unmodified

## Implementation

**Date:** 2026-08-18
**Branch:** `vrs-102`

Added `src/renderer/src/keyboard/` (ids, provider, `useKeyboardScope`).
`useGlobalKeyboardShortcuts` dispatches save/search, then scoped handlers, then a
text-entry gate, then remaining globals. `isTyping()` is gone. `MediaBrowser` is the
first `media-grid` consumer. `KeyboardScopeProvider` wraps `App` in `main.tsx`.

Divergence: Escape in a generic field does not wipe the field (would destroy song/slide
editors). It only blocks Clear Output. Search dismiss stays in `GlobalSearchBar`.

Live keydown always calls `resolveKeyboardScope(document.activeElement)` so nested
fields and focus-before-paint stay correct. Text-entry is preferred over an ancestor
`data-kbd-scope`.

## Implementation review — iteration 1 — 2026-08-18 — CHANGES_REQUIRED

Reviewers: [Bugbot](e796e952-000d-4702-9119-cc73cfd4a8dd),
[implementation review](021bb188-5af3-4cf8-be26-71fa5bef9f61)

1. Nested text fields inside `MediaBrowser` inherited `media-grid`.
2. Keydown used stale React `activeScope` from context.

Addressed: resolve text-entry first; hook live-resolves from `document.activeElement`.
Added nested-field and media-grid Escape tests.

## Implementation review — iteration 2 — 2026-08-18 — PASS

Reviewers: [Bugbot](4a569fe7-ac04-49a1-90df-36fd913e84c1) (no bugs),
[implementation review](538ebd50-1c52-44cc-b1c7-633cb0555749) **PASS** on all seven
dimensions.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

### Quality gates

- `npm run typecheck` — PASS (0 errors)
- `npm run lint` — PASS (0 warnings)
- `npm test` — PASS (91 suites, 502 tests)

## Completion summary

VRS-102 shipped as PR #41. Global keyboard dispatch now resolves a focus scope (`text-entry`, `media-grid`, `verse-grid`) from `document.activeElement` before applying live/preview chords. Nested text fields inside a grid inherit `text-entry` rather than the ancestor grid. `MediaBrowser` registers `media-grid` so arrows and Escape no longer move `liveSlideId` or clear output while that grid is focused. `verse-grid` is reserved for VRS-104 and had no consumer at merge. `isTyping()` was retired. The ticket branch was deleted after merge.
