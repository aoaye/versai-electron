# VRS-027 — Add Save / Load Services Plan

## Summary of Changes

Implemented a robust save and load system for worship service plans, including feedback corrections for saving named/unnamed plans, deduplication, and modal navigation fixes.

- **Data Models & API Contracts (`types.ts`):**
  - Defined the structural contracts for `ProjectItem`, `ProjectSlide`, and `ProjectData`.
  - Updated IPC project API function signatures (`create`, `open`, and `save`) to enforce these new data schemas.
  - Allowed `metadata` to be `null` in `project:save` signature to support unnamed plan saving.

- **Preload API Bridge (`preload/index.ts`):**
  - Exposed `window.api.fs.selectFile` helper.
  - **Fixed critical bug** where the renderer's `save` call only forwarded `metadata` to the IPC handler and omitted `items` and `slidesData`. Corrected it to forward all three parameters: `(metadata, items, slidesData)`.

- **Main Process Filesystem Operations (`ipcHandlers.ts`):**
  - Added `fs:selectFile` IPC handler to open file browser dialogs filtering for `.json` plan files.
  - **`project:create`**: Overwrites/creates the initial project file named exactly after the project name: `${name}.json` inside the directory path.
  - **`project:open`**: Handles both files and directories:
    - Directories: Scans for `.json` files, parses and validates their schemas, and loads the latest modified plan file. If none exist, auto-initializes `${folderName}.json` in that directory.
    - Files: Reads, validates schema, and standardizes metadata path to parent directory.
  - **`project:save`**:
    - Named plans: Overwrites `${name}.json` in `path` directly on every save.
    - Unnamed plans: Triggers a native Save File Dialog proposing a default timestamped filename `plan_dd-mm-yy_hh_MM.json` under the user's `defaultLocation`.

- **Store & Setting Enhancements (`settingsStore.ts` & `serviceFlowStore.ts`):**
  - Added `clearHistory` action to wipe the undo/redo stacks when loading a new project.
  - Deduplicated `recentProjects` list in `settingsStore.ts` by checking project `path` (case-insensitive) instead of ID, avoiding duplication bugs.

- **UI & State Integration (`App.tsx`):**
  - **Fixed Welcome Modal stuck state:** Separated the mount-only startup initialization hook (wrapped in `useRef` guard to run exactly once) from the IPC menu action subscriber. This avoids repeated re-initialization when `activeServiceId` changes.
  - **Unified root container layout:** Conditionally overlays the full-screen branded backdrop with absolute positioning (`absolute inset-0 z-[45]`) on top of the main layout, rendering standard Dialog modals (`z-50`) on top of the backdrop.
  - **Proactive Recent list cleanup:** Automatically removes project entries from the recent projects list if opening them fails (e.g. file moved or deleted).
  - Added "Default Project Location" option to Settings modal and auto-fills project directory path in the "New Project" dialog.

## Errors Faced and Overcoming Them

- **Ternary Unmounting UI:** Unmounting the main workspace when the launch modal was open caused React hook state losses. Resolving this to use absolute overlays kept hook states intact and allowed dialog modals to render correctly.
- **Unused variables & Types:** Cleaned up unused `parseTimestampFromFilename` and catch parameters, and refactored `isValidProjectData` to use strict unknown type-checks instead of `any`.
- **Startup effect loops:** The previous startup effect was bound to `activeServiceId`, which triggered a re-run of `initializeApp` every time a project loaded, resetting the service timeline and locking the user inside the Welcome Modal. Splitting and locking the effect solved it.

## Notes

- All unit tests (`npm run test:unit`) passed successfully.
- Production build compiles cleanly with zero TypeScript or linter errors.
