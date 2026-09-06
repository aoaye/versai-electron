# VRS-327 — Match Dockview workspace chrome to official spaced themes

**Ticket:** VRS-327

## Design Review

**Date:** 2026-09-06
**Verdict:** Proceed — ONE PASS (visual-only Epic 35 follow-up; bounded blast radius)
**Basis:** Explore design brief ([VRS-327 design review brief](3dc31fa2-f770-4bbd-9aa2-4a691e2c13fc))

### Dependency / capability check (done before review)

Installed `dockview-react` / `dockview-core` **8.2.0** already export every spaced theme, so no
upgrade and no hand-rolled theme literal is needed:

```
themeAbyssSpaced { className: 'dockview-theme-abyss-spaced', colorScheme: 'dark', gap: 10,
                   edgeGroupCollapsedSize: 44, dndOverlayMounting: 'absolute',
                   dndPanelOverlay: 'group', dndTabIndicator: 'line',
                   dndOverlayBorder: '2px solid var(--dv-active-sash-color)' }
themeLightSpaced { className: 'dockview-theme-light-spaced', colorScheme: 'light', … same flags }
```

`DockviewTheme` also carries `colorScheme`, which the shipped adapter never set. The stylesheet
ships a `.dockview-spaced` utility (`--dv-spacing-padding: 10px`, `--dv-border-radius: 12px`,
`--dv-tab-border-radius: 8px`, `--dv-tabs-and-actions-container-height: 44px`).

### Blast radius

| Area              | Path                                                                            | Action  |
| ----------------- | ------------------------------------------------------------------------------- | ------- |
| Theme adapter     | `src/renderer/src/workspace/versaiDockviewTheme.ts`                             | Rewrite |
| Theme CSS         | `src/renderer/src/workspace/dockviewTheme.css`                                  | Extend  |
| Dock shell        | `src/renderer/src/workspace/DockviewWorkspace.tsx`                              | Touch   |
| Group actions     | `src/renderer/src/workspace/VersaiDockviewGroupActions.tsx`                     | Add     |
| Collapsed strip   | `workspacePanelActions.ts`, `buildDefaultDockviewLayout.ts`                     | Touch   |
| Pop-out bootstrap | `src/renderer/src/popout_index.tsx`                                             | Touch   |
| Tests             | `tests/unit/versaiDockviewTheme.test.ts`, `versaiDockviewGroupActions.test.tsx` | Add     |

Unchanged: snapshot schema, `applyWorkspaceLayout`, presets, pop-out URL/bounds IPC, panel
registry policy, `VersaiDockviewTab` hide/close policy.

### Duplication check

- No existing `leftHeaderActionsComponent` / `rightHeaderActionsComponent` anywhere — new group
  actions are additive, not a second implementation.
- Maximize / float / pop-out already exist in `workspacePanelActions.ts` and the Workspace menu.
  Group actions **must call those helpers**, not re-derive policy from panel ids.
- Only one Dockview theme mapping exists (`versaiDockviewTheme.ts`); extend it rather than adding
  a light-mode sibling module.
- New icon buttons mirror the existing `versai-dockview-tab__hide` pattern (raw `<button>`,
  phosphor icon, `title` + `aria-label`, `onPointerDown` stopPropagation, `:focus-visible` ring) —
  no new IconButton primitive.

### Interface proposal

- `createVersaiDockviewTheme(isDark: boolean): DockviewTheme` — spreads `themeAbyssSpaced` /
  `themeLightSpaced`, keeps their `gap` / overlay flags, and appends the VersAI token class so
  `className` is `"dockview-theme-<base>-spaced dockview-theme-versai"`.
- `VersaiDockviewGroupActions` (`IDockviewHeaderActionsProps`) — policy-gated maximize/restore and
  pop-out/redock, reusing `maximizeWorkspacePanel` and the panel registry flags.
- `WORKSPACE_COLLAPSED_STRIP_PX` — one shared constant for collapsed group size, ≥ spaced tab
  strip height, replacing the three hard-coded `40` values.

### Key findings that changed the plan

