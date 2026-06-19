# VRS-025 — Service Flow CRUD Actions

## Summary of Changes

Implemented full CRUD (Create, Read, Update, Delete) capability for the **Service Flow** panel including adding items by type, duplicating items, deleting items, inline renaming, moving up/down, adding notes, and bulk clearing.

- **Add by Type (`ServiceFlow.tsx` & `App.tsx`):**
  - Upgraded the `+` button in the Service Flow header into a `Dropdown` menu trigger.
  - Allowed users to add specific types of agenda items: **Worship Song**, **Scripture Reference**, **Presentation Slides**, or **Other Item**.
  - Initialized each added item with its corresponding type-specific default slides in `slidesData`.

- **Item Action Options Dropdown (`ServiceFlow.tsx`):**
  - Replaced the simple delete button with a vertical three-dots options dropdown (`DotsThreeVertical`) displaying on item hover.
  - Packed multiple options inside the menu: Rename, Duplicate, Move Up, Move Down, Edit Notes, and Delete.
  - Position-based item rendering: "Move Up" is hidden for the first item, and "Move Down" is hidden for the last item.

- **Inline Renaming (`ServiceFlow.tsx` & `App.tsx`):**
  - Added double-click activation on the item title to edit the name inline, in addition to selecting "Rename" from the dropdown.
  - Swapped the text span for a styled input field which saves the updated title on blur or pressing `Enter`, and cancels on pressing `Escape`.
  - Added click and mousedown propagation preventions on the input to avoid row selection and drag actions during text editing.

- **Item Notes Indicator & Modal (`ServiceFlow.tsx` & `App.tsx`):**
  - Added support for `notes` inside the `ServiceItem` model.
  - Displayed a small `FileText` notes icon next to the type badge on rows that contain notes.
  - Clicking this icon or selecting "Edit Notes" in the dropdown opens a styled `Dialog` with a textarea for editing the notes.
  - Shows browser native tooltips with the notes content when hovering over the notes icon.

- **Bulk Clear Timeline (`ServiceFlow.tsx` & `App.tsx`):**
  - Added a header options menu containing a **Clear All Items** action.
  - Shows a confirmation `Dialog` warning the user before clearing the timeline.
  - Clear all and other CRUD operations push to history, allowing full restoration via `Ctrl+Z` (Undo).

- **Move Up & Down & Duplicate Operations (`App.tsx`):**
  - Swaps adjacent item positions on Move Up/Move Down.
  - Duplicates items and duplicates their associated slides in `slidesData` using new slide IDs, appending the duplicate item right below the original.
  - Gracefully adjusts the active item pointer when deleting the currently active item.

## Errors Faced and Overcoming Them

- **React useEffect State Cascades:** Attempting to sync parent item title changes with local edit title state via `useEffect` triggered ESLint `react-hooks/set-state-in-effect` errors. Overcame this by removing `useEffect` and instead initializing the local input value directly when edit mode starts (via double-click or the dropdown item callback).
- **Unused Imports:** Fixed typescript errors by removing unused react hooks (`useEffect`) and unused icons (`X`) from imports in `ServiceFlow.tsx`.

## Notes

- All unit tests (`npm run test:unit`) passed successfully.
- Production build compiles cleanly with zero TypeScript or linter errors.
