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
