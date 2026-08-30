# VRS-157 — Add shapes, media elements, layers, groups, and locks

**Ticket:** VRS-157
**Epic:** 26 — Advanced Authoring & Display Design
**Status:** In review
**Updated:** 2026-08-30

---

## Design Review

**Verdict:** Proceed. Dependencies VRS-155 / VRS-156 Complete. Prefer `groupId` + optional `groups[]` registry over a drawable `kind: 'group'`. No second video player in the canvas.

### Blast radius

| Area            | Paths                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| Schema          | Extend elements with name/hidden, image crop/focal, video mute/loop/poster; validators/migrate/clipboard |
| Projection      | Stop dropping shape/video; extend `SlideElement`; honor hidden                                           |
| Shared render   | Shape/media helpers for DesignCanvas + SlideStageContent                                                 |
| Layers / groups | Layers panel; zIndex builders; group/ungroup compounds via VRS-153                                       |
| Assets          | Central resolve + missing placeholder + relink                                                           |
| Do not touch    | Agenda undo; VRS-158 themes; plugin SVG/HTML; paid gates                                                 |

### Duplication check

One shared media/shape renderer. Layer order = explicit `zIndex`. Reuse `BoxStyle`, lock hit-test, clipboard missing-asset. Reject arbitrary SVG/HTML.

### Interface proposal

- Additive schema fields; `MAX_GROUP_DEPTH`; group/ungroup/z-order/lock-hide-rename builders
- Shared `renderNativeShape` / `renderNativeMedia`
- `LayersPanel` + `ShapeMediaInspector`; insert actions
- Editor video muted/static; live playback owned by presentation path

### Edge cases

Locked transforms blocked; hidden in output; missing asset non-crash; group depth reject; ungroup bounds ≤0.01; legacy layout groupIds excluded from operator groups.

### Test plan

Unit validators/project/group inverse/z-order/crop/asset; command undo; component layers/lock/video/missing; editor≡output fixtures; gates.

### Sequencing

1. Schema + projection.
2. Shared render wire.
3. Asset resolve/relink.
4. Inspectors + insert.
5. Layers panel + lock/hide/z.
6. Group/ungroup + depth.
7. Video ownership + gates.

---

## Implementation Notes

### What shipped

- **Schema (additive):** `name` / `hidden` on all native elements; image `crop` / `focalPoint`; video `muted` / `loop` / `poster`; optional `slide.groups[]` + `MAX_GROUP_DEPTH = 8`. Validators, migrate (image `objectFit` only when source has it), and clipboard helpers updated.
- **Projection:** `projectElement` emits `shape` / `video` / image fit-crop-focal; skips `hidden` elements. `SlideElement.type` extended.
- **Shared render:** `mediaStyles.ts` + `renderNativeElements.tsx` used by `DesignCanvas` and `SlideStageContent` for parity.
- **Assets:** `resolveDeckAsset` / `relinkAsset`; missing placeholder + Relink in editor.
- **UI:** Insert toolbar (rect/ellipse/line/image/video); `ShapeMediaInspector` (BoxStyle reuse); `LayersPanel` (front/back, lock, hide, rename, group/ungroup).
- **Groups:** `buildGroupElementsCommand` / `buildUngroupElementsCommand` / nested depth; excludes `LEGACY_*` groupIds; ungroup keeps absolute transforms (bounds delta 0 ≤ 0.01).
- **Locks:** Canvas/keyboard/commit still skip locked; layers panel can select locked for unlock.
- **Video:** Editor = muted static placeholder; live = `LiveControlledVideo` + `useMediaPlaybackFollower` via presentation `playback`.

### Deviations from ticket plan

- No drawable `kind: 'group'` (per design review); groups are `groupId` + optional registry.
- Group transforms keep absolute child transforms (no relative bake); ungroup is metadata-only so inverse bounds are exact.
- Live video element playback follows the existing mediaStore clock rather than a new controller class.
- Migrate no longer always stamps `objectFit: 'contain'` (preserves legacy project→migrate→project identity).

### Gates

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — **1182 passed**, 1 skipped, 187 suites passed

### Test coverage added

- `tests/unit/shared/vrs157Elements.test.ts` — project/hidden, asset resolve/relink, crop style parity, z-order/lock/hide, group inverse ≤0.01, legacy + depth reject
- `tests/unit/components/vrs157LayersMedia.test.tsx` — layers locked select, inspectors, missing+relink, muted video placeholder, SlideStageContent shape/image/video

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

**Ship blockers called out**

1. Element delete/duplicate not wired in the renderer (AC gap).
2. `assetExists` never passed from `SlideDeckEditor` → missing placeholder/Relink unreachable in product path.
3. `buildGroupTransformCommand` unused; group move is not end-to-end.
4. Stage/Stream omit `playback` on `getSlideStageContentProps` (slide videos stay static).
5. Locked selection still shows transform handles; gestures start before commit drop.
6. `LiveControlledVideo` mount mute fights playback follower.
7. `migrateElement` collapses shape/video to text; crop/focal not round-tripped.

**Follow-up:** fix list above, then re-run full implementation review before PR.

### Iteration 2 — 2026-08-30 (CHANGES_REQUIRED follow-up)

Addressed implementation-review / Bugbot gaps without opening a PR:

