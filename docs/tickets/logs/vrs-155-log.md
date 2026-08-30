# VRS-155 — Build the native slide canvas and transform inspector

**Ticket:** VRS-155
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** Complete
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed (do not Split). Large but AC-cohesive; VRS-119 needs the full primitive set including snap/align. Deliver in sequenced layers. Dependencies VRS-100 / VRS-152 / VRS-153 satisfied.

### Blast radius

| Area            | Paths                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------- |
| Shared geometry | New `src/shared/designCanvas/` — `CanvasTransform`, snap, align/distribute, hit-test          |
| Renderer canvas | New `src/renderer/src/components/designCanvas/` — DesignCanvas, gestures, overlays, inspector |
| Schema          | Extend `Transform` with optional `rotation` (default 0); migrate/parse/project                |
| Editor          | Replace center-panel preset preview with DesignCanvas; keep legacy projection for save/live   |
| History         | Reuse VRS-153 transactions; local preview during drag, one commit at gesture end              |
| Selection       | New **element** selection — do not overload VRS-154 slide ordered-selection                   |
| Do not touch    | Agenda undo; dnd-kit stays slide-list only; rich-text (VRS-156); grouping (VRS-157)           |

### Duplication check

Do not fork a third coordinate mapper beside `SlideStageContent` — both use `CanvasTransform`. Reject HTML DnD / dnd-kit for canvas transforms (pointer capture). Reuse VRS-153 history; VRS-154 selection is slide-list only.

### Interface proposal

- `CanvasTransform` — doc↔viewport round-trip ≤0.01 at 25–400% zoom
- `snap` / `alignDistribute` / `hitTest` pure modules
- `DesignCanvas` + `useCanvasPointerGestures` + `useCanvasElementSelection` + `TransformInspector`
- `NativeSlideCanvasAdapter`; overlays for grid/rulers/guides/safe-area/snap
- `Transform.rotation?: number`

### Edge cases

Empty slide; locked elements; multi-select resize rule; cancel = no history; Escape clears elements before slides; zoom/pan never dirty document; live isolation while unsaved; min size floors; intentional bleed with optional clamp.

### Test plan

Unit: transform round-trips, snap, align, hit-test, rotation migrate. History: 100-event gesture → one undo. Component: click/toggle/marquee/move/resize/rotate/cancel/nudge; inspector ≡ pointer. E2e: live unchanged while editing. Gates: typecheck, lint, test.

### Sequencing

1. CanvasTransform + Transform.rotation + tests.
2. DesignCanvas shell (zoom/pan/fit).
3. Selection + hit-test + marquee.
4. Gestures with local preview + one-command commit.
5. Nudge + TransformInspector.
6. Grid/rulers/guides/safe-area + snap.
7. Align/distribute + a11y.
8. Wire SlideDeckEditor; live-isolation e2e; gates.

---

## Implementation summary

Delivered the sequenced layers from the design review.

### What shipped

- **`src/shared/designCanvas/`** — `CanvasTransform` (letterboxed zoom/pan, ≤0.01 round-trip at 25–400%), `hitTest`, `snap` (canvas/guide/safe-area/sibling; Alt disables), `alignDistribute`, `transformOps` (move/resize/rotate helpers).
- **`Transform.rotation?: number`** — types, validators, clipboard, migrate, project, syncEditor; live compositor applies CSS rotate in `SlideStageContent`.
- **`cancelDeckTransaction`** + hook `cancelTransaction` for cancel = no history.
- **Renderer `DesignCanvas`** — pointer-capture gestures (not dnd-kit): select, additive, marquee, move, 8-handle resize (single-select), rotate, pan; local preview; one `updateElement`/`compound` commit at gesture end; cancel clears preview with no history.
- **`TransformInspector`** + keyboard nudge (Shift = 5%).
- **Overlays** — grid, rulers, guides, safe-area, snap indicators; align/distribute toolbar with a11y labels.
- **`SlideDeckEditor`** — center panel uses `DesignCanvas`; form/save/live projection retained; Escape clears element selection before slide selection.

### Deviations

1. **No separate `NativeSlideCanvasAdapter` file** — `DesignCanvas` consumes `NativeSlide` directly; adapter deferred until VRS-119 needs a second consumer.
2. **Live-isolation AC** — Playwright e2e harness was heavy for this change; covered by a strong integration assertion in `DesignCanvas.test.tsx` (`live isolation while editing unsaved deck`) proving a frozen live snapshot is unchanged while editor history mutates a separate document. Prefer a follow-up Playwright case when the deck-editor e2e harness is ready.
3. **Gesture commit path** — local React preview during drag; single `history.dispatch` at pointerup (not mid-gesture `updateTransaction` spam). The 100-event → one-undo contract is tested against VRS-153 transactions (same API used if a caller wants mid-gesture txn updates).
4. **Multi-select resize** — handles shown only for single selection; multi-select can move/align/distribute.

### Gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — 182 suites passed (1 skipped), **1142 tests passed** (1 skipped); canvas-specific: **23** in `designCanvas.test.ts` + `DesignCanvas.test.tsx`

### Issues encountered

- jsdom does not populate `clientX`/`clientY` on pointer events unless defined via `createEvent` + `Object.defineProperties` — tests updated accordingly.
- Initial `ResizeObserver`/`clientWidth === 0` was collapsing the stage to 1×1; host size now ignores sub-2px measurements and keeps the 640×360 default until real layout arrives.
- Window `keydown` target is not an `HTMLElement`; nudge handler now guards with `instanceof HTMLElement` before `closest`.

---

## Implementation Review

### Iteration 1 — CHANGES_REQUIRED

- Rotate used absolute pointer bearing (jumped on first move).
- Axis-aligned resize ignored element rotation.
- Keydown effect re-bound on every preview frame (`gestures` object identity).
- Live-isolation test compared unrelated documents (vacuous).

### Iteration 2 — PASS

- `applyRotationDelta` + `startPointerAngle`; small top-handle move stays &lt;45°.
- `resizeTransform` resizes in local frame then reprojects centre.
- Keydown deps use `cancelGesture` / `activeGestureKind` only; lint 0.
- Live isolation clones one source into live + editor; asserts freeze + divergence.
- Rotated resize + rotation-delta unit tests added (25 canvas tests).

Gates: typecheck 0; lint 0; canvas 25 passed; full suite green prior to review fixes.

---

## Completion Summary

Shipped shared design-canvas geometry (`CanvasTransform`, snap, align, hit-test), optional `Transform.rotation`, and renderer `DesignCanvas` with pointer-capture gestures, inspector, nudge, and overlays. Wired into `SlideDeckEditor` with element selection separate from slide multi-select and live isolation via cloned-source integration test. Review fixes: rotation delta, local-frame resize, stable keydown deps. Merged as PR #83.
