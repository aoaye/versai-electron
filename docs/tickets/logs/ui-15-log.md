# UI-15 Log — Standardize Dropdown & Popover Chrome & Trim Layout Descriptions

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `fe829374-58f2-4387-ad87-b11ed7726cff`)
- **Blast Radius:**
  - `src/renderer/src/components/ui/Dropdown.tsx` (add `tooltip?: string` on `DropdownItem` so hover tooltips work without rendering multi-line `description` paragraphs)
  - `src/renderer/src/components/ui/shadcn/dropdown-menu.tsx` (align `DropdownMenuSubContent` with `FLOATING_SURFACE_CLASSES`)
  - `src/renderer/src/components/workspace/WorkspaceLayoutsMenu.tsx` (trim verbose preset `description`s into `tooltip`, remove redundant inline `bg-`/`border-` overrides, align trigger to `size="xs"`)
  - `src/renderer/src/components/workspace/WorkspacePanelsMenu.tsx` (remove redundant inline `bg-`/`border-` overrides, align trigger to `size="xs"`)
  - `src/renderer/src/components/workspace/WorkspaceMenu.tsx` (remove redundant inline `bg-`/`border-` overrides, trim layout preset `description`s into `tooltip`)
  - `src/renderer/src/components/workspace/WorkspaceHeader.tsx` (align `Monitor`, `Editor Focus`, `Timer`, and `Service` triggers to `size="xs"` for uniform `h-6` height inside `ToolbarGroup`)
  - `tests/unit/workspaceLayoutsMenu.test.tsx`, `tests/unit/workspacePanelsMenu.test.tsx` (new), `tests/unit/workspaceHeader.test.tsx`
- **Key Decisions:**
  1. Rely on `FLOATING_SURFACE_CLASSES` from `DropdownMenuContent` / `Popover` instead of duplicating `bg-background-elevated border-border-subtle` in `contentClassName`, keeping only width and `z-[110]`.
  2. Add `tooltip?: string` on `DropdownItem` so `WorkspaceLayoutsMenu` and `WorkspaceMenu` show clean single-line preset names while preserving concise hover tooltips.
- **Test Plan:**
  - `tests/unit/workspaceLayoutsMenu.test.tsx`, `tests/unit/workspacePanelsMenu.test.tsx`, `tests/unit/workspaceHeader.test.tsx`, `tests/unit/workspaceMenu.test.tsx`

## Implementation Review

- **Status:** PASS (2026-11-22, Reviewer `b73ea936-8fc6-4250-86d3-e138099e60bb`)
- **All 7 Dimensions:** PASS
  - **UX & Correctness:** `Dropdown.tsx` supports `tooltip?: string` (`title={item.tooltip ?? item.description}`), `DropdownMenuSubContent` uses `FLOATING_SURFACE_CLASSES`, `WorkspaceLayoutsMenu`/`WorkspacePanelsMenu`/`WorkspaceMenu` dropped redundant inline `bg-`/`border-` overrides and moved preset descriptions to hover tooltips, and `WorkspaceHeader` / menu triggers (`Monitor`, `Editor Focus`, `Timer`, `Service`, `Layouts`, `Panels`) align on `size="xs"`.
  - **Edge Cases, Performance, Architecture & Consistency:** Preserved empty `userPresets`, conditional separators, `Popover` `Escape`/outside-click dismissal, `z-[110]` layering, and centralized `FLOATING_SURFACE_CLASSES`.
  - **Testing:** `workspaceLayoutsMenu.test.tsx`, `workspacePanelsMenu.test.tsx`, `workspaceMenu.test.tsx`, `workspaceHeader.test.tsx`, `Popover.test.tsx` (5/5 suites, 15/15 tests passed).

## Completion Summary

- Added `tooltip?: string` to `DropdownItem` in `src/renderer/src/components/ui/Dropdown.tsx` and updated `DropdownMenuSubContent` in `src/renderer/src/components/ui/shadcn/dropdown-menu.tsx` to use `FLOATING_SURFACE_CLASSES`.
- Updated `WorkspaceLayoutsMenu.tsx` and `WorkspaceMenu.tsx` to render clean single-line preset names with hover `tooltip`s instead of multi-line descriptions, and removed redundant inline `bg-background-elevated border-border-subtle` overrides from `WorkspaceLayoutsMenu.tsx`, `WorkspacePanelsMenu.tsx`, and `WorkspaceMenu.tsx`.
- Aligned `Layouts`, `Panels`, `Monitor`, `Editor Focus`, `Timer`, and `Service` triggers to `Button size="xs"` (`h-6`) across `WorkspaceLayoutsMenu.tsx`, `WorkspacePanelsMenu.tsx`, and `WorkspaceHeader.tsx`.
- Extended `tests/unit/workspaceLayoutsMenu.test.tsx` and added `tests/unit/workspacePanelsMenu.test.tsx`.
- **Verification (in `versai-electron-ui`):** `npm run typecheck` (0 errors), `npm run lint` (0 errors; 1 pre-existing warning in `App.tsx:905`), and `npx jest tests/unit/workspaceLayoutsMenu.test.tsx tests/unit/workspacePanelsMenu.test.tsx tests/unit/workspaceMenu.test.tsx tests/unit/workspaceHeader.test.tsx tests/unit/components/Popover.test.tsx` (5/5 suites, 15/15 tests passed).
