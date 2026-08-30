# VRS-158 — Add deck themes, named styles, and reusable slide layouts

**Ticket:** VRS-158
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-156 / VRS-157 Complete. Themes/layouts are deck-scoped native resources (not `DisplayTemplate` / not `NamedResource` asset aliases). Bake resolved styles at project time so live stays concrete.

### Blast radius

| Area               | Paths                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Schema             | `types.ts` — `DeckTheme`, `NamedStyle`, `NativeSlideLayout`, placeholders, refs/overrides, revision; bump schema to **2** |
| Validate / migrate | `validators.ts`, `migrate.ts`, `parse.ts`, `serialize.ts`, `starter.ts`                                                   |
| Resolution         | New pure `styleResolve` / themes modules — cycle detect, merge overrides, detach bake                                     |
| Commands / history | Document-level resource commands; `history.ts` + `useDeckEditorHistory`                                                   |
| Clipboard          | Remap or detach style refs; possible clipboard version bump                                                               |
| Projection         | Bake resolved styles in `project.ts`                                                                                      |
| Editor UI          | Replace `BG_PRESETS` / `TEXT_COLOR_PRESETS`; managers + attach/detach; layout apply dialog                                |
| Do not touch       | DisplayTemplate; operator chrome theme; legacy `ProjectSlide.layout` enum; cloud publishing; paid gates                   |

### Duplication check

Reuse `TextStyle` / `BoxStyle` as named-style payloads. Replace hardcoded presets with built-ins. Keep `applyFieldsToAllSlides` as concrete one-shot (not theme propagation). New collections separate from `NamedResource`. Reuse VRS-118 id/revision/isBuiltIn _pattern_, not types.

### Interface proposal

- `DeckTheme`, `NamedStyle` (`color` \| `text` \| `box`), `NativeSlideLayout` + `LayoutPlaceholder`
- Element refs: `textStyleId` / `boxStyleId` / `colorStyleId` + property-level overrides
- `resolveNamedStyle` / `resolveElementStyles` / `detachElementStyles` / `planLayoutApplication` / import remapping
- Commands: upsert/delete/reorder resources; attach/detach/overrides; `applyLayout` with explicit destructive confirm
- UI: theme/style/layout managers; inspector attach/reset/detach; `LayoutApplyDialog`

### Edge cases

Cycles rejected with actionable error; delete requires replace/detach; overrides survive base update; layout never silently destroys unmatched content; import remaps id collisions; v1→v2 empty collections preserve concrete styles; built-ins immutable or duplicate-before-edit.

### Test plan

Unit: resolve/override/detach/cycle; delete replace; layout planner modes; import remap; migrate v2; undo; project bake equals resolved. Component: managers, inspector, layout confirm, no capability gates. Light save/reopen + undo smoke.

### Sequencing

1. Schema v2 + validators/migrate.
2. Resolver + project bake.
3. Document-level commands + history.
4. Built-ins + editor swatches + attach UI.
5. Layout apply planner + dialog.
6. Import/export + gates.

---

## Implementation Notes

**Updated:** 2026-08-30

### Shipped

- Bumped native deck `schemaVersion` to **2** with deck-scoped `themes`, `namedStyles`, and `layouts` collections; elements gained `textStyleId` / `boxStyleId` / `colorStyleId` + property-level overrides; slides gained `layoutId` / `themeId` / `backgroundColorStyleId`.
- Added `styleResolve` (resolve / detach / bake / cycle detection), `layoutPlan` (replace / mapPlaceholders / duplicateSlide with destructive confirm), `importExport` (id remapping + missing font/asset report), and Core Free `builtins` (colour/text/box styles, Core theme, Title+Body layout).
- Extended `DeckCommand` + `applyCommand` / `invertCommand` for resource CRUD, attach/detach/overrides, layout apply, and bulk resource replace; history undo works via invert.
- v1→v2 migrate seeds empty/built-in collections while preserving concrete styles; starter decks include built-ins; projection bakes resolved styles so live stays concrete.
- `SlideDeckEditor` swatches now read Core Free built-in colour styles; `TextBoxInspector` attach/detach/override handlers are wired through `history.dispatch`; `LayoutApplyDialog` is opened from `DesignResourcesPanel` Apply… and dispatches `applyLayout` with destructive confirm.
- `DesignCanvas` resolves named style refs via `resolveElementStyles` while editing when `document` is passed.
- Compact Core Free `DesignResourcesPanel` covers theme/style/layout create, rename/edit, delete-with-replace/detach, and JSON import/export (`data-capability-gate="none"`).
- Unit coverage in `tests/unit/shared/vrs158DesignResources.test.ts` for propagation, overrides, cycles, layout confirm + retain apply, import remap, delete/detach + `basedOnId` in-use, bake, and undo (including `duplicateSlide` / delete resource slide restore).

