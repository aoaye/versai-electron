# VRS-027 — Add Save / Load Services Plan

## Summary of Changes

Implemented a robust save and load system for worship service plans, utilising a timestamped JSON file format to enable historical saves and version safety.

- **Data Models & API Contracts (`types.ts`):**
  - Defined the structural contracts for `ProjectItem`, `ProjectSlide`, and `ProjectData`.
  - Updated IPC project API function signatures (`create`, `open`, and `save`) to enforce these new data schemas.

- **Main Process Filesystem Operations (`ipcHandlers.ts`):**
  - **`project:create`**: Recursively creates the target project directory and saves an initial blank plan using the structure `plan_${timestamp}.json`.
  - **`project:open`**: Scans the directory for `plan_*.json` files. If the directory is blank, it initializes a new plan using the folder name as the project title. If plans exist, it parses their file timestamps, sorts them chronologically, and loads the latest version.
  - **`project:save`**: Saves items and slides data to a newly minted timestamped `plan_${timestamp}.json` inside the project directory, preserving historical revisions while designating the newest file as the active load target.

- **Store Enhancements (`serviceFlowStore.ts`):**
  - Implemented the `clearHistory` action to reset the undo/redo stacks when loading a new project, preventing cross-project history pollution.

- **UI & State Integration (`App.tsx`):**
  - Added an `activeProject` state hook to track metadata for the currently opened project.
  - Created `handleProjectOpenSuccess` to clear undo/redo history, update timeline items, copy slides data into the global registry, and automatically select the first item.
  - Connected `handleSavePlan` to invoke the timestamped save API.
  - Integrated project-open hooks across all app loading vectors: App auto-load on startup, manual folder picker, IPC menu actions, recent projects clicks (Launch Dashboard & Settings Modal), and New Project Dialog.

## Errors Faced and Overcoming Them

- **Toast Type Mismatch:** During type-checking, TypeScript compilation failed due to the use of `'error'` in `toast()` calls which is not part of the allowed `ToastType` (`'success' | 'warning' | 'info' | 'danger'`). Fixed by updating all project-related error toast calls to use the `'danger'` status.

## Notes

- All unit tests (`npm run test:unit`) passed successfully.
- Production build compiles cleanly with zero TypeScript or linter errors.