1. **Theme swaps are live, not a remount.** `DockviewReact` mounts once; later prop changes go
   through `updateOptions`, and `theme` is in `PROPERTY_KEYS_DOCKVIEW`. So `useTheme().isDark` can
   drive the theme object without losing layout or bumping `apiEpoch`. A theme toggle may fire one
   debounced layout persist with unchanged structure, which is acceptable.
2. **Pop-out windows would keep a stale theme class.** `popout_index.tsx` syncs the `dark`/`light`
   token class, but the Dockview theme `className` is applied to the pop-out container once when
   the window opens and is not updated by the parent's `updateTheme()`. Without a fix, a pop-out
   opened in dark and toggled to light keeps spaced-dark chrome. This is required for the ticket's
   pop-out acceptance criterion.
3. **The 44px spaced tab strip collides with the 40px collapsed constant.** `applyLiveTranscriptVisibility`
   and `buildDefaultDockviewLayout` collapse panels to `40`, which is now _shorter than the group's
   own header_. Must be reconciled, not left to clip.

### Edge cases

Document panels have no `maximizable` / `popOutEligible` fields → no header actions (matches the
existing context-menu `[]` for non-workspace ids). `live-transcript` is `popOutEligible: false` →
no pop-out icon. Edge/`popout` header locations return null. Maximized state needs a restore
affordance, and Editor Focus drives maximize through the same API. Long titles lose width to the
new icons; overflow dropdown behaviour is unchanged. Removing `singleTabMode` is not persisted in
layout JSON, so no migration and no schema bump.

### Test plan

Unit: spaced dark/light theme composition (gap, overlay flags, `colorScheme`, both class names).
Component: group actions render maximize + pop-out for `service-flow`; hide pop-out for
`live-transcript`; render nothing for document panels and edge locations; restore label when
maximized; redock when already popped out. Regression: existing `dockviewWorkspace`,
`versaiDockviewTab`, `applyWorkspaceLayout`, `paneDensity` suites unchanged. Gates: typecheck,
lint, test.

### Scope decision

Ship theme composition + spaced CSS + group header actions + the two defects the review surfaced
(pop-out theme sync, collapsed strip height). Do **not** adopt `dockview-enterprise`, copy demo
widgets/activity bars, add a generic "add tab" control, or restyle panel interiors.

### Acceptance-criteria note

"Comparable to the dockview.dev demo" is inherently visual and cannot be asserted by CI. It is
verified by screenshot review against the reference images; every other criterion has a code or
test path.

## Implementation

### What shipped

| File                               | Change                                                                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `versaiDockviewTheme.ts`           | `createVersaiDockviewTheme(isDark)` composes `themeAbyssSpaced` / `themeLightSpaced`; adds `versaiDockviewThemeClasses`, `syncDockviewThemeClasses`, `WORKSPACE_COLLAPSED_STRIP_PX` |
| `dockviewTheme.css`                | Spaced surface mapping, transparent separators, drag-over tokens, shared tab-strip icon-button chrome                                                                               |
| `DockviewWorkspace.tsx`            | Reactive `isDark` theme, `singleTabMode` removed, outer host frame removed, `rightHeaderActionsComponent` wired                                                                     |
| `VersaiDockviewGroupActions.tsx`   | New — policy-gated maximize/restore and pop-out/redock                                                                                                                              |
| `workspacePanelActions.ts`         | New `workspaceGroupHeaderActions` policy helper; collapsed height uses the shared constant                                                                                          |
| `buildDefaultDockviewLayout.ts`    | Four `40` literals replaced with `WORKSPACE_COLLAPSED_STRIP_PX`                                                                                                                     |
| `popout_index.tsx`                 | Keeps both Dockview theme classes in sync on bootstrap, theme sync, and container attach                                                                                            |
| `ipc/handlers/workspacePopouts.ts` | Removed the bogus `_event` parameter from three handlers                                                                                                                            |
| `App.tsx`                          | Passes `isDark` to `DockviewWorkspace`                                                                                                                                              |

### Divergences from the ticket plan