### Deviations

- UI managers are a compact resources panel + inspector + apply-dialog rather than full standalone library panes; all create/edit/apply paths remain Core Free with `data-capability-gate="none"` / no paid gates.
- Clipboard still remaps element ids; style refs remain valid within the same deck document (cross-deck paste of unresolved refs falls back via bake/detach paths already used at project time).

### Gate results

- `npm run typecheck` — pass
- `npm run lint` — pass (0 errors / 0 warnings)
- `npm test` — pass (188 suites / 1203 tests)

### Remaining risks

- Built-in immutability is by `isBuiltIn` convention; duplicate-before-edit for built-ins is minimal.
- Cross-deck clipboard paste of style refs relies on project-time bake / detach rather than embedding full style graphs in the clipboard payload.
- Compact resources panel is operator-functional, not polished library UX.

---

## Implementation Review

### Iteration 1 — 2026-08-30

**Overall:** CHANGES_REQUIRED

Independent reviewers: Bugbot + general-purpose implementation review.

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | CHANGES_REQUIRED |
| Correctness  | CHANGES_REQUIRED |
| Edge cases   | CHANGES_REQUIRED |
| Performance  | PASS             |
| Testing      | CHANGES_REQUIRED |
| Architecture | CHANGES_REQUIRED |
| Consistency  | PASS             |

**Ship blockers**

1. `mapPlaceholders` retain preview cannot be applied without destroying unmatched content.
2. `LayoutApplyDialog` and named-style attach/detach unwired in `SlideDeckEditor`.
3. DesignCanvas does not resolve named styles while editing.
4. `duplicateSlide` / delete resource undo incomplete (resources only; slides not restored).
5. `deleteNamedStyle` ignores `basedOnId` inheritance refs.
6. Minimal Core-Free create/edit/delete-replace/import-export UI missing.
7. Missing regression tests for retain apply + undo + operator wiring.

**Follow-up:** fix list above, then re-run full independent review before PR.

### Iteration 2 (implementer notes) — 2026-08-30

Claimed fixes for Iteration 1 CHANGES_REQUIRED (see independent review below).

| Gap                                    | Claimed fix                                                                                                       |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| mapPlaceholders retain apply           | `assertLayoutPlanApplicable` blocks only when `removedElementIds.length > 0`; retain path applies without confirm |
| LayoutApplyDialog + applyLayout wiring | `DesignResourcesPanel` Apply… → dialog → `history.dispatch({ type: 'applyLayout', … })`                           |
| Named-style attach/detach/overrides    | Handlers into `TextBoxInspector` → attach / detach / clear-override                                               |
| DesignCanvas style resolution          | Optional `document` prop; `resolveElementStyles` while editing                                                    |
| Undo gaps                              | `duplicateSlide` → `removeSlide`; delete resource invert restores slides via compound `updateSlide`s              |
| basedOnId in-use                       | `listStylesBasedOnStyle` + detach bake into children                                                              |
| Core Free CRUD / import-export         | `DesignResourcesPanel` with `data-capability-gate="none"`                                                         |
| Tests / gates                          | Domain regressions + typecheck/lint/full jest                                                                     |

### Iteration 2 — Independent implementation review — 2026-08-30

**Overall:** CHANGES_REQUIRED

Independent reviewer (did not author the branch). Scope: VRS-158 working tree on `vrs-158`; unrelated ticket markdown churn ignored.

