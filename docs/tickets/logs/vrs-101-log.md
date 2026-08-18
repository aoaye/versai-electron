# VRS-101 — Implement drag-resizable panes with container-query density

**Ticket:** VRS-101
**Epic:** 23 — Foundation Refactor + Layout
**Status:** In review
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-101` from `main` at `7ae6e7a` (post VRS-100)
**Verdict:** **Proceed**

### Blast radius

- Shell/layout + pane primitive:
  - `src/renderer/src/components/ui/WorkspaceLayout.tsx`
  - `src/renderer/src/components/ui/index.ts`
  - `src/renderer/src/components/ui/SplitPane.tsx`
  - new shadcn wrapper under `src/renderer/src/components/ui/shadcn/resizable.tsx`
- Persisted state + restore:
  - `src/shared/types.ts`
  - `src/main/store.ts`
  - `src/renderer/src/stores/settingsStore.ts`
  - `src/renderer/src/autosave/engine.ts`
  - `src/renderer/src/autosave/restoreSession.ts`
  - `src/renderer/src/boot/useAppBoot.ts` if restore defaults/migration need boot adjustments
- Top-level caller:
  - `src/renderer/src/App.tsx` (the only `WorkspaceLayout` consumer)
- Density work (first pass only):
  - `src/renderer/src/components/workspace/ServiceFlow.tsx`
  - `src/renderer/src/components/workspace/SongLibraryBrowser.tsx`
  - `src/renderer/src/components/workspace/MediaBrowser.tsx`
  - `src/renderer/src/components/workspace/LeftPanelStack.tsx`
  - `src/renderer/src/components/workspace/QuickAccessStrip.tsx`
- Test/config surface:
  - `tailwind.config.js`
  - `package.json`
  - `tests/unit/workspaceLayout.test.tsx`
  - `tests/unit/autosaveEngine.test.ts`
  - `tests/unit/restoreSession.test.ts`
  - `tests/e2e/workspace-viewport.test.ts`

Current callers/importers of changed interfaces/components:

- `WorkspaceLayout` is used only by `src/renderer/src/App.tsx`.
- `SplitPane` is exported from the UI barrel and has zero runtime callers.
- `PanelStates` currently flows through:
  - `src/shared/types.ts`
  - `src/renderer/src/stores/settingsStore.ts`
  - `src/main/store.ts`
  - `src/renderer/src/autosave/engine.ts`
  - `src/renderer/src/autosave/restoreSession.ts`
  - `src/renderer/src/App.tsx`
  - related unit tests

### Duplication check

- Collapse logic already exists in `WorkspaceLayout.tsx`; it must be replaced, not duplicated.
- Header density logic already exists in `WorkspaceHeader.tsx` / `headerDensity.ts`, but there is no panel-level density system to reuse directly.
- Persisted UI state already lives in `settingsStore` + electron-store and is copied through autosave/crash recovery. VRS-101 must extend that path rather than introducing `react-resizable-panels` persistence or any new local-storage path.
- `SplitPane` is unused, so keeping it alongside shadcn `resizable` would create a second pane implementation for no value.

### Interface proposal

- Replace boolean-only `PanelStates` with per-pane persisted state:
  - `left: { collapsed: boolean; sizePct: number }`
  - `right: { collapsed: boolean; sizePct: number }`
  - `bottom: { collapsed: boolean; sizePct: number }`
- Add a normalization/migration helper to:
  - map legacy boolean shape to the new nested shape
  - clamp invalid percentages
  - provide declared defaults
- Keep `App.tsx` as the owner of persisted layout state; `WorkspaceLayout` stays controlled.
- Update `settingsStore.updatePanelStates()` to deep-merge nested pane objects safely.
- Export shadcn `resizable` from the UI barrel and remove `SplitPane`.
- Add a small pane-density helper module with explicit thresholds for:
  - `comfortable`
  - `compact`
  - `icon-only`

### Edge cases and failure modes

- Keyboard separator resize must update persisted state, not just pointer drags.
- Collapse/restore must preserve a useful size instead of reopening at arbitrary defaults.
- Old settings and autosave snapshots contain only booleans; migration must be lossless and safe.
- Minimum window size from VRS-090 may need revisiting if new pane minimums exceed current floors.
- Nested resize groups must not fight DnD in `LeftPanelStack` / `ServiceFlow`.
- Container-query tier boundaries must avoid flicker near thresholds.
- Separator focus states and toggle reachability must remain keyboard accessible.
- Toggle/handle geometry must derive from the real pane position, not hardcoded offsets.
- Auto-collapse must avoid jitter near the collapse floor.

### Test plan

- Unit/component:
  - rewrite `tests/unit/workspaceLayout.test.tsx` around separators, collapse, and controlled pane state
  - extend `tests/unit/autosaveEngine.test.ts` for new `PanelStates`
  - extend `tests/unit/restoreSession.test.ts` for restore + legacy migration
  - add focused settings migration/deep-merge coverage if needed
- Playwright:
  - extend `tests/e2e/workspace-viewport.test.ts` to drag left/right/bottom to extremes
  - assert no horizontal overflow, visible controls, collapse/restore behavior, and at least one keyboard resize path
- Scope guard:
  - keep first-pass density work limited to `ServiceFlow`, `SongLibraryBrowser`, and `MediaBrowser`
  - do not expand to full right/center/scripture redesign in this ticket

**Proceed.**

## Implementation notes (pre-review)

**Date:** 2026-08-18

- Replaced `WorkspaceLayout` fixed pixel panes with nested `react-resizable-panels`
  groups. Collapse toggles sit on the separators so they stay attached as sizes change.
- `PanelStates` is now `{ left, right, bottom: { collapsed, sizePct } }` with
  `src/shared/panelStates.ts` handling defaults, legacy boolean migration, clamp, merge,
  and equality. Settings load/save, autosave snapshots, and crash restore all go through
  `normalizePanelStates`.
- First-pass density is CSS container queries on Service Flow, Song Library, and Media
  Browser (`PANE_DENSITY_CLASS` / `@[301px]` / `@[421px]`).
- `SplitPane` deleted; `ui` barrel exports shadcn `resizable`.

## Implementation Review

### Iteration 1 — 2026-08-18 — CHANGES_REQUIRED

Reviewers: [Bugbot](dba9bf3f-434e-4828-bf67-94ba7cd64162), [implementation review](891cc1ca-328b-4072-89be-91c55a7ccd90)

High findings:

- Persisted `sizePct` was bound only via `defaultSize`, so restart/crash restore did not
  apply saved widths after `loadSettings()`.
- Bottom handle CSS targeted `data-[panel-group-direction=vertical]`, which
  `react-resizable-panels` v4 never sets.
- Debounced size persist could reopen a pane collapsed within 160ms.

Fixes: `syncPersistedPane` (`collapse`/`expand`/`resize`), `aria-[orientation=horizontal]`
handle styles, persist immediately on `onLayoutChanged`, relaunch Playwright coverage.

### Iteration 2 — 2026-08-18 — CHANGES_REQUIRED (edge cases)

Reviewers: [Bugbot](dba9bf3f-434e-4828-bf67-94ba7cd64162), [implementation review](2f0eca9c-0836-413a-859d-d2324d6e5823)

Remaining: live drag could exceed 60% then snap because persist clamped without a matching
`maxSize`. Collapsed pane children stayed mounted.

Fixes: `PANE_SIZE_MAX_PCT` is both persist clamp and panel `maxSize`; collapsed children
unmount; non-user layout events retry collapse only (not size) so pixel mins cannot loop.

### Iteration 3 — 2026-08-18 — PASS

Reviewers: [Bugbot](c374ddfa-b7fa-48e1-86cf-68b236eaf735) (percentage vs pixel-min loop,
addressed in the collapse-only retry), [implementation review](3897a111-1f9a-4d94-b8b7-be80cec8acc8) **PASS** on all seven dimensions.

| Dimension    | Verdict |
| ------------ | ------- |
| UX           | PASS    |
| Correctness  | PASS    |
| Edge cases   | PASS    |
| Performance  | PASS    |
| Testing      | PASS    |
| Architecture | PASS    |
| Consistency  | PASS    |

## Completion Summary

**Date:** 2026-08-18
**Status:** Complete (PR)

### What was done

1. **Resizable shell** — `WorkspaceLayout` now uses nested horizontal/vertical
   `ResizablePanelGroup`s. Left/right/bottom panes drag, keyboard-resize (arrow keys
   on focused separators), and auto-collapse below the pixel floor. Chevrons live on
   the separators.
2. **Persisted `{ collapsed, sizePct }`** — shared `panelStates.ts` migrates the legacy
   boolean shape, clamps 10–60%, and deep-merges. `settingsStore`, electron-store,
   autosave, and crash restore all normalize. After hydrate, `syncPersistedPane` applies
   sizes with `panel.resize()`.
3. **Density** — `@container` plus `PANE_DENSITY_CLASS` on Service Flow, Song Library,
   and Media Browser (comfortable / compact / icon-only from pane width).
4. **`SplitPane` removed** — shadcn `resizable` is the barrel export.
5. **VRS-011** annotated that the original resizable claim is fulfilled here.

### Divergence from the ticket

- Density uses Tailwind `@container` class strings exported from `paneDensity.ts`
  rather than a JS `ResizeObserver` hook, so layout is CSS-driven.
- Pane persist uses existing settings IPC, not `react-resizable-panels` built-in
  layout persistence.

### Quality gates

- `npm run typecheck` — PASS (0 errors)
- `npm run lint` — PASS (0 warnings)
- `npm test` — PASS (86 suites, 473 tests)
- `npm run build` — PASS
- Playwright `tests/e2e/workspace-viewport.test.ts` — 5 passed, including drag/keyboard
  resize and `resized pane width is restored after relaunch`

### Issues encountered

- shadcn `resizable` v4 exports `Group`/`Separator` and uses `aria-orientation`, not
  the v2/v3 `data-panel-group-direction` classes. Bottom handle CSS had to be rewritten.
- `defaultSize` does not apply after first paint; restore required an imperative
  `resize()` path.
- Non-user `onLayoutChanged` must not re-apply stored percentages, or a 240px min on a
  smaller window fights the saved percent in a loop.
