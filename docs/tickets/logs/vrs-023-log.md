# VRS-023 — Add Launch Overlay Modal

## Summary of Changes

Implemented a full-featured **Launch Overlay Modal** that appears on application startup to guide operators into their projection workspace efficiently. The modal provides four clear action paths and respects the user's saved startup preference.

- **Startup Trigger Logic (`App.tsx`):**
  - Updated `initializeApp` to conditionally show the modal based on `startupBehavior`:
    - `'dashboard'` (default): opens the Launch Overlay immediately on startup.
    - `'last-project'`: attempts to auto-load the last project; falls back to the Launch Overlay if no recent projects exist.
    - `'new-project'`: bypasses the Launch Overlay and directly opens the New Project dialog.

- **Launch Overlay Dialog UI (`App.tsx`):**
  - Built a `size="lg"` Dialog with a polished 2-column layout:
    - **Left (3/5 width) — Get Started:** Three interactive action cards with icon+hover effects:
      - **New Service Plan:** Closes the Launch Overlay and opens the Create New Project dialog.
      - **Open Existing Plan:** Invokes directory selection (`handleOpenPlan`) and closes the modal on success.
      - **Continue Blank Workspace:** Dismisses the Launch Overlay to reveal the empty blank workspace.
    - **Right (2/5 width) — Recent Services:** Scrollable list of recent projects; the topmost item carries a pulsing `Last Service` badge. Clicking any entry opens that project and closes the modal.
  - **Footer:** Left-side checkbox labelled "Show this dashboard on startup" which toggles `startupBehavior` between `'dashboard'` and `'last-project'` in settings. Right-side "Continue to Dashboard" dismiss button.

- **Launch Modal Close Integration:**
  - `setIsLaunchModalOpen(false)` is now called on project open across all paths: `handleOpenPlan`, the IPC `open-project` menu action, the New Project creation success handler, and the Settings modal recent project Open button.

## Errors Faced and Overcoming Them

- **CRLF Line Ending Warnings:** After inserting large JSX blocks, Prettier's CRLF-detection flagged the entire project. Resolved by running `npx prettier --write "src/**/*.{ts,tsx}"` to normalise all line endings in one pass.

## Notes

- All unit tests (`npm run test:unit`) passed successfully — 18/18.
- Production build (`npm run build`) compiled successfully with no TypeScript or ESLint errors.