- **Radius comes from the upstream spaced contract, not `--radius`.** The plan said to align
  `--dv-border-radius` with VersAI `--radius` (`0.375rem` / 6px). Inheriting the spaced class gives
  12px group / 8px tab radius instead. Clamping to 6px would have lost the visual identity the
  ticket exists to adopt, and would have meant re-declaring ~40 lines of upstream descendant rules
  locally. The spaced class is inherited as-is and only colour is overridden.
- **Tab-strip surface mapping was rebuilt after the first screenshot pass.** The initial mapping
  put the strip on `--background-secondary` and the active tab on `--background-elevated`, which
  made the active pill nearly invisible in dark mode (`#161b22` vs `#11151a`). It now mirrors the
  upstream spaced idiom: the strip shares the group surface and the selected tab is a contrasting
  `--background-tertiary` pill.
- **The active-tab accent bar was repositioned, not removed.** At `left/right: 25%` it rendered as
  an underline of the tab title. It now insets by the tab radius so it spans the pill.
- **Three defects were fixed that the ticket did not anticipate** — see plan steps 7–9.

### Defects found while verifying

1. **Dead CSS selectors (pre-existing).** `dockviewTheme.css` targeted `.tabs-container .tab`.
   Dockview 8.x prefixes every class with `dv-`; `rg -c "\.tabs-container[ .,:{>]"` returns **0**
   matches in `dockview.css` against 51 for `.dv-tabs-container`. Those rules had never applied.
   Also removed two non-existent variables (`--dv-background-color`,
   `--dv-overlay-background-color`) and replaced them with the real
   `--dv-drag-over-background-color` / `--dv-drag-over-border-color` / `--dv-edge-dock-indicator-color`.
2. **Pop-out theme class (see plan step 8).** `getDockviewTheme`
   (`dockview-core.noStyle.js:512-526`) returns the _first_ class matching `dockview-theme-`, and
   `PopoutWindow` applies exactly that one string (`:14065`). `updateTheme` (`:17952`) refreshes only
   the main shell. So a two-class theme name silently dropped the VersAI token class in pop-outs.
3. **Pop-out IPC payloads (pre-existing, see plan step 9).** Proven by instrumentation: before the
   fix the pop-out logged `onThemeSync fired: undefined`; after, `onThemeSync fired: dark`.
4. **Global vs per-group maximize state (self-review, in the new component).** The first cut of
   `VersaiDockviewGroupActions` read `containerApi.hasMaximizedGroup()`, which is true whenever
   _any_ group is maximized. Every other group's control would have been labelled "Restore" and
   clicking it would have un-maximized the unrelated group. `isMaximized()` is per-group
   (`dockview-core.noStyle.js:11197-11200` → `accessor.isMaximizedGroup(this._group)`), so state
   now comes from `api.isMaximized()` and the toggle delegates to `maximizeWorkspacePanel`, which
   acts on the panel's own group.
5. **Dead maximize control outside the grid (self-review).** `maximize()` returns early unless
   `location.type === 'grid'` (`dockview-core.noStyle.js:11194-11196`), so a floating or popped-out
   group would have shown a maximize button that did nothing. Maximize is now gated on the grid
   location, which also means a floating `live-transcript` group renders no actions at all.

### Verification evidence

Gates:

```
npm run typecheck   → 0 errors
npm run lint        → 0 errors, 0 warnings
npm test            → 416 suites passed, 2770 passed / 1 skipped, 0 failed
```

New tests: `tests/unit/versaiDockviewTheme.test.ts` (11), `versaiDockviewGroupActions.test.tsx`
(16), `workspacePopoutHandlers.test.ts` (6). Existing `dockviewWorkspace` and
`workspacePanelActions` suites updated to import `WORKSPACE_COLLAPSED_STRIP_PX` instead of asserting
the literal `40`.

Runtime evidence, captured by launching the built app under Playwright and driving the real theme
control (harness deleted afterwards):

- Dark and light passes both render rounded group cards on a recessed canvas with gutters, a
  contrasting active-tab pill, and two header icons per group. `live-transcript` shows **one** icon
  (no pop-out), confirming registry policy reaches the UI.
- Pop-out theme sync, via the new header pop-out button:

