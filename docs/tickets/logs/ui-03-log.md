# UI-03 Log — Reposition Live Toasts Above WorkspaceFooter & Consolidate Interrupted-Service Prompts

## Design Review

- **Status:** Approved (2026-11-17)
- **Root Cause Identified:**
  - `src/renderer/src/components/ui/shadcn/toast.tsx:17` sets `sm:bottom-0 sm:right-0` on `ToastViewport`, while `src/renderer/src/components/ui/Toast.tsx:138` passes unprefixed `bottom-[60px] right-lg`. `tailwind-merge` does not override `sm:` classes with unprefixed utilities, so on viewports `>= 640px` toasts pin to `bottom-0 right-0` directly over `WorkspaceFooter` (`Clear`, `Logo`, `Blackout`).
  - `src/renderer/src/boot/useAppBoot.ts:148-155` sets `serviceFallbackNotice` AND fires a duplicate `toast(...)`.
  - `src/renderer/src/components/workspace/WorkspaceHeader.tsx` renders `End Service`, `Discard`, and `Review` as flat `variant="ghost"` links and omits action buttons from the `service-fallback-notice` banner.
- **Blast Radius:** `Toast.tsx`, `useAppBoot.ts`, `WorkspaceHeader.tsx` (no prop/hook signature changes).

## Implementation Review

- **Verdict:** **PASS** (2026-11-17)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS on all `UI-03` files (0 errors, 0 warnings)
  - `npx jest tests/unit/components/Toast.test.tsx tests/unit/workspaceHeader.test.tsx tests/unit/boot/useAppBoot.test.tsx`: PASS (3 suites, 11 tests)

## Completion Summary

1. **Toast Positioning (`Toast.tsx`):** Updated `ToastViewport` to `fixed bottom-14 sm:bottom-14 right-4 sm:right-4 top-auto left-auto max-w-[calc(100vw-2rem)] sm:max-w-sm w-full p-0 pointer-events-none` so `sm:bottom-0 sm:right-0` from `shadcn/toast.tsx` is overridden and toasts always clear `WorkspaceFooter` (`Clear`, `Logo`, `Blackout`).
2. **Interrupted-Service Deduplication (`useAppBoot.ts`):** Removed the duplicate `toast(...)` call when `openRun.status === 'INTERRUPTED'`.
3. **Banner & Header Action Affordances (`WorkspaceHeader.tsx`):** Added styled `secondary` pill action buttons (`End Service`, `Discard`, and conditional `Review`) to `service-fallback-notice` when `serviceRunStatus === 'INTERRUPTED'`, and upgraded the header `End Service` / `Discard` buttons from flat `ghost` links to `secondary` pill buttons.
4. **Tests:** Added `tests/unit/components/Toast.test.tsx` and banner action tests in `tests/unit/workspaceHeader.test.tsx`.
