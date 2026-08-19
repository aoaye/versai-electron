# VRS-103 — Adopt primitives across call sites and enforce with lint

**Ticket:** VRS-103
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Verdict:** Split recommended; **full scope retained by product decision**. VRS-100 primitives are already shipped — this ticket is adoption + lint only. Do not reinstall shadcn.

Independent design review found a lint-vs-migration contradiction (forbid under all of
`components/` while Out of scope originally deferred the tail) and noted that scripture
layout pickers in `ScriptureStyleDialog` are card grids, not pill strips. The operator
chose to keep the ticket as written: migrate the measured set **and** the residual
renderer controls so a whole-tree forbid rule can pass in one PR. Settings pill groups
are therefore in scope.

### Blast radius (confirmed)

| Area                                                                                                | Raw controls (approx.) | Notes                                  |
| --------------------------------------------------------------------------------------------------- | ---------------------: | -------------------------------------- |
| Renderer-wide (excl. `ui/`)                                                                         |                   ~200 | buttons + inputs + selects + textareas |
| Measured: MediaBrowser, SlideDeckEditor, ScriptureLibraryBrowser, TitleBar, SongLibraryBrowser, App |                    ~90 | original ticket focus                  |
| Extracted: WorkspaceHeader/Footer, dialogs                                                          |                    ~30 | VRS-095/096 split from App             |
| Settings sections + hub                                                                             |                    ~15 | pill groups + toggles                  |
| Output / media / service / editors                                                                  |                    ~65 | lint tail                              |

No main/preload/IPC changes. Lint: `eslint.config.mjs` `no-restricted-syntax`, exclude
`src/renderer/src/components/ui/**`.

### Duplication check

- Use existing `SegmentedControl` for exclusive pill groups; do not invent a second.
- Import primitives only from `components/ui` barrel.
- TitleBar menus need `Dropdown` extension (shortcuts / structure) or composition of
  existing shadcn dropdown primitives — no third menu system.
- Scripture layout/verse cards stay card/`Button` chrome, not `SegmentedControl`.
- Escape hatch for native `type="range"` / `type="color"` / file inputs only.

### Interface proposal

- Adopt: `Button`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `Dropdown`,
  `Dialog`/`Modal`, `SegmentedControl`.
- Extend `SegmentedControl` with optional `aria-label` (replace hardcoded label).
- Extend `Dropdown` only if TitleBar menus cannot map cleanly; document in this log.
- Lint selectors for JSX `button` / `input` / `select` / `textarea` under
  `src/renderer/src/components/**` and `App.tsx`, excluding `components/ui/**`.
- Escape: `eslint-disable-next-line no-restricted-syntax -- vrs-103: <reason>`.

### Edge cases

- Visual density on toolbars if default Button sizes are wrong — preserve `className`.
- Icon-only controls need `aria-label`.
- Themes: smoke both light and dark.
- Self-hit if lint includes `ui/` wrappers.

### Test plan

- Keep `ui-primitives` / button tests green; extend if SegmentedControl/Dropdown APIs change.
- Spot-test high-risk migrations (search clear, header SegmentedControl, dialogs).
- Keyboard walk of workspace (AC).
- Gates: typecheck, lint, test.

### Too large?

Review said Split. Product retained full scope in one ticket. Proceed with file-by-file
commits where practical; one PR still acceptable if reviewable.

### Preconditions

