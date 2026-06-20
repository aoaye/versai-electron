# VRS-039 Walkthrough — Add Song Import / Export

We have successfully implemented song import/export capabilities, relocated the global search bar, added contextual New/Import tabs in the header center, and integrated ChordPro, OpenSong, and OpenLyrics parser formats.

---

## What was Accomplished

### 1. Filesystem IPC Updates

- Added `fs:selectFiles` to handle selecting multiple files via `dialog.showOpenDialog` (supporting bulk actions).
- Added `fs:selectSavePath` to handle selecting a file save path via `dialog.showSaveDialog` (supporting individual exports).
- Exposed both methods in `src/preload/index.ts` and updated type declarations in `src/shared/types.ts`.

### 2. Multi-Format Song Parser & Serializer Utility

- Created `src/renderer/src/utils/songIO.ts` with support for:
  - **JSON:** Single song object or arrays of song objects (bulk import). Now supports fallback keys (`text`, `content`, `body`, `chords`, `lyric`) and arrangement/tags keys for robust external format compatibility.
  - **Flat Text:** Extracts headers (`Title:`, `Artist:`, `Composer:`, `Tags:`, `Arrangement:`) and falls back to the filename as title.
  - **ChordPro:** Strips inline chord tags (e.g. `[C]`) and maps block directives (`{soc}`, `{sov}`, etc.).
  - **OpenSong XML:** Extracts XML metadata, skips lines starting with `.`, and strips leading spaces.
  - **OpenLyrics XML:** Parses XML title, authors, themes, and verses, cleaning formatting and mapping section labels.
  - **Serialization:** Serializes songs to TXT and JSON for individual exports.

### 3. UI Layout & Search Bar Relocation

- **Header Search Bar:** Moved the global search bar to the left, beside the Plan Saved status badge, keeping it compact.
- **Header Center Tabs:** Added contextual **New Song** and **Import Song** tabs in the center of the header when the "Songs" tab is active. Styled the container with a distinct, semi-transparent purple border/tint (`.bg-contextual-tabs`) and set the active tab color to `--action-accent` to visually denote its contextual/temporary nature.
- **Import Flow:** Clicking **Import Song** prompts the user for a file, parses it, pre-fills all data inside the `SongEditor` in "New Song" mode, and switches the pane to the editor tab. This allows previewing and editing the song before committing it.
- **Settings Bulk Options:** Added a **Song Library Data** section in settings with buttons to import multiple files in the background or export the entire song database as a JSON array. Included clear formatting documentation detailing expected JSON fields.
- **Row-level Export:** Added an `Export Song` option in the song list row options dropdown to export individual songs as JSON or TXT.

---

## Issues Encountered & Resolution

- **DOMParser inside Node Environment:** During testing under Jest (which runs in a `'node'` environment rather than `'jsdom'`), the native browser `DOMParser` is not defined. We resolved this by mock-implementing `DOMParser`, `getElementsByTagName`, `getAttribute`, `.textContent`, and `.innerHTML` using RegExp matches in the test setup file, allowing parser verification in unit tests without introducing heavy dependencies like jsdom.
- **Unused Import:** A compiler warning was triggered by importing `DownloadSimple` at the top of `App.tsx` without reading it. We resolved this by cleaning up the icon imports in `App.tsx`.
- **JSON Format Strictness:** Initial imports of JSON files from external sources failed to load lyrics if the property name wasn't exactly `lyrics`. We resolved this by adding automatic fallbacks for `text`, `content`, `body`, `chords`, and `lyric`.
- **Redundant Linebreaks with Editor Tags:** Adding section markers via the caret command palette created double newlines in existing songs. We resolved this by checking if the next character block in the textarea already begins with a newline, conditionally appending a linebreak only when necessary.