```
light : container="dv-popout-window dockview-theme-versai dv-dockview dockview-theme-light-spaced" root=light canvas=rgb(255,255,255)
dark  : container="dv-popout-window dockview-theme-versai dv-dockview dockview-theme-abyss-spaced" root=dark  canvas=rgb(17,21,26)
light : container="… dockview-theme-light-spaced" root=light canvas=rgb(255,255,255)
```

Both classes are present and the stale spaced class is removed on every flip.

E2E (`tests/e2e/workspace-viewport.test.ts`) — the density risk the design review flagged is clear:

```
✓ 1024x768 has no horizontal overflow
✓ 1920x1080 has no horizontal overflow
✓ shrinking from 1920 to the minimum has no horizontal overflow
✓ workspace layout is restored after relaunch
```

Two tests in that file and one in `multi-document-workspace.test.ts` fail, but they fail
**identically on the `main` baseline** with this branch stashed — a strict-mode selector ambiguity
on the text `Library`, which now matches both the Dockview tab and the Workspace menu item. Not
caused by this ticket; not fixed here.

## Implementation Review — iteration 1

Three independent reviewers ran against the branch diff. None had written the code.

| Reviewer          | Scope                                                  | Verdict                                                          |
| ----------------- | ------------------------------------------------------ | ---------------------------------------------------------------- |
| `security-review` | IPC surface, preload bridge, theme class injection     | **PASS** — no medium/high/critical                               |
| `bugbot`          | Defect-first review of the branch diff                 | 1 medium finding, **already fixed** before the review returned   |
| `generalPurpose`  | UX, Consistency, Architecture, Edge cases, Performance | **CHANGES_REQUIRED** on 4 of 5 dimensions; 8 items, all actioned |

### bugbot — "Global maximize state mislabels groups" (medium)

Reported against `VersaiDockviewGroupActions.tsx:20-43`: `containerApi.hasMaximizedGroup()` is
global, so with one group maximized every other group's control reads "Restore" with
`aria-pressed=true`, and clicking it calls `exitMaximizedGroup()` on the unrelated group.

**Already resolved.** This is the same defect found in self-review and fixed in `466a60f`; bugbot
analysed the first commit `7096543`, where `hasMaximizedGroup()` sat at exactly lines 20/26/38.
`HEAD` reads per-group `api.isMaximized()` and additionally gates maximize to the `grid` location,
which bugbot did not raise. Verified by `rg hasMaximizedGroup` returning only the explanatory
comment in the current file. No further change.

### security-review — PASS, with one item actioned

The verdict was that the handler fix "enables behavior that was always intended and callable via
IPC" and grants no privilege a renderer could not already reach, and that
`syncDockviewThemeClasses` cannot inject class names because only a boolean selects from a fixed
list. Three hygiene items were listed below the reporting threshold.

Two were actioned, because this ticket is what made those payload paths live — before the fix all
three handlers received `undefined`, so renderer-supplied data had never actually reached main:

- `workspacePopout:setPendingBounds` now normalizes at the boundary with the existing
  `normalizePopoutsMeta` (`src/shared/workspacePopoutBounds.ts:146`), dropping entries with a
  missing group id and stripping non-finite bounds before they can reach window placement.
- `workspacePopout:broadcastTheme` now ignores any value outside `dark` / `light` / `system`.

