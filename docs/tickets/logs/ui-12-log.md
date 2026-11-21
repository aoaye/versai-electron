# UI-12 Log — Standardize TitleBar Chrome, Spacing & Hover States

## Design Review

- **Status:** Approved (2026-11-21, Reviewer `e641a1b2-d500-4e93-a466-a84a095d4ae6`)
- **Blast Radius:**
  - `src/renderer/src/components/workspace/TitleBar.tsx` (left menus, quick actions, center plan title, right window controls)
  - `src/renderer/src/App.tsx` (imports shared `TITLE_BAR_MENU_TRIGGER_CLASS` for `<WorkspaceMenu />`)
  - `tests/unit/titleBar.test.tsx` (new), `tests/unit/workspaceMenu.test.tsx` (existing regression check)
- **Key Findings & Decisions:**
  1. **Root cause of invisible hover states:** `<header>` uses `bg-background-secondary`, while `menuTriggerClassName`, `Minimize`, and `Maximize` used `hover:bg-background-secondary` (same token). Switching all non-destructive TitleBar controls to `hover:bg-accent hover:text-text-primary` (`--background-tertiary`) provides clear hover contrast in both light and dark themes; `Close` keeps `hover:bg-[#e81123] hover:text-white`.
  2. **Deduplication:** Export `TITLE_BAR_MENU_TRIGGER_CLASS` from `TitleBar.tsx` and import it in `App.tsx` for `<WorkspaceMenu />`, removing the duplicated inline class string.
  3. **Typography & Sizing:** Standardize menus and active plan title onto `text-xs` (`0.75rem / 1rem`), replacing `text-[11px]` and `text-[10px]`. Standardize quick-action icon buttons to `h-6 w-6 p-0 [&_svg]:size-3.5` with uniform `gap-3xs`, and window controls to `w-10 h-full [&_svg]:size-3.5`.
  4. **Narrow-window overlap fix:** Replace `absolute inset-0` center title positioning with a 3-zone flex layout (`left shrink-0`, `center flex-1 min-w-0` with `WebkitAppRegion: 'drag'` + `truncate`, `right shrink-0`) so the plan title never collides with menus or quick actions.
- **Test Plan:**
  - `tests/unit/titleBar.test.tsx` (new) + `tests/unit/workspaceMenu.test.tsx`

## Implementation Review

### Iteration 1 — `CHANGES_REQUIRED` (2026-11-21, Reviewer `f9bbbb7b-5731-44f1-ba48-bcacd198a6ed`)

- **Finding:** Edits to `TitleBar.tsx`, `App.tsx`, and `ui-12.md` were absent from the working tree when Iteration 1 ran.
- **Fix:** Re-applied all `UI-12` changes to `TitleBar.tsx`, `App.tsx`, and `ui-12.md`, and verified `typecheck`, `eslint`, and Jest.

### Iteration 2 — `PASS` (2026-11-21, Reviewer `a2092918-1def-46cd-a9b2-99b48f83c2fb`)

- **All 7 Dimensions:** PASS
  - **UX & Correctness:** `TITLE_BAR_MENU_TRIGGER_CLASS`, `TITLE_BAR_ACTION_BUTTON_CLASS`, and `TITLE_BAR_WINDOW_CONTROL_CLASS` unify `text-xs`, hit targets (`h-6 w-6` / `w-10 h-full`), spacing (`gap-3xs`), and hover contrast (`hover:bg-accent hover:text-text-primary`, destructive `hover:bg-[#e81123]` on Close).
  - **Edge Cases, Performance, Architecture & Consistency:** 3-zone flex layout (`flex-1 min-w-0` + `truncate`) prevents narrow-window title overlap; `App.tsx` imports `TITLE_BAR_MENU_TRIGGER_CLASS` from `TitleBar.tsx`.
  - **Testing:** `tests/unit/titleBar.test.tsx` and `tests/unit/workspaceMenu.test.tsx` pass (2/2 suites, 3/3 tests).

## Completion Summary

- Exported `TITLE_BAR_MENU_TRIGGER_CLASS` and added `TITLE_BAR_ACTION_BUTTON_CLASS` / `TITLE_BAR_WINDOW_CONTROL_CLASS` in `src/renderer/src/components/workspace/TitleBar.tsx`, standardizing `text-xs`, `h-6 w-6` quick-action hit targets, `gap-3xs` spacing, `[&_svg]:size-3.5` icons, and `hover:bg-accent` hover states on menus, quick actions, `Minimize`, and `Maximize`/`Restore`.
- Replaced the `absolute inset-0` center title overlay in `TitleBar.tsx` with a 3-zone flex layout (`shrink-0` / `flex-1 min-w-0 truncate` / `shrink-0`) preserving `-webkit-app-region: drag` / `no-drag`.
- Updated `src/renderer/src/App.tsx` to import `TITLE_BAR_MENU_TRIGGER_CLASS` for `<WorkspaceMenu />`.
- Added `tests/unit/titleBar.test.tsx`.
- **Verification:** `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in untouched `App.tsx:904`), and `npx jest tests/unit/titleBar.test.tsx tests/unit/workspaceMenu.test.tsx` (2/2 suites, 3/3 tests passed).
