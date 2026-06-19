# VRS-031 — Transition System and Custom Multi-Tiered Toolbar

## Summary of Changes

Implemented a Live Display Slide Transition System (VRS-031) supporting Cut, Fade, and Dissolve transitions with operator duration controls. Refactored the crowded application header toolbar by introducing a custom frameless window titlebar containing OBS-style menus, quick-access icon shortcuts, and window controls.

### 1. Frameless Window Custom Titlebar

- Modified `windowManager.ts` to configure the main window as frameless (`frame: false`, `titleBarStyle: 'hidden'`).
- Registered Electron IPC handlers for window control operations: minimizing (`window:minimize`), toggling maximization (`window:maximize`), checking maximized state (`window:isMaximized`), and closing the app (`window:close`).
- Exposed the new window APIs to the preload script.
- Created the custom `TitleBar.tsx` React component with custom window drag-and-click regions. Integrated standard dropdown menus (`File`, `Edit`, `View`, `Help`), quick icon shortcuts (`New Plan`, `Open Plan`, `Save Plan`, `Undo`, `Redo`), and custom title / window controls.
- Configured TitleBar colors and stacking context:
  - Replaced hardcoded hex colors (`bg-[#0c0c0e]`, `bg-[#121214]`) with dynamic Tailwind theme classes (`bg-background-secondary`, `bg-background-elevated`) so it automatically adapts to light and dark themes.
  - Increased z-index properties (`z-[100]` for header, `z-[90]` for backdrop, `z-[110]` for dropdown menus) to ensure that the TitleBar menu options overlay correctly over all other layout elements.
- Positioned `<TitleBar>` at the absolute top of the main `App.tsx` layout.

### 2. Main Action Toolbar Refactoring

- Cleaned up the main header actions toolbar (`App.tsx`) by removing duplicate file planning and history buttons.
- Simplified the left side to display only the dynamic Save Status badge.
- Added transition configuration selectors directly in this action toolbar:
  - Transition type selector (segmented-control buttons for `Cut` | `Fade` | `Dissolve`).
  - Duration range slider (range `100ms` - `2000ms`, step `50ms`) with numerical indicator.
- Destructured and synced transition states (`defaultTransition` and `defaultTransitionDuration`) using the `useSettingsStore` store, persisting changes to local settings.

### 3. Live Display Slide Transitions

- Wrapped the Live Display text overlay in `OutputPreview.tsx` with `<AnimatePresence>` and `<motion.span>` from `framer-motion`.
- Implemented transitions based on selection:
  - **Fade**: Fades the exiting slide text out completely before fading in the new text (`mode="wait"`).
  - **Dissolve (Crossfade)**: Fades the exiting slide text out while fading the new text in simultaneously (`mode="sync"`). Positioned the animating slide text absolutely inside the display container to prevent layout jumping.
  - **Cut**: Transitions slide text instantly (using `0`s duration).

---

## Technical Considerations & Issue Resolutions

- **Jest Module Loading Error (ENOENT on `icon.png?asset`):**
  - The Jest environment failed to resolve Vite's custom asset query suffixes (`?asset`) when loading `src/main/windowManager.ts`.
    _Resolution:_ Added a mock file stub `tests/mocks/fileMock.js` and updated the `moduleNameMapper` configuration in `jest.config.js` to map `\.png\?asset$` imports to the mock stub.

---

## Verification Results

- **TypeScript Compiler Check:** Passed successfully with no errors or warnings (`npm run typecheck`).
- **Linter Check:** Passed successfully with 0 errors (`npm run lint`).
- **Unit Tests:** Passed all 18 test cases across all modules (`npm run test:unit`).
- **Production Build:** Successfully built and packaged the production application (`npm run build`).
