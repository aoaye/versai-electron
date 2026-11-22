# UI-17 Log — Dockview Tab Weight, Collapsed Sliver Fix, Central Resize Guardrails & Output Drawer Polish

## Design Review

- **Status:** Approved (2026-11-22, Reviewer `8c44599a-c1e9-4f12-83e7-d6644b994726`)
- **Blast Radius:**
  - `src/renderer/src/workspace/dockviewTheme.css` — bump tab font-weight (`700`) and fix `[data-collapsed='true']` group background/header height (`100%`, `border-bottom: none`) to eliminate the 8px white sliver under collapsed Dockview headers.
  - `src/shared/workspacePanels.ts` — raise `editor-viewer` `minHeightPx` (`200` -> `260`).
  - `src/renderer/src/workspace/applyWorkspaceLayout.ts` — re-enforce `def.minWidthPx` / `def.minHeightPx` on non-collapsed panels after `api.fromJSON(...)` so persisted layouts respect updated guardrails.
  - `src/renderer/src/components/workspace/MediaPreview.tsx` — flex-shrink layout (`min-h-0`, `overflow-hidden`), `object-contain` video scaling within available height, and `shrink-0` pinned transport bar.
  - `src/renderer/src/components/workspace/OutputManager.tsx` — raise `text-[8px]` labels to `text-2xs`, remove redundant `'Show routing'` / `'Hide'` text, and add `aria-expanded` + `aria-controls="output-routing-drawer"`.
- **Key Decisions:**
  1. Keep `COLLAPSED_WORKSPACE_PANEL_HEIGHT_PX = 40` in `workspacePanelActions.ts` and fix the collapsed sliver cleanly in `dockviewTheme.css` (`background-color: var(--background-secondary)` + `height: 100%` on `> .dv-tabs-and-actions-container`).
  2. Re-apply `WORKSPACE_PANEL_DEFINITIONS` constraints after `api.fromJSON()` in `applyWorkspaceLayout.ts` so existing persisted user layouts don't retain the old `200px` floor.
  3. Preserve screen-reader state on the Outputs drawer toggle via `aria-expanded` and `aria-controls` after removing `'Show routing'` / `'Hide'`.
- **Test Plan:**
  - `tests/unit/dockviewWorkspace.test.tsx`
  - `tests/unit/components/MediaPreview.contentType.test.tsx`
  - `tests/unit/components/OutputManager.test.tsx`

## Implementation Review

- **Verdict:** PASS (2026-11-22, Independent Reviewer `accd63ea-d552-4290-9d1b-b2433213cc51`)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS)
- **Verification:**
  - `npm run typecheck` — passed (0 errors)
  - `npx eslint` on all 7 touched TS/TSX files — passed (0 errors, 0 warnings)
  - `npx jest tests/unit/dockviewWorkspace.test.tsx tests/unit/components/MediaPreview.contentType.test.tsx tests/unit/components/OutputManager.test.tsx tests/unit/components/OutputPreview.test.tsx` — 4/4 suites, 23/23 tests passed

## Completion Summary

- Updated `src/renderer/src/workspace/dockviewTheme.css` to bump Dockview tab labels to `font-weight: 700` and make `[data-collapsed='true']` groups use `background-color: var(--background-secondary)` with `height: 100%` on `> .dv-tabs-and-actions-container`, eliminating the 8px white sliver under collapsed headers.
- Raised `editor-viewer` `minHeightPx` from `200` to `260` in `src/shared/workspacePanels.ts` and re-applied non-collapsed panel constraints in `src/renderer/src/workspace/applyWorkspaceLayout.ts` after `api.fromJSON(...)` so persisted layouts inherit the guardrail.
- Updated `src/renderer/src/components/workspace/MediaPreview.tsx` with `min-h-0 overflow-hidden` flex scaling, `object-contain` video rendering, `min-w-0 truncate` title handling, and a pinned `shrink-0` transport bar (`media-preview-transport`).
- Polished `src/renderer/src/components/workspace/OutputManager.tsx` by raising `text-[8px]` labels to `text-2xs`, removing redundant `"Show routing"` / `"Hide"` labels, and adding `aria-expanded` + `aria-controls="output-routing-drawer"`.
- Added/updated tests in `tests/unit/dockviewWorkspace.test.tsx`, `tests/unit/components/MediaPreview.contentType.test.tsx`, and `tests/unit/components/OutputManager.test.tsx`.