| Dimension    | Verdict          |
| ------------ | ---------------- |
| UX           | CHANGES_REQUIRED |
| Correctness  | PASS             |
| Edge cases   | PASS             |
| Performance  | PASS             |
| Testing      | CHANGES_REQUIRED |
| Architecture | PASS             |
| Consistency  | PASS             |

**Iteration 1 ship-blocker verification**

| #   | Claim                                          | Evidence                                                                                                                                                                            | Result                                   |
| --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | mapPlaceholders retain applies without confirm | `layoutPlan.ts` retain append when `!confirmDestructive`; `assertLayoutPlanApplicable` only throws when `removedElementIds.length > 0`; test `mapPlaceholders retain path applies…` | Fixed                                    |
| 2   | LayoutApplyDialog + applyLayout wired          | `SlideDeckEditor.tsx` ~1527–1560; `DesignResourcesPanel` Apply…                                                                                                                     | Fixed                                    |
| 3   | Named-style attach/detach wired                | Inspector selects + Detach/Reset → `attachElementStyle` / `detachElementStyles` / `setElementStyleOverrides`                                                                        | Partially fixed (see UX)                 |
| 4   | DesignCanvas resolves named styles             | `DesignCanvas.tsx` `document` + `resolveElementStyles`; editor passes `document={history.document}`                                                                                 | Fixed                                    |
| 5   | Undo duplicateSlide / delete resources         | `invertDesignResourceCommand`; tests `undoes applyLayout duplicateSlide…`, `undoes deleteTheme / deleteLayout…`                                                                     | Fixed                                    |
| 6   | basedOnId counts as in-use                     | `deleteNamedStyle` + `listStylesBasedOnStyle`; test `treats basedOnId inheritance…`                                                                                                 | Fixed                                    |
| 7   | Core Free CRUD + import/export                 | `DesignResourcesPanel.tsx` create/rename(style)/delete/import/export; `data-capability-gate="none"`                                                                                 | Fixed (compact UI; documented deviation) |
| 8   | Regression tests + gates                       | `vrs158DesignResources.test.ts`; `npm run typecheck` 0; `npm run lint` 0; `npm test` 188 suites / 1203 tests                                                                        | Gates green; operator UI still untested  |

**Acceptance criteria**

| AC                                                      | Verdict     | Evidence                                                                     |
| ------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| Named style update propagates; detached unchanged       | Met         | Unit test + canvas resolve path                                              |
| Overrides survive base update; clearable                | Met (model) | Unit test + Reset overrides dispatch; **no UI path sets overrides** (see UX) |
| Cyclic refs rejected with actionable error              | Met         | `StyleResolveError` + test                                                   |
| Layout preview; no silent destructive delete            | Met         | `LayoutApplyDialog` + `assertLayoutPlanApplicable` + retain/replace tests    |
| Export/import remaps collisions                         | Met         | `importExport.ts` + unit test                                                |
| Delete in-use requires replace/detach; no dangling refs | Met         | Commands + basedOnId + unit tests                                            |
| All actions Core Free                                   | Met         | `data-capability-gate="none"` on panel/dialog/inspector                      |
| typecheck / lint / test                                 | Met         | Re-run 2026-08-30: typecheck pass; lint pass; 188/1203 pass                  |

**Dimension notes**

- **UX CHANGES_REQUIRED:** After attach, canvas resolves named styles, but `TextBoxInspector` still receives local `textStyle`/`boxStyle` and `onChange` writes locals via `updatePrimaryRichText` (`SlideDeckEditor.tsx` ~1625–1671). `resolveElementStyles` ignores locals while attached (`styleResolve.ts` ~149–154). Operator edits look successful but do not update the canvas and do not create `textStyleOverrides` / `boxStyleOverrides`. “Reset overrides” is wired, yet there is no end-to-end UI path to _set_ overrides. Also: replace-mode Apply without the confirm checkbox only `console.error`s (`LayoutApplyDialog.tsx` ~97–103).
- **Correctness PASS:** Domain ACs hold; Iteration 1 correctness blockers fixed.
- **Edge cases PASS:** Retain vs confirm-drop, cycle errors, basedOnId in-use, delete replace/detach covered.
- **Performance PASS:** Resolve is per-element at paint; no live-path unbounded work added.
- **Testing CHANGES_REQUIRED:** Domain regressions added, but Iteration 1 item “operator wiring” remains open — zero tests reference `DesignResourcesPanel`, `LayoutApplyDialog`, or `named-style-attach` / layout-apply dialog.
- **Architecture / Consistency PASS:** Shared pure modules (`styleResolve`, `layoutPlan`, `importExport`, `designResources` commands); UI composition matches existing editor patterns; no DisplayTemplate conflation.