- VRS-100 Complete (merged PR #37).
- VRS-106 Complete (merged PR #49).

## Implementation notes

### Batch A (WorkspaceHeader / Footer / TitleBar / App)

- Transition + theme → `SegmentedControl` with distinct `aria-label`s.
- TitleBar menus → `Dropdown` (shortcuts, separators, disabled undo/redo); click-open.
- Only remaining raw control in this set: escape-hatched `type="range"` in WorkspaceHeader.

### Batch B (libraries / search / quick access)

- Song/Scripture library browsers, ScriptureViewer, GlobalSearchBar, QuickAccessStrip,
  LeftPanelStack → `Button` / `Input`; zero raw controls left in that set.
- `Input` extended: `forwardRef` + unwrap when no label/error/helper (compact search layouts).

### Batch D (settings / dialogs / output / service)

- Settings exclusive pills → `SegmentedControl` (per-item `disabled` / `data-testid` for MediaSection
  columns). Auto-update → `Switch`.
- Dialogs → `Button` / `Input` / `Select` / `Textarea` / `Checkbox`; ScriptureStyleDialog layout cards
  stay selectable `Button`s.
- OutputConfigModal / OutputManager / OutputPreview / ServiceFlow migrated.
- Escape hatches: color in ScriptureStyleDialog; range in OutputPreview.
- `Dropdown` trigger uses `asChild` when the trigger is already a valid element (avoids nested buttons).

### Remaining raw controls (renderer excl. `ui/`)

Only documented escape-hatched natives: `type="range"` / `type="color"` in WorkspaceHeader,
MediaPreview, MediaBrowser, SlideDeckEditor, ScriptureStyleDialog, OutputPreview, and
AudioSection (VAD sensitivity range, landed on main after VRS-135).

### Batch C (MediaBrowser / editors / media preview)

- MediaBrowser, SlideDeckEditor, MediaPreview, MediaRecoveryModal, SlideEditor, SongEditor,
  SongEditorHelpModal → primitives; deck loop uses `Checkbox`.
- Escape hatches: color (MediaBrowser, SlideDeckEditor×2), range (SlideDeckEditor, MediaPreview).
- Button density preserved via `h-auto min-h-0 [&_svg]:size-[unset]` where toolbars required it.

### Lint rule

`eslint.config.mjs`: `no-restricted-syntax` forbids raw `button` / `input` / `select` / `textarea`
under `App.tsx` and `components/**`, excluding `components/ui/**`. Escape hatch documented in
rule messages.

### Primitive extensions (documented)

- `Button`: `forwardRef` (Dropdown `asChild` triggers).
- `Input`: `forwardRef` + unwrap when no label/error/helper.
- `SegmentedControl`: optional `aria-label`; per-item `disabled` / `data-testid`.
- `Dropdown`: shortcuts, separators, disabled items; `asChild` when trigger is a valid element.

### Verification

- `npm run typecheck` — PASS, 0 errors.
- `npm run lint` — PASS, 0 warnings (raw-control rule active).
- `npm test -- --runInBand` — PASS, 122 suites / 739 tests.

Manual visual check in both themes remains for the PR reviewer.

### Implementation review iteration 1

**Overall: CHANGES_REQUIRED** (Bugbot + 7-dimension). TitleBar File/Edit/View/Help used
`<span>` Dropdown triggers, so menus were not keyboard-tabbable.

### Iteration 2 fix

- TitleBar menu triggers → `Button` (ghost).
- `Dropdown` only `asChild`s native `button` or component triggers; DOM non-buttons (e.g. `span`)
  stay wrapped in a focusable `<button>`.

### Implementation review iteration 2

**Overall: PASS** (Bugbot: no bugs; 7-dimension PASS). Manual visual AC both themes remains for the
human PR reviewer.

### Batch B (library / search / panel stack)

- Migrated raw controls in `SongLibraryBrowser`, `ScriptureLibraryBrowser`, `ScriptureViewer`,
  `GlobalSearchBar`, `QuickAccessStrip`, `LeftPanelStack` → `Button` / `Input`; Dropdown
  menus kept, triggers now use `Button`.
- Extended `Input` with `forwardRef` and unwrap-when-no-chrome so compact search fields keep
  layout and `GlobalSearchBar` can focus via ref.
- Remaining raw counts in batch B files: all **0** (no range/color/file escape hatches needed).

### Batch D (settings / dialogs / output / service)

- Settings pill groups (`AppearanceSection`, `GeneralSection`, `MediaSection`) →
  `SegmentedControl`; General auto-update → `Switch`.
- Extended `SegmentedControl` items with optional `disabled` and `data-testid` (MediaSection
  column pills stay disabled under continuous browse; tests still use `getByTestId`).
- `Dropdown` trigger now uses `asChild` on a valid element (avoids nested buttons when
  callers pass `Button`).
- Outputs/Shortcuts/SettingsHub + dialogs + OutputConfig/Manager/Preview + ServiceFlow →
  `Button` / `Input` / `Select` / `Textarea` / `Checkbox` / `Switch`.
- Escape hatches: `type="color"` in `ScriptureStyleDialog`, `type="range"` in `OutputPreview`.
- Scripture layout/verse (and font/background) cards remain selectable `Button` chrome, not
  `SegmentedControl`.

### Batch C (workspace media / slide / song editors)

- Migrated remaining raw controls in `MediaBrowser`, `SlideDeckEditor`, `MediaPreview`,
  `MediaRecoveryModal`, `SlideEditor`, `SongEditor`, `SongEditorHelpModal` to
  `Button` / `Input` / `Select` / `Textarea` / `Checkbox` from `../ui`.
- Loop deck setting uses `Checkbox` (`onCheckedChange`), not native checkbox.
- Escape hatches (commented `vrs-103:`): native `type="color"` in MediaBrowser (custom BG)
  and SlideDeckEditor (text + background); native `type="range"` in MediaPreview (scrubber)
  and SlideDeckEditor (transition duration).
- No IPC / store / handler logic changes. `npm run typecheck:web` passes.

## Completion

VRS-103 merged as PR #53. Primitive adoption and the raw-control lint rule are on `main`.
Documented escape hatches remain for native `range` / `color` inputs; Epic 23 call-site
migration for this ticket is closed.