Not actioned, with reasons: IPC sender checks (main and pop-out renderers are the same local trust
level, and the pop-out legitimately needs this API) and `webSecurity: false` on pop-out windows
(pre-existing VRS-195 decision, untouched by this diff and not this ticket's concern).

Four tests were added for the new validation, including that a `NaN` position is stripped rather
than forwarded.

Gates after the hardening: typecheck 0 errors, lint 0 warnings, `npm test` 416 suites /
2776 passed, 0 failed.

### generalPurpose — UX / Consistency / Architecture / Edge cases / Performance

Verdicts: Performance **PASS**; UX, Consistency, Architecture, Edge cases
**CHANGES_REQUIRED** (8 items, 4 behavioural). The reviewer re-ran the gates itself rather
than taking the previous run on trust, and reviewed the working tree because HEAD had
moved after the round-1 commits. All eight items were accepted; nothing was argued down.

The most valuable finding was that a change this log had recorded as a shipped fix was
inert, which is exactly the failure mode `agentic-review.md` §5 exists to catch.

#### 1. `WORKSPACE_COLLAPSED_STRIP_PX` was inert — claim withdrawn

Plan step 7 and defect item 3 claimed collapsed groups clipped the taller 44px spaced tab
strip, fixed by replacing four `40px` literals with a shared 44px constant.

Verified the reviewer's counter-claim two ways before acting:

- Source: `resizeView` clamps to the view minimum
  (`dockview-core/dist/package/main.cjs.js:1025`,
  `size = clamp(size, item.minimumSize, …)`), and group `minimumHeight` prefers explicit
  constraints then the active panel's (`:11241-11247`). `addOnce` passes
  `minimumHeight: def.minHeightPx` for every panel
  (`buildDefaultDockviewLayout.ts:43`), and `applyLiveTranscriptVisibility` sets
  `minimumHeight: 120` two lines before requesting 44.
- Runtime, at the 1024x768 minimum: the collapsed `live-transcript` group measures
  **113.3px**, its tab strip 44px. Not 44, not 40.

So the clip was unreachable, both literals were always inert, and the constant fixed
nothing. Reverted `buildDefaultDockviewLayout.ts` to `main` outright, restored the `40`
in `applyLiveTranscriptVisibility`, deleted the constant and its export, and removed the
three tests that asserted it — including the one asserting `>= 44`, which only ever
tested the constant's own value. Plan step 7 is struck through in the ticket with the
measurement, and the acceptance criterion it introduced is replaced by criteria that are
actually observable.

Left alone deliberately: whether "collapsed" panels should collapse further than their
120px minimum is a real question, but it is pre-existing behaviour and not this ticket's
concern.

#### 2. `isDark` was never reactive (top-priority behavioural item)

`useTheme` read `matchMedia(...).matches` inline during render, and its system-scheme
listener called `applyTheme()`, which only toggled classes on `documentElement` — no
`setState`, so no re-render. Before this ticket `isDark` never reached Dockview, so the
bug was latent; passing it to `DockviewWorkspace` made it visible, leaving the spaced
theme on the previous scheme after an OS switch under **Theme: System**. That is a
criterion this ticket added, so it was not met for the System case.

`systemDark` is now a `useSyncExternalStore` subscription over the media query, and the
class-toggling effect derives from the same `isDark` it returns, so the reported value and
the document classes can no longer disagree. The hook also got shorter: the duplicated
resolve-and-toggle branches collapsed into one `classList.toggle` pair.

Pop-outs had the same gap for a different reason — an OS flip leaves the stored setting
string unchanged, so no theme-sync IPC is sent and `resolveIsDark('system')` is never
re-evaluated. The pop-out now watches its own media query.

To make that testable, the theme logic moved out of the `popout_index.tsx` bootstrap into
`popoutThemeController.ts`. The bootstrap is now 21 lines of wiring, which also settles
the reviewer's smaller note about the never-disconnected `MutationObserver`: the
controller owns a `dispose()`. The observer still runs for the window's lifetime by
choice — disconnecting on first sight of the container would leave a re-created container
unthemed, and the callback is one `getElementById` over direct body children.

#### 3. Editor Focus desynced by the new header control

Editor Focus is `editor-viewer` being maximized plus `editorFocusActiveRef`, which
suppresses **all** layout persistence (`DockviewWorkspace.tsx:179,186`). The new header
Restore button un-maximizes without going through `toggleEditorFocus`, so the flag
survived: persistence stayed off, and the next toggle applied the pre-focus snapshot,
discarding everything the operator had rearranged since. Technically reachable before via
the tab context menu, but this ticket promoted it to a single always-visible click.

`DockviewWorkspace` now reconciles on `containerApi.onDidMaximizedGroupChange`. Clearing
the internal ref alone would have left `App`'s own `editorFocusActive` state stale and the
Workspace menu still offering "Exit Editor Focus", so the reconciliation reports through a
new `onEditorFocusChange` prop wired to `setEditorFocusActive`.

#### 4. Maximize offered where Dockview cannot maximize

The round-1 fix gated maximize on `location === 'grid'` inside the component, which left
policy in two places and fixed only the newest of three surfaces: the tab context menu and
the Workspace menu both still offered a maximize that silently no-ops for floating and
popped-out groups.

The gate now lives in one exported predicate, `canMaximizeWorkspacePanel(panelId,
location)`, used by `resolveWorkspaceTabContextMenuItems`,
`describeWorkspaceTabContextMenu`, `workspaceActivePanelActions`,
`workspaceGroupHeaderActions`, and `maximizeWorkspacePanel`. `maximizeWorkspacePanel`
needed care: the entry gate must not block **exit**, so restoring is handled before the
location check.

#### 5-8. Quality items

- **Hit targets.** 22px was under the WCAG 2.5.8 24x24 minimum, and the ticket's claim of
  parity with `versai-dockview-tab__hide` was wrong — that button sets only `width` and
  stretches to full tab height in an `items-stretch` row. Fixed the claim and the size.
- **One class instead of four comma-selector pairs.** `.versai-dockview-tab__hide` and
  `.versai-dockview-group-action` were listed together in four rule blocks and had already
  drifted (only one had a height). Now one `.versai-dockview-icon-button`, with the floor
  expressed as `min-width` / `min-height: 24px` so the in-tab hide button still stretches
  to tab height while the header buttons settle at exactly 24px — one class, both
  behaviours, no modifier. Added the missing `flex-shrink: 0` to the buttons and their
  container, so a long panel title can no longer squeeze them below the floor.
- **`aria-pressed` dropped.** Combined with a name that changes between "Maximize Agenda"
  and "Restore Agenda", it announced as "Restore Agenda, pressed". Kept the changing name.
- **Redundant reduced-motion block deleted** — `dockview.css:511-517` already ships the
  same rule with `!important`.
- **VRS-195 annotated** with the `wrapHandler` payload fix.

### Verification — iteration 2

Gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test`
**417 suites / 2793 passed**, 1 failed.

The one failure is `tests/unit/shared/lyricEvidenceMatcher.test.ts` asserting a p95
latency budget of 15ms and measuring 17.7ms. It passes 15/15 in isolation, and this branch
touches nothing it imports — a load-sensitive flake under full-suite parallelism, the same
class as the `DisplayTemplateEditor` timeout noted in iteration 1.

New tests (25 across 3 files), all confirmed non-vacuous by reverting the fix and watching
them fail:

| File                                       | Covers                                                                                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useTheme.test.tsx` (4)                    | OS scheme change re-renders with a new `isDark`; document class follows; explicit theme ignores the OS; unmount stops listening. 2 of 4 fail without the fix.                 |
| `popoutThemeController.test.ts` (6)        | Explicit themes; OS flip under `system`; explicit theme ignores the OS; container themed when appended later; stale copied class replaced; `dispose()` stops reaction.        |
| `dockviewWorkspace.test.tsx` (+2)          | Clicking the real header Restore button ends Editor Focus and notifies; working snapshot returns the live layout again afterwards. Both fail without the fix.                 |
| `workspacePanelActions.test.ts` (+5)       | The location gate itself, and that the tab context menu, Workspace menu, and `maximizeWorkspacePanel` all honour it — plus that restoring is never blocked by the entry gate. |
| `versaiDockviewGroupActions.test.tsx` (+2) | Policy helper withholds maximize outside the grid; state is conveyed by name, not `aria-pressed`.                                                                             |

Runtime evidence at the **1024x768** minimum window size — the density claim the reviewer
correctly flagged as unverified, since the cited e2e test only asserts horizontal overflow:

| Measure                                  | Result      |
| ---------------------------------------- | ----------- |
| Vertical overflow                        | **0px**     |
| Horizontal overflow                      | **0px**     |
| Groups shorter than their 44px tab strip | **0** of 6  |
| Smallest group height                    | 113px       |
| Icon buttons below 24x24                 | **0** of 16 |

Screenshots captured in both schemes at that size (`test-results/vrs327-min-1024x768-{light,dark}.png`);
each of the six groups shows its tab strip, its header actions, and readable content. The
dark capture was taken by clicking the header theme control, which also demonstrates the
live theme swap with no reload.
