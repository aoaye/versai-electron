# UI-22 Log — Standardize Plug-and-Play UI Component Suite & Variant System (Foundation)

## Design Review

- **Status:** Approved (2026-11-21, Reviewer `4f2e1539-1300-4875-afa3-3f125ac15bca`)
- **Blast Radius:**
  - **Tokens:** `src/renderer/src/assets/theme.css`, `tailwind.config.js`
  - **Existing UI Primitives:** `src/renderer/src/components/ui/index.ts`, `Button.tsx`, `shadcn/button.tsx`, `Input.tsx`, `shadcn/input.tsx`, `shadcn/select.tsx`, `shadcn/switch.tsx`, `Dropdown.tsx`, `shadcn/dropdown-menu.tsx`, `Popover.tsx`, `SegmentedControl.tsx`, `shadcn/badge.tsx`
  - **New UI Primitives & Docs:** `floatingSurface.ts`, `SearchInput.tsx`, `Banner.tsx`, `ToolbarGroup.tsx`, `SplitButton.tsx`, `InfoTooltip.tsx`, `docs/ui-primitives.md`
- **Key Findings & Decisions:**
  1. Extract shared `FLOATING_SURFACE_CLASSES` in `floatingSurface.ts` (`rounded-md border border-border-subtle bg-background-elevated text-text-primary shadow-md`) so `SelectContent`, `DropdownMenuContent`/`Dropdown`, and `Popover` share identical floating chrome.
  2. Soften/remove heavy shadows (`shadow-sm` / `shadow-lg` / `shadow`) on `Button`, `Input`, `SelectTrigger`, `Switch`, and `Badge`.
  3. Add light/dark accessible CSS variables (`--banner-{info,warning,danger,success}-{bg,border,fg}`) in `theme.css` + `tailwind.config.js` so `Banner` warning amber meets WCAG AA contrast in light mode.
  4. Keep all existing props (`SegmentedControl`, `SelectTrigger`, `Dropdown`, `Popover`, `Button`, `Input`, `Switch`, `Badge`) 100% backwards-compatible while adding standardized sizes/variants (`SearchInput`, `SplitButton`, `ToolbarGroup`, `InfoTooltip`, `SegmentedControl` `iconOnly` & content-fit default, `Button` `warning` & `icon`).
  5. Implement `InfoTooltip` with native React/ARIA (`role="tooltip"`, `aria-describedby`, hover/focus-visible + `Escape`/blur dismissal) since `@radix-ui/react-tooltip` is not installed.
- **Test Plan:**
  - Existing: `tests/unit/button.test.tsx`, `tests/unit/ui-primitives.test.tsx`, `tests/unit/components/Popover.test.tsx`
  - New/Extended: `SearchInput.test.tsx`, `Banner.test.tsx`, `SplitButton.test.tsx`, `InfoTooltip.test.tsx`, `ToolbarGroup.test.tsx`, plus extended assertions in `button.test.tsx` and `ui-primitives.test.tsx`.

## Implementation Review

- **Status:** PASS (2026-11-21, Reviewer `7f04254e-613d-49ff-be96-c43db49f14bf`)
- **All 7 Dimensions:** PASS
  - **UX & Correctness:** Light/dark `--banner-*-{bg,border,fg}` tokens provide AA+ contrast; `FLOATING_SURFACE_CLASSES` unifies `SelectContent`, `DropdownMenuContent`, `Popover`, and `InfoTooltip`; heavy drop-shadows softened/removed across `Button`, `Input`, `SelectTrigger`, `Switch`, and `Badge`.
  - **Edge Cases, Performance, Architecture & Consistency:** Verified conditional child filtering in `ToolbarGroup`, focus return in `SearchInput`, `disabled || isLoading` in `SplitButton`, scoped listeners in `InfoTooltip`, and backwards compatibility across all existing callers.
  - **Testing:** Verified 8/8 primitive suites (26/26 tests) + 4/4 caller regression suites (17/17 tests).

## Completion Summary

- Added accessible light/dark `--banner-info/warning/danger/success-{bg,border,fg}` tokens in `src/renderer/src/assets/theme.css` and `tailwind.config.js`.
- Created `floatingSurface.ts` (`FLOATING_SURFACE_CLASSES`) and unified `SelectContent`, `DropdownMenuContent`, `Dropdown`, `Popover`, and `InfoTooltip` floating chrome.
- Softened/removed heavy drop shadows on `Button`/`shadcn/button.tsx` (also adding `warning` variant & `icon` size), `shadcn/input.tsx`, `SelectTrigger` (also adding `size`: `xs`/`sm`/`md`), `Switch`, and `Badge` (also adding semantic variants & `xs`/`sm` sizes).
- Extended `SegmentedControl` with `size`, content-fit `fullWidth` (default `false`), `iconOnly`, and item `icon`/`title`.
- Created and exported `SearchInput`, `Banner`, `ToolbarGroup` (+ `ToolbarGroupDivider`), `SplitButton`, and `InfoTooltip` from `src/renderer/src/components/ui/index.ts`, and documented the system in `docs/ui-primitives.md`.
- **Verification:** `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in untouched `App.tsx:904`), 8/8 UI primitive Jest suites (26/26 tests passed), and 4/4 caller regression suites (`workspaceHeader.test.tsx`, `serviceReviewWorkspace.test.tsx`, `ArchiveWorkspace.test.tsx`, `OutputPreview.test.tsx` — 17/17 tests passed).
