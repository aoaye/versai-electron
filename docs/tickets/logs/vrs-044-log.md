# VRS-044 — Add Scripture to Agenda / Present Now Log

## Summary of Changes

We implemented a right-click context menu in the left-hand `ScriptureLibraryBrowser` component (for Keyword Search results, Favorites list, and Recents/History list). This provides direct shortcuts to preview, queue, or project scriptures immediately, streamlining live workflows.

### Key Modifications

- **Scripture Library Browser:**
  - Updated props in [ScriptureLibraryBrowser.tsx](file:///c:/Users/aoaye/OneDrive/Desktop/versai-electron/src/renderer/src/components/workspace/ScriptureLibraryBrowser.tsx) to destructure `onPreviewScripture` and `onAddScriptureToFlow`.
  - Imported necessary store hooks (`usePresentationStore`, `useSettingsStore`, `useOutputStore`, `useServiceFlowStore`, `useMediaStore`) and icons (`Plus`, `Play`).
  - Added a state variable `contextMenu` to track open state and screen coordinates.
  - Attached a custom `onContextMenu` right-click event listener to items in:
    - **Keyword Search Results**
    - **Favorites**
    - **Recents/History**
  - Implemented `handleContextAction` supporting:
    - **Preview Passage:** Instantly loads the target scripture into the lookup grids and switches tabs.
    - **Add to Service Flow:** Asynchronously fetches the full passage text from the SQLite database via `window.api.bible.getVersesByRange`, formats the slides matching current layout preferences, and calls `onAddScriptureToFlow`.
    - **Present Live:** Asynchronously fetches the verses, formats them, loads the slides preview state, sets the live display text, and triggers `goLive()` directly to show them on the output.
  - Rendered a floating absolute context menu containing the action buttons.

## Verification & Testing

- Verified TypeScript type soundness using `npm run typecheck`.
- Ran unit tests with `npm run test:unit`, passing all 91 tests.
- Checked styles and code consistency rules with `npm run lint`, formatting and fixing warning issues.

## Issues and Resolutions

- **Issue:** No issues occurred. State-based portals and mouse listeners were verified to clean up correctly and not leak event handlers.
