# VRS-119 — Build the visual display template editor with live preview

**Ticket:** VRS-119
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-118 / VRS-153 / VRS-155 Complete. Reuse DesignCanvas hooks via region adapter (not DeckCommand). Preview through `SlideStageContent` only. No aspect variants (VRS-159).

### Blast radius

| Area             | Paths                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Editor UI        | `displayTemplateEditor/` — canvas adapter, inspectors, library, assignment, fixture preview |
| Canvas           | Compose VRS-155 gestures/selection/overlays; no rotation                                    |
| Template history | `DisplayTemplateCommand` + session history (mirror DeckHistory API, not NativeDeckDocument) |
| Settings         | `useDisplayTemplates` → `displayTemplates` / assignments                                    |
| Preview          | Fixture slides → `SlideStageContent`                                                        |
| Entry            | Settings / Outputs; ScriptureStyleDialog link                                               |
| Do not touch     | Aspect variants; splitRules behaviour; OutputPreview approximation; live until Save         |

### Duplication check

Adapter over fork. Reuse TextBoxInspector, cloneBuiltin, DesignResourcesPanel UX patterns, compatibility/normalise for import. No paid gates.

### Interface proposal

- `DisplayTemplateCommand` (replace/patchMeta/upsertRegion/removeRegion/reorder/patch/compound)
- `regionToTransform` / `transformToRegionPatch` / `regionsToHitTargets`
- `useDisplayTemplateEditorHistory` / `useDisplayTemplates`
- `DisplayTemplateEditor` / `DisplayRegionCanvas`

### Edge cases

Built-in duplicate-first; delete-with-replacement; empty/hidden regions; invalid geometry; dirty close; missing fonts; keyboard scope isolation; live isolation until Save; splitRules editable only.

### Test plan

Unit: adapter round-trip, history, assignment rewire, import compat. Component: pointer≡inspector, snap, keyboard scope, built-in gate, dirty close. Compositor parity. Gates.

### Sequencing

1. Commands + history.
2. Region canvas adapter.
3. Inspectors.
4. Compositor preview + fixtures.
5. CRUD + assignment + entry + tests.

---

## Implementation Notes

**Status:** In review (2026-08-30)

### What shipped

- Shared `DisplayTemplateCommand` + `apply`/`invert`, session `history` (DeckHistory-shaped, not stuffed into `NativeDeckDocument`), `regionAdapter`, and `library` helpers (duplicate/import/export/delete-with-replacement/assignment rewire).
- Hooks: `useDisplayTemplateEditorHistory`, `useDisplayTemplates` (settings persist on Save only).
- UI: `DisplayTemplateEditor` with `DisplayRegionCanvas` (VRS-155 hooks, no rotation), geometry/fit/visibility/split inspectors, `TextBoxInspector` reuse, fixture preview via `SlideStageContent`, assignment matrix, Core Free markers.
- Entry: Outputs settings row + ScriptureStyleDialog link. Keyboard scope `display-template-editor` blocks live-output shortcuts.
- `CanvasOverlays.showRotateHandle` opt-out for region canvas.

### Deviations from plan

- Plan step 7 (“retire duplicate format controls”) was already largely done by VRS-118; ScriptureStyleDialog only gained an editor link (verse-flow remains). `OutputConfigModal` profile layouts were already removed.
- Gesture drag uses discrete `dispatch` commits rather than begin/update/commit transactions in the editor shell (history supports transactions; unit test covers the transaction API). Canvas pointer commits map 1:1 through `transformToRegionPatch`.
- Missing-asset warnings are limited to unknown font families on regions (templates have no media asset refs in the VRS-118 model).

### Gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 192 passed / 1 skipped (1252 tests)

### Named tests

- `tests/unit/shared/displayTemplateEditor.test.ts` — adapter, history, library, compositor style parity
- `tests/unit/components/DisplayTemplateEditor.test.tsx` — pointer≡inspector, snap toggle, nudge, built-in gate, dirty close, keyboard scope, missing font / empty regions, assignment inheritance, fixture compositor

---

## Implementation Review — Iteration 1

**Verdict:** CHANGES_REQUIRED (2026-08-30)

### Findings

| Sev | Dimension        | Finding                                                                                                                                                                                                               |
| --- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | UX / Correctness | `display-template-editor` scope lived only on the Dialog body inner div (`tabIndex={-1}`), so Modal chrome (title / close / footer) left the scope and live shortcuts could fire. Scope root was not focused on open. |
| P0  | Correctness      | `handleGlobalKeyDown` ran `handleSavePlan` on Ctrl+S before scoped handlers, so the template editor could not save the working template via Ctrl+S.                                                                   |
| P0  | Testing          | Global shortcut isolation for `display-template-editor` was not covered the way `deck-editor` is (arrows / Escape / undo / clear / blackout).                                                                         |
| P1  | Testing          | Pointer≡inspector AC re-applied the pointer `Transform` map instead of driving `region-field-*`.                                                                                                                      |
| P2  | Correctness      | Export preferred last-saved settings via `library.exportJson(working.id)` even when the working copy was dirty.                                                                                                       |
| P2  | UX               | No region role picker in the inspector (roles only via add-custom / layers label).                                                                                                                                    |

---

## Implementation Review — Iteration 2

**Status:** Fixes applied; re-review pending (2026-08-30)

### What changed

1. **Keyboard isolation** — `Modal` accepts `contentProps` merged onto Radix dialog content. `DisplayTemplateEditor` places `useKeyboardScope('display-template-editor')` on that root (`tabIndex={0}`), focuses it on open via `onOpenAutoFocus`, and hides the default footer. Canvas `role="application"` uses `tabIndex={0}` and focuses on pointer-down so selection stays in scope.
2. **Ctrl+S** — When `activeScope === 'display-template-editor'`, global dispatch tries scoped handlers first and never calls `handleSavePlan`.
3. **Tests** — `useGlobalKeyboardShortcuts` mirrors deck-editor coverage for display-template-editor (arrows, Escape, undo, blackout, Ctrl+S). Pointer≡inspector drives `region-field-*`. Scope test asserts Modal close resolves to the editor scope. Dirty export asserts working name in JSON.
4. **Export** — Dirty sessions serialize `working` via `exportDisplayTemplateJson`.
5. **Role picker** — `RegionVisibilityInspector` select for `DisplayTemplateRegionRole`.

### Gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 192 passed / 1 skipped (1259 tests)

Status remains **In review**.

---

## Completion Summary

Merged via [PR #89](https://github.com/aoaye/versai-electron/pull/89).

Delivered DisplayTemplateEditor with region canvas, inspectors, compositor fixtures, library CRUD, assignment matrix, and keyboard-scoped Ctrl+S/undo. Independent review PASS after keyboard-isolation fixes.
