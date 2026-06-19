# VRS-027 — Add Save / Load Services Plan

## Summary of Changes

Implemented a robust save and load system for worship service plans, utilising a timestamped JSON file format to enable historical saves and version safety.

- **Data Models & API Contracts (`types.ts`):**
  - Defined the structural contracts for `ProjectItem`, `ProjectSlide`, and `ProjectData`.
  - Updated IPC project API function signatures (`create`, `open`, and `save`) to enforce these new data schemas.
  - Added `defaultLocation` to the `AppSettings` interface, and added `selectFile` to the `VersaiAPI.fs` interface.

- **Preload API Bridge (`preload/index.ts`):**
  - Exposed `window.api.fs.selectFile` helper.
  - **Fixed critical bug** where the renderer's `save` call only forwarded `metadata` to the IPC handler and omitted `items` and `slidesData`. Corrected it to forward all three parameters: `(metadata, items, slidesData)`.

- **Main Process Filesystem Operations (`ipcHandlers.ts`):**
  - Added `fs:selectFile` IPC handler to open file browser dialogs filtering for `.json` plan files.
  - Helper functions `formatFilename` and `parseTimestampFromFilename` introduced to structure names as `plan_dd-mm-yy_hh_MM.json`.
  - **`project:create`**: Recursively creates the target directory and saves the initial blank plan.
  - **`project:open`**: Can receive either a file path or directory path. When a `.json` file is selected, it validates the structure to prevent invalid files from polluting recent projects. If a directory is received, it scans for `plan_*.json` files following the structured date-timestamp pattern, sorts chronologically, and loads the latest.
  - **`project:save`**: Saves items and slides data to a newly minted timestamped `plan_dd-mm-yy_hh_MM.json` inside the project directory, preserving historical revisions while designating the newest file as the active load target.

- **Store & Setting Enhancements (`settingsStore.ts` & `serviceFlowStore.ts`):**
  - Added `clearHistory` action to wipe the undo/redo stacks when loading a new project, preventing cross-project history pollution.
  - Added `defaultLocation` state in settings to persist the preferred directory.

- **UI & State Integration (`App.tsx`):**
  - Added `activeProject` state hook to track metadata for the currently opened project.
  - Created `handleProjectOpenSuccess` to clear undo/redo history, update timeline items, copy slides data into the global registry, and reset the unsaved changes state.
  - Integrated project-open hooks across all app loading vectors using file browser selection rather than folder selection.
  - Removed mock `serviceItems` loading on startup; app now launches with a clean, blank workspace timeline.
  - Removed confusing "Continue Blank Workspace" and "Continue to Dashboard" buttons in the Launch Overlay to force clean project instantiation.
  - Added "Default Project Location" option to the Settings modal and implemented auto-filling the directory path in the "New Project" dialog as the user types the project name.
  - Added a visible "No Active Plan" warning banner at the top of the main workspace and updated top-bar title and save status badges to reflect whether a project is currently active.

## Errors Faced and Overcoming Them

- **Preload Argument Stripping:** Initially, files saved had empty agenda items and slides. Debugging revealed that `preload/index.ts` only forwarded the first argument of `window.api.project.save()` to the main process, dropping items and slides. Adding the missing parameters to the preload signature solved the persistence issues.
- **Unused variables & Types:** Cleaned up unused `serviceItems` variables. Standardised regex skipped match destructuring `const [, dd, mm, yy, hh, MM] = match` to satisfy `@typescript-eslint/no-unused-vars`.

## Notes

- All unit tests (`npm run test:unit`) passed successfully.
- Production build compiles cleanly with zero TypeScript or linter errors.
