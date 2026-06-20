# VRS-034 — Build Song Library Browser

**Completed:** 2026-06-20  
**Branch:** `vrs-034`

---

## Summary of Changes

### 1. Database Schema & Automatic Seeding

- Added `isFavorite` column (boolean integer mapped) to the `songs` table schema in `src/db/schema.ts`.
- Generated migration `src/db/migrations/0001_spooky_hobgoblin.sql`.
- Added automatic seeding logic inside `initDatabase()` in `src/db/db.ts` to seed 3 mock worship songs ("Amazing Grace", "How Great Thou Art", "Be Thou My Vision") and associated tags ("Hymn", "Classic", "Worship", "Irish") when the `songs` table is empty on startup.

### 2. Repository & IPC Main APIs

- Created repository operations in `src/db/repositories/songRepository.ts`:
  - `toggleSongFavorite(id)`: toggles favorite status.
  - `logSongUsage(songId)`: logs usage in `recentItems`.
  - `getRecentSongs(limit)`: fetches recently presented songs sorted by usage date.
  - `getMostUsedSongs(limit)`: fetches most presented songs sorted by usage count.
- Exposed IPC handlers for the songs module in `src/main/ipcHandlers.ts` (`songs:getAll`, `songs:getById`, `songs:toggleFavorite`, `songs:logRecentUsage`, `songs:getRecent`, `songs:getMostUsed`).
- Declared preload bridging in `src/preload/index.ts` and API types in `src/shared/types.ts`.

### 3. Zustand Store for Song Management

- Created Zustand store `src/renderer/src/stores/songStore.ts` to handle loading, searching (by title, artist, or lyrics), favorite filtering, tag filtering, and sorting (alphabetical, recently used, most popular).

### 4. Layout & Sidebar Refactoring

- Refactored `WorkspaceLayout.tsx` so the left panel extends all the way to the bottom.
- Increased the default Left Panel width from `240px` to `320px` in `WorkspaceLayout.tsx`.
- Moved the `bottom` slot (`MediaBrowser`) to sit only in the right/center columns next to the left panel.
- Created `LeftPanelStack.tsx` utilizing `@dnd-kit` sortables to swap the vertical ordering of the Service Flow and Library Browser panels, and persist this ordering in `localStorage`.
- Updated `ServiceFlow.tsx` header to support custom drag handles.

### 5. Song Library Browser & Integration

- Created `SongLibraryBrowser.tsx` component with tabs, search text box, favorite star filter toggle, tag filter dropdown, and sorting option dropdown.
- **De-cluttered Song List**: Removed visual rendering of tag badges, preview icons, and add-to-flow icons from song rows to keep rows compact and clean. Tags remain indexable for search.
- **Far-Right Favorite Star**: Repositioned the favorite star button on the far-right side of song rows, configured to show on hover (or stay always visible if favorited) to prevent floating.
- **Simple Gray Selected Highlight**: The currently selected library song is highlighted with a simple, clean, lighter shade of gray (`bg-background-secondary`).
- **Tab Header Add to Flow Icon Button**: Added a fixed `+` icon button to the far-right of the library tabs header (with a hover tooltip "Add to Flow"), enabled when any library item is currently selected.
- **Interaction Model**:
  - **Single Click**: Previews the song (displays lyrics in the Slide Editor and sets it on the Preview display pane).
  - **Double Click**: Sends the song straight to live output instantly (updates live slides, live presentation text, and logs usage).
- Updated `App.tsx` layout to render `<LeftPanelStack>`.
- Implemented `handlePreviewLibrarySong` and `handleLiveLibrarySong` callbacks.
- Implemented `handleAddSongToFlow` to parse song lyrics into slides, append the song as a `ServiceItem` to the Service Flow, and log its usage in the database.

### 6. Service Flow Drag Handles

- Repositioned the drag handles (six dots icon) in `ServiceFlow.tsx` sortable items to the right side of the item options dropdown (three dots) with clean horizontal spacing.

---

## Issues Encountered & Resolutions

- **TS Interface Extension conflict in `NeatGradientBg.tsx`:**
  - Defining `OptimizedNeatGradient` extending `NeatGradient` triggered error TS2430 because `_isVisible` is private in the base class.
  - _Resolution:_ Removed `extends NeatGradient` from the interface definition, casting via `as unknown as OptimizedNeatGradient` where needed to bypass compiler checks safely.
- **Unused variable eslint compile warning in `SongLibraryBrowser.tsx`:**
  - Destructuring `songs` from `useSongStore` but not directly reading it triggered error TS6133.
  - _Resolution:_ Removed `songs` from the destructuring list.
- **Unexpected `any` linter error in `LeftPanelStack.tsx`:**
  - Declaring props as `Record<string, any>` violated linter rules.
  - _Resolution:_ Changed the type to `Record<string, unknown>`.
- **Extra parenthesis syntax compile error in `WorkspaceLayout.tsx`:**
  - A stray parenthesis remained after refactoring layout JSX.
  - _Resolution:_ Removed the extra closing parenthesis.

---

## Verification Results

- **TypeScript Compiler Check:** Success with no warnings or errors (`npm run typecheck`).
- **Unit Tests:** All 47 tests passed successfully, including new `songStore.test.ts` (`npm run test:unit`).
- **Linter Check:** Passed cleanly with 0 errors (`npm run lint`).