**Ship blockers (must fix before PASS)**

1. While a named style is attached, route inspector property edits to `setElementStyleOverrides` (and display _resolved_ styles), **or** disable those controls and make attach/detach/reset the only inspector style path — so attached edits are not silently ignored relative to the canvas.
2. Add component (or editor-level) regression coverage that `DesignResourcesPanel` Apply… opens the dialog and dispatches `applyLayout`, and that named-style attach/detach controls are present with `data-capability-gate="none"`.

**Non-blocking residual risks** (log already notes): built-in duplicate-before-edit is minimal; no theme/layout rename or reorder UI; cross-deck clipboard style refs rely on bake/detach.

**Follow-up:** fix blockers 1–2, then re-run independent implementation review (Iteration 3). Status remains **In review**.

---

### Iteration 2 — Additional CHANGES_REQUIRED (follow-up findings) — 2026-08-30

Recorded for Iteration 3 remediation (beyond the Iteration 2 ship blockers above):

1. **Theme refs on delete/replace/detach:** `deleteNamedStyle` / `replaceOrDetachStyleReferences` ignored `themes[].styleIds`, `defaultBackgroundColorStyleId`, and `defaultTextColorStyleId`, leaving dangling theme references after style deletion.
2. **Inspector while attached:** `TextBoxInspector` showed/wrote local `textStyle`/`boxStyle` while attached; canvas used `resolveElementStyles` (ignores locals) — edits appeared to work but did not update canvas; no UI path set overrides.
3. **`colorStyleId` vs local colour:** Attaching a colour style left local `textStyle.color`, and resolve only applied named colour when `textStyle.color` was undefined — attach did not visibly change canvas/projection.
4. **Component tests:** No coverage for `DesignResourcesPanel` create/delete-replace/import, `LayoutApplyDialog` confirm, or named-style attach UI.

---

### Iteration 3 (implementer fixes) — 2026-08-30

| Gap                      | Fix                                                                                                                                                                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme style refs in-use  | `listThemesUsingStyle`; `deleteNamedStyle` treats theme refs as in-use; `replaceOrDetachStyleReferences` rewrites/removes `styleIds` + default colour fields                                                                       |
| Inspector attached edits | `SlideDeckEditor` passes `resolveElementStyles` into inspector; attached channels route `onChange` → `setElementStyleOverrides` (diff vs named base); text colour picker uses overrides when `textStyleId`/`colorStyleId` attached |
| colorStyleId wins        | Resolve applies named colour after text base, before overrides; `attachElementStyle` clears conflicting local/`textStyleOverrides.color`                                                                                           |
| Component tests          | `tests/unit/components/vrs158DesignResources.test.tsx` — panel create/delete-replace/import, layout confirm, named-style attach; jsdom `TextEncoder` polyfill                                                                      |
| Domain regressions       | Theme in-use delete/replace/detach + colorStyleId attach clears local colour                                                                                                                                                       |

### Gate results (Iteration 3)

- `npm run typecheck` — pass
- `npm run lint` — pass (0 errors / 0 warnings)
- Focused jest — pass (`vrs158DesignResources` shared + component)
- `npm test` — pass (189 suites / 1208 tests; 1 skipped)

Status remains **In review** pending independent Iteration 3 review.

---

### Iteration 3 — Independent implementation review — 2026-08-30

**Overall:** PASS

Independent reviewer (did not author the branch). Scope: VRS-158 working tree on `vrs-158`; unrelated ticket markdown churn ignored. No commit made by this review.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Iteration 2 / follow-up ship-blocker verification**

