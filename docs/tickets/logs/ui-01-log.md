# UI-01 Log — Standardize Typography Scale, UI Component Primitives & Bundled Fonts

## Design Review

- **Status:** Approved with Scope & Dependency Notes (2026-11-18, Reviewer `925b68af-96bb-4367-ae61-984eba099c9b`)
- **Root Cause Identified:**
  1. **CSP Font Error:** `src/renderer/src/assets/theme.css:1` imports `https://fonts.googleapis.com/css2?family=Outfit...&family=Playfair+Display...`, which is blocked by CSP (`src/renderer/index.html` omits `font-src 'self' data:;`), breaking `Outfit` and `Playfair Display` in `AppearanceSection` and `domTextMeasurer`.
  2. **Ad-Hoc Type Scale & Controls:** `tailwind.config.js` starts `fontSize` at `xs` (`12px`) and `shadcn/button.tsx` starts at `sm` (`h-8`), leading to 1,010+ ad-hoc `text-[...px]` overrides and custom button/popover wrappers (`WorkspaceHeader.tsx` Countdown Timer, `ServiceReviewWorkspace.tsx`, `ArchiveWorkspace.tsx`, `SettingsHub.tsx`).
- **Blast Radius:**
  - `package.json`, `package-lock.json` (`@fontsource/outfit`, `@fontsource/playfair-display` if `npm install` succeeds, or local `.woff2` under `src/renderer/src/assets/fonts/`)
  - `src/renderer/index.html`, `src/renderer/stage.html`, `src/renderer/src/assets/theme.css`, `tailwind.config.js`
  - `src/renderer/src/components/ui/` (`Button.tsx`, `shadcn/button.tsx`, `Input.tsx`, `shadcn/input.tsx`, `Popover.tsx`, `Dropdown.tsx`, `SegmentedControl.tsx`, `index.ts`)
  - `src/renderer/src/components/workspace/WorkspaceHeader.tsx`
  - `src/renderer/src/components/serviceReview/ServiceReviewWorkspace.tsx`
  - `src/renderer/src/components/archive/ArchiveWorkspace.tsx`
  - `src/renderer/src/components/settings/SettingsHub.tsx`
  - `src/renderer/src/components/settings/sections/SettingsSectionChrome.tsx`
  - `src/renderer/src/components/settings/sections/AppearanceSection.tsx`
- **Test Plan:**
  - `npm run typecheck`, `npm run lint`, `npm run build`
  - `tests/unit/utils/outputBrandingFonts.test.ts`, `tests/unit/outputBranding.test.ts`, `tests/unit/workspaceHeader.test.tsx`, `tests/unit/components/serviceReviewWorkspace.test.tsx`, `tests/unit/components/ArchiveWorkspace.test.tsx`, plus new `Popover` / `Button` / `Input` unit assertions.

## Implementation Review

- **Status:** PASS (2026-11-18, Independent Reviewer `039025d2-8650-4659-aa71-a2de2a7e1833`)
- **Dimension Verdicts:**
  - **UX:** PASS — Added `2xs` (`0.625rem` / `0.875rem`) scale step in `tailwind.config.js`, standardized `Button size="xs"` & `Input inputSize="xs"`, replaced the custom Countdown Timer dropdown in `WorkspaceHeader` with `Popover`, and bundled `@fontsource/outfit` + `@fontsource/playfair-display` locally.
  - **Correctness:** PASS — Zero `text-[\d+px]` or raw `<button>`/`<select>` remain across `WorkspaceHeader.tsx`, `ServiceReviewWorkspace.tsx`, `ArchiveWorkspace.tsx`, `SettingsHub.tsx`, `SettingsSectionChrome.tsx`, and `AppearanceSection.tsx` (only the documented native `<input type="range">` in `WorkspaceHeader.tsx:358`).
  - **Edge cases:** PASS — `Popover` attaches document `mousedown`/`keydown` listeners only when `isOpen` is `true`, ignores inside clicks, and `Input` avoids extra wrapper `<div>` when no label/error/helperText is provided.
  - **Performance:** PASS — Scoped listeners and local `.woff2`/`.woff` font assets eliminate external network requests.
  - **Testing:** PASS — Added `tests/unit/components/Popover.test.tsx` and countdown timer Escape test in `tests/unit/workspaceHeader.test.tsx`.
  - **Architecture:** PASS — Shared primitives under `src/renderer/src/components/ui/` exported via `index.ts`.
  - **Consistency:** PASS — Uniform `2xs`/`xs` scale and shared primitives across all 4 target surfaces.

## Completion Summary

- Installed `@fontsource/outfit` and `@fontsource/playfair-display` locally, replaced the Google Fonts `@import` in `src/renderer/src/assets/theme.css` with local `@fontsource` imports, and added `font-src 'self' data:;` to `src/renderer/index.html` and `src/renderer/stage.html`.
- Added `'2xs': ['0.625rem', '0.875rem']` to `tailwind.config.js`, `size="xs"` to `Button`/`shadcn/button`, `inputSize?: 'xs' | 'sm' | 'md'` to `Input`, and created `src/renderer/src/components/ui/Popover.tsx` (exported from `index.ts`).
- Replaced arbitrary `text-[9px]`/`text-[10px]`/`text-[11px]` classes and ad-hoc button/popover controls across `Dropdown.tsx`, `SegmentedControl.tsx`, `SettingsSectionChrome.tsx`, `AppearanceSection.tsx`, `SettingsHub.tsx`, `ServiceReviewWorkspace.tsx`, `ArchiveWorkspace.tsx`, and `WorkspaceHeader.tsx`.
- **Verification:** `npm run typecheck` (0 errors), `npx eslint` on all 15 touched `UI-01` files (0 errors, 0 warnings), `npm run build` (0 errors, local `.woff2`/`.woff` assets bundled), `tests/unit/components/Popover.test.tsx` (1/1 passed), and targeted Jest suites (`Popover.test.tsx`, `workspaceHeader.test.tsx`, `serviceReviewWorkspace.test.tsx`, `ArchiveWorkspace.test.tsx`, `outputBrandingFonts.test.ts`, `outputBranding.test.ts` — 6/6 suites, 23/23 tests passed). Full `npm test` and UI tour `artifacts/ui-tour/manifest.json` regeneration were not run in this pass.