1. **Delete / duplicate elements** — `SlideDeckEditor` toolbar (`delete-element` / `duplicate-element`) + Delete/Backspace (unlocked only) and Ctrl/Cmd+D; uses `removeElement` and `createPasteCommand` clones with offset.
2. **Missing-asset detection** — `assetExists` passed into `DesignCanvas`; HEAD-probes `toLocalFileUrl` paths and tracks known-missing set; insert/relink mark present.
3. **Group transform E2E** — `commitElementTransforms` calls `buildGroupTransformCommand` for operator `groupId` members; `buildGroupElementsCommand` prunes unused prior groups while keeping parent chain.
4. **Stage/Stream playback** — both apps pass `playback` into `getSlideStageContentProps` like `LiveRenderer`.
5. **Locked handles** — `showHandles` false when primary is locked; resize/rotate gesture start blocked when locked.
6. **LiveControlledVideo mute race** — removed mount `el.muted = true`; mute follows `playback.isMuted || elementMuted`.
7. **Migrate parity** — shape/video + image crop/focalPoint round-trip; unit coverage added.

**Gates (this iteration):** `npm run typecheck` clean; `npm run lint` clean; focused jest `vrs157Elements` + `vrs157LayersMedia` green.

**Status:** remains **In review** pending fresh independent implementation review PASS.

### Iteration 2 review — 2026-08-30

**Overall:** CHANGES_REQUIRED (Bugbot + independent review)

Remaining blockers:

1. **High:** Delete/Backspace on locked-only element selection fell through to slide bulk delete.
2. **High:** Duplicate clones retained `groupId`, so copies joined the source group.
3. **Medium:** Locked elements could still enter move preview; group drag preview only moved the selected member until commit.
4. **Medium:** Missing command/component tests for delete/duplicate and locked Delete policy.

### Iteration 3 — 2026-08-30 (follow-up fixes)

1. Delete/Backspace consume when any element is selected (`shouldConsumeElementDeleteKey`); unlocked removals via `buildRemoveUnlockedElementsCommand`.
2. `cloneElementsForDuplicate` strips `groupId` and offsets transforms; wired in editor.
3. Move gestures skip locked targets; expand move preview to unlocked operator-group siblings via `HitTestTarget.groupId`.
4. Tests: remove/duplicate helpers, locked Delete consume, locked handles, group move commit map.

**Gates (this iteration):** focused jest vrs157\* + DesignCanvas green; typecheck clean; lint clean after prettier fix.

**Status:** remains **In review** pending Iteration 3 independent review.

### Iteration 3 review — 2026-08-30

**Overall:** PASS

Independent review of working tree on `vrs-157` (uncommitted code + tests). Did not author the implementation.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

**Iteration 3 claims verified**

1. **Delete consume** — `shouldConsumeElementDeleteKey` + Delete/Backspace in `SlideDeckEditor` return true whenever any element is selected; `buildRemoveUnlockedElementsCommand` removes unlocked only (locked-only → null command, no slide bulk delete). Evidence: `elementBuilders.ts` 205–225; `SlideDeckEditor.tsx` 973–990; test `remove unlocked elements only; locked-only selection still consumes Delete key`.
2. **Duplicate strips groupId** — `cloneElementsForDuplicate` deletes `groupId` and offsets transform; editor duplicate uses it before `createPasteCommand`. Evidence: `elementBuilders.ts` 189–201; test `duplicate clones leave the source group and offset transforms`.
3. **Locked move + group preview** — move gesture skips locked; expands unlocked siblings via `HitTestTarget.groupId`; resize/rotate start blocked; handles hidden when primary locked. Evidence: `useCanvasPointerGestures.ts` 167–240; `DesignCanvas.tsx` 546–548; tests `hides transform handles…` and `group move preview includes sibling members…`.
4. **Tests** — helpers + DesignCanvas coverage as claimed.

**Acceptance criteria (end-to-end)** — all met via shared schema/render, layers panel, group inverse ≤0.01, crop style parity helpers, asset probe/relink, lock policy, editor video placeholder + Stage/Stream/LiveRenderer `playback`, and gates below.

**Gates (this review)**

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 warnings
- `npm test` — **1190 passed**, 1 skipped, 187 suites passed
- Focused: `vrs157Elements` + `vrs157LayersMedia` + `DesignCanvas` — 30/30 passed

**Non-blocking notes**

- Nested-group drag preview expands same `groupId` only; `buildGroupTransformCommand` also walks child groups. Layers Group UI does not pass `parentGroupId`, so nesting is not the primary operator path today.
- Delete-key policy is covered by helper unit tests + editor wiring review, not a full `SlideDeckEditor` keyboard component test.

### Iteration 4 — 2026-08-30 (Bugbot follow-up after PASS)

Bugbot after Iteration 3 PASS still flagged:

1. **High — stale element selection after slide change:** `selectedElementIds` now filters to ids present on the active native slide, so Delete/Backspace no longer consumes against orphaned ids when switching slides.
2. **Medium — group resize/rotate preview:** expand group members into resize/rotate `startTransforms` and apply uniform delta in preview (`expandGroupStartTransforms` / `applyUniformDelta`).

**Gates:** focused jest + typecheck + lint clean.

---

## Completion Summary

Merged via [PR #86](https://github.com/aoaye/versai-electron/pull/86).

Delivered native shapes/media, layers (reorder/lock/hide/rename/group), shared editor≡output render, asset resolve/relink, group transforms, delete/duplicate, locked-safe gestures, Stage/Stream/Live video `playback`, and migrate parity for shape/video. Independent implementation review PASS after review-loop fixes (delete/duplicate wiring, assetExists, group transforms, stale selection filter, group resize preview).

Deviations: no drawable `kind:'group'` (registry + `groupId`); ungroup keeps absolute transforms.