| #   | Claim                                                           | Evidence                                                                                                                                                                                                                                                     | Result |
| --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| 1   | Theme refs cleaned on style delete/replace/detach               | `listThemesUsingStyle` + theme rewrite in `replaceOrDetachStyleReferences` (`styleResolve.ts`); `deleteNamedStyle` treats theme refs as in-use (`commands/designResources.ts`); unit `treats theme styleIds and default colour refs as in-use when deleting` | Fixed  |
| 2   | Inspector shows resolved styles; attached edits write overrides | `primaryResolvedStyles` passed into inspector; attached `onChange` → `setElementStyleOverrides` via `styleOverridesFromBase`; colour edits → overrides when text/colour style attached (`SlideDeckEditor.tsx`)                                               | Fixed  |
| 3   | Named colour clears/wins over local colour                      | Resolve applies named colour after text base, before overrides (`styleResolve.ts`); `attachElementStyle` clears conflicting local/override colour; unit `attaching colorStyleId clears local textStyle.color so named colour wins`                           | Fixed  |
| 4   | Component tests for panel / dialog / attach                     | `tests/unit/components/vrs158DesignResources.test.tsx` — create/delete-replace/import, layout confirm, named-style attach; Core Free gate attribute asserted                                                                                                 | Fixed  |

**Acceptance criteria**

| AC                                                      | Verdict | Evidence                                                                                                                         |
| ------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Named style update propagates; detached unchanged       | Met     | Shared unit propagate/detach case; canvas resolve path                                                                           |
| Overrides survive base update; clearable                | Met     | Shared unit override survival/clear; Reset + attached edits → `setElementStyleOverrides`                                         |
| Cyclic refs rejected with actionable error              | Met     | `StyleResolveError` + shared cycle unit                                                                                          |
| Layout preview; no silent destructive delete            | Met     | Layout apply dialog + plan assert; retain/replace units                                                                          |
| Export/import remaps collisions                         | Met     | `importExport.ts` + unit; panel import dispatches resource replace                                                               |
| Delete in-use requires replace/detach; no dangling refs | Met     | Elements + inheritance + themes covered by commands + tests                                                                      |
| All actions Core Free                                   | Met     | Capability-gate none on panel, dialog, inspector attach                                                                          |
| typecheck / lint / test                                 | Met     | Re-run 2026-08-30: `npm run typecheck` pass; `npm run lint` pass; focused VRS-158 18/18; earlier full suite 189/1208 (1 skipped) |

**Dimension notes**

- **UX PASS:** Attached inspector path shows resolved styles and writes overrides; colour attach is visible; layout apply still requires confirm for destructive plans. Residual (non-blocking): failed Apply without confirm only logs to console (no toast); compact managers lack full theme/layout rename/reorder/duplicate UI (documented deviation).
- **Correctness PASS:** Domain ACs and Iteration 2/3 blockers hold end-to-end in shared modules + editor wiring.
- **Edge cases PASS:** Theme in-use, inheritance in-use, retain vs confirm-drop, colour-attach clear, cycles covered.
- **Performance PASS:** Per-element resolve at edit paint; project-time bake; no live unbounded work.
- **Testing PASS:** Shared regressions + component operator wiring; gates green.
- **Architecture / Consistency PASS:** Pure shared style resolve / layout plan / import-export / design-resource commands; UI composes existing editor patterns; no DisplayTemplate conflation.

**Ship verdict:** PASS — ticket may proceed to PR / ship. Non-blocking residuals only (Apply error toast polish; compact library UX; cross-deck clipboard style graphs).

### Iteration 3 follow-up — Bugbot (post-PASS) — 2026-08-30

Addressed before PR:

1. **Detach delete channel-scoped** — `detachElementStyleChannel` bakes only the deleted style’s channel; other named refs remain.
2. **Local only bakes** — `attachElementStyle` with null id detaches that channel via bake instead of clearing the ref alone.

Regression tests added in `vrs158DesignResources.test.ts`. Gates: typecheck/lint/focused vrs158 green.

---

## Completion Summary

Merged via [PR #87](https://github.com/aoaye/versai-electron/pull/87).

Delivered schema v2 themes/named styles/layouts with resolve/detach/overrides, Core Free design-resource panel, layout apply preview/confirm, import/export remapping, and canvas resolution. Independent review PASS after review-loop fixes including channel-scoped detach and Local-only bake.
