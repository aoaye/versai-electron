# UI-11 Log — Default New Project Save Directory to User Documents/VersAI

## Design Review

- **Status:** Approved (2026-11-17)
- **Root Cause Identified:**
  - `NewProjectDialog` (`App.tsx:293`) initializes `newProjectPath` to `''`, forcing users to click `Browse...` on every new project.
  - `handleNewProjectNameChange` (`App.tsx:1448-1462`) also has a broken `defaultLocation` path-appending branch that diverges from `project:create` (`src/main/ipc/handlers/project.ts:130-132`).
- **Blast Radius:** `src/main/ipc/handlers/project.ts` (`resolveDefaultProjectDirectory`, `project:getDefaultDirectory`), `src/shared/ipc/versaiApi.ts`, `src/preload/index.ts`, `src/renderer/src/App.tsx`.

## Implementation + Security Review

- **Verdict:** **PASS** (2026-11-17)
- **Dimensions:** UX (PASS), Correctness (PASS), Edge cases (PASS), Performance (PASS), Testing (PASS), Architecture (PASS), Consistency (PASS), Security / IPC Surface (PASS).
- **Quality Gates:**
  - `npm run typecheck`: PASS (0 errors)
  - `npm run lint`: PASS (0 errors, 0 warnings)
  - `npx jest tests/unit/newProjectDialog.test.tsx tests/unit/projectDefaultDirectory.test.ts tests/unit/ipcHandlers.test.ts`: PASS (3 suites, 10 tests)

## Completion Summary

1. **Main IPC & Resolver (`src/main/ipc/handlers/project.ts`):** Added `resolveDefaultProjectDirectory` and registered `project:getDefaultDirectory` (preferring trimmed `defaultLocation`, falling back to `<Documents>/VersAI`, then `<userData>/VersAI`).
2. **Preload & Shared Types (`src/shared/ipc/versaiApi.ts`, `src/preload/index.ts`):** Exposed `window.api.project.getDefaultDirectory()`.
3. **Renderer (`src/renderer/src/App.tsx`):** Added `useEffect` on `isNewProjectModalOpen` to pre-populate `newProjectPath` without overwriting a user-browsed path, and simplified `handleNewProjectNameChange` so typing/clearing the project name no longer mutates `newProjectPath`.
4. **Tests:** Added `tests/unit/projectDefaultDirectory.test.ts` and a pre-populated directory test in `tests/unit/newProjectDialog.test.tsx`.
