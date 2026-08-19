# VRS-100 — Adopt shadcn/ui as the primitive foundation

**Ticket:** VRS-100
**Epic:** 23 — Foundation Refactor + Layout
**Status:** Complete
**Opened:** 2026-08-18

## Design Review

**Date:** 2026-08-18
**Tree:** `vrs-100` from `main` at `6422f46` (post VRS-099)
**Verdict:** **Proceed**

### Blast radius

- `components.json`, `src/renderer/src/lib/utils.ts` — shadcn init
- `theme.css`, `tailwind.config.js` — shadcn CSS variable layer + animate plugin
- `package.json` — Radix, cva, clsx, tailwind-merge, tailwindcss-animate (no lucide-react)
- `src/renderer/src/components/ui/` — lowercase shadcn primitives + wrapper updates for Button, Input, Modal, Tabs, Toast, Dropdown; new Select, Textarea, Checkbox, Switch, Badge, Card, SegmentedControl
- `MediaBrowser.tsx` — bespoke folder modal → Dialog
- `jest.config.js` — `@renderer` alias for component tests
- Panel, Toolbar, WorkspaceLayout, VirtualList, PanelErrorBoundary, SplitPane — **unchanged**

### Interface proposal

- shadcn primitives at `@renderer/components/ui/{button,input,dialog,...}.tsx`
- Public API unchanged on `Button`, `Input`, `Modal`/`Dialog`, `Tabs`, `Toast`, `Dropdown` via wrappers
- `SegmentedControl` wraps `@radix-ui/react-toggle-group` styled as pill group
- Barrel `components/ui/index.ts` exports all

### Edge cases

- Electron renderer path aliases (`@renderer/*`) must resolve in Vite and Jest
- Toast provider API (`useToast`, persistent toasts, progress) preserved
- Modal `footer={null}` and `headerExtra` props preserved on Dialog wrapper

**Proceed.**

## Completion Summary

**Date:** 2026-08-18
**Status:** Complete (pending implementation review)

### What was done

1. **Phosphor icon migration** — Replaced all `lucide-react` imports in shadcn primitives (`checkbox`, `dialog`, `dropdown-menu`, `select`, `toast`) with `@phosphor-icons/react` equivalents (`X`, `Check`, `CaretDown`, `CaretUp`, `CaretRight`, `Circle`).

2. **Wrapper rewrites** — Updated PascalCase wrappers to compose shadcn/Radix primitives while preserving public APIs:
   - `Button.tsx` → maps `primary/secondary/ai/ghost/danger` variants and keeps `isLoading`, `leftIcon`, `rightIcon`
   - `Input.tsx` → wraps shadcn input with `label`, `error`, `helperText`
   - `Modal.tsx` → Radix Dialog with focus trap, escape dismiss; `Dialog` alias preserved
   - `Tabs.tsx` → Radix Tabs with `underline|pill` variants
   - `Dropdown.tsx` → Radix DropdownMenu
   - `Toast.tsx` → Radix Toast for rendering; `ToastProvider`/`useToast` API unchanged

3. **New primitives** — Added `SegmentedControl.tsx` wrapping `toggle-group`; exported `Select`, `Textarea`, `Checkbox`, `Switch`, `Badge`, `Card`, `Label` from barrel.

4. **MediaBrowser** — Replaced bespoke folder rename/create modal (lines ~1606–1644) with `Modal` + `Input` + `Button`.

5. **Jest** — Added `'^@/(.*)$': '<rootDir>/src/renderer/src/$1'` moduleNameMapper.

6. **Tests** — Expanded `button.test.tsx`; added `ui-primitives.test.tsx` covering Button disabled/aria, Input label, Dialog escape/focus, Checkbox keyboard, Switch aria, SegmentedControl keyboard.

### Divergence from plan

- **shadcn subfolder:** Lowercase shadcn files moved to `src/renderer/src/components/ui/shadcn/` to avoid TypeScript case-collision with PascalCase wrappers (`Button.tsx` vs `button.tsx`) on Linux. Wrappers import from `./shadcn/*`. `components.json` `ui` alias updated accordingly.

### Quality gates

- `npm run typecheck` — **PASS** (0 errors)
- `npm run lint` — **PASS** (0 errors, 0 warnings)
- `npm test` — **PASS** (83 suites, 451 tests)
- `npm run build` — **PASS**
- Runtime smoke: fixed a React maximum-update-depth loop in `App.tsx` caused by a
  Zustand selector returning a fresh object each render for timer settings; verified
  the dev renderer no longer reports the `<App>` infinite update error after HMR.

### Unchanged (per scope)

`Panel`, `Toolbar`, `WorkspaceLayout`, `VirtualList`, `PanelErrorBoundary`, `SplitPane` — no modifications.

## Completion

VRS-100 merged as PR #37. shadcn/ui is the primitive foundation; call-site adoption and the
raw-control lint rule are owned by VRS-103.
