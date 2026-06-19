# VRS-028 — Service Templates

## Summary of Changes

Implemented a reusable Service Templates system supporting standard presets and custom user layouts.

### 1. Backend & Data Integration

- **Types:** Added `TemplateItemSpec` and `ServiceTemplate` models to `src/shared/types.ts`.
- **Project Creation API:** Extended `window.api.project.create` signature to accept initial items and slide structures.
- **IPC Handlers:** Updated `project:create` handler in `src/main/ipcHandlers.ts` to populate folders/files with template data on project initialization.

### 2. Frontend Settings & State

- **Settings Store:** Expanded `settingsStore.ts` to manage custom templates state.
- **Service Flow:** Added option dropdown buttons for applying and saving templates.

### 3. Modals and Layout Controls (`src/renderer/src/App.tsx`)

- **Preset Templates Definition:** Configured standard layouts: "Blank" (rendered first), "Full Church Service", "Worship Session", "Sermon/Teaching", "Media/Announcement".
- **Initial Template Selection:** Added a template selection selector to the New Project modal.
- **Active Workspace Application:** Built an "Apply Service Template" modal with warning dialogs to clean slides and timeline items.
- **Custom Templates Extraction:** Added a "Save Layout as Template" dialog mapping active timeline configurations.
- **Templates Management:** Integrated a custom templates deletion component inside the settings panel.

---

## Technical Considerations & Issue Resolutions

- **Immutability Lint Warnings:** Wrapping template state mutation procedures in `useCallback` hooks satisfied custom linter rules restricting outside-component variable modifications.
- **Icon Dependency Handling:** Added missing imports (`Trash` icon) from `@phosphor-icons/react` in `App.tsx`.

---

## Verification Results

- **TypeScript Compiler Check:** Successful compilation without warnings.
- **Linter Check:** Passed linting checks (0 errors).
- **Unit Tests:** All 18 tests passed.
- **Production Build:** Successfully compiled and built with Electron-Vite.
