# VRS-040 Walkthrough — Build Bible Module Loader

We have successfully implemented a local Bible translation installation and management system. It supports installing translations from five formats (Zefania XML, OpenSong XML, OSIS XML, USX XML, and USFM) in the background with progress reporting, persisting them to an SQLite database with cascade deletes, and displaying them in the settings panel.

---

## What was Accomplished

### 1. Database Schema & Migrations

- Added `bibleTranslations` and `bibleVerses` tables to `src/db/schema.ts`.
- Created a unique composite index `lookupIdx` on `(translationId, bookCode, chapter, verse)` for fast lookups.
- Configured a cascading foreign key delete on `bibleVerses.translationId` to ensure uninstalls clean up all dependent records cleanly.
- Generated Drizzle migration `0002_heavy_stellaris.sql`.

### 2. Multi-Format Bible IO Parser

- Created `src/main/bibleIO.ts` supporting standard Bible formats:
  - **OpenSong XML:** Parses book name and numbers, chapter/verse nodes, and extracts metadata.
  - **Zefania XML:** Parses structure using flexible XML tag parsing.
  - **OSIS XML:** Extracts scriptures using book, chapter, and verse XML attributes.
  - **USX XML:** Parses XML representation of USFM.
  - **USFM:** Employs optimized tag matching (e.g. `\id`, `\c`, `\v`) to extract verses.
- Built a highly optimized regex-based stream-like parser to keep the main thread unblocked during large file parses.

### 3. Bible Repository & Background Installer

- Created `src/db/repositories/bibleRepository.ts` featuring `installBibleTranslationAsync`.
- Designed an asynchronous, chunked database insertion routine (inserting in blocks of 400–500 verses with `setImmediate` yields) to keep the app responsive.
- Integrated active progress notification callbacks to track background installation percentages.

### 4. IPC and Preload Bridge

- Exposed `bible:install`, `bible:getInstalled`, `bible:uninstall`, and `bible:onInstallProgress` IPC channels.
- Registered secure handlers in `src/main/ipcHandlers.ts` and declared preload typescript types in `src/shared/types.ts`.

### 5. Repositioned Toast & Frontend Store

- Repositioned the Toast notification viewport viewport to `bottom-[60px]` in `src/renderer/src/components/ui/Toast.tsx` so notifications don't overlap the logo, blackout, and clear footer controls.
- Added linear progress bar visual support for persistent tasks inside `Toast.tsx`.
- Developed the Zustand state store `src/renderer/src/stores/bibleStore.ts` to manage active background installations and hook into toast alerts.
- Integrated Bible Translations management (showing language, install date, delete buttons, and format upload helper) into the Settings pane of `src/renderer/src/App.tsx`.

---

## Issues Encountered & Resolution

- **TypeScript Explicit Any Errors:** The typescript linter flagged several explicit `any` usages in the IPC types and store callbacks. Resolved by importing precise `ToastType` and `ToastItem` interfaces from the UI component library and declaring `BibleTranslationInfo` for the IPC data type instead of `any[]`.
- **Background Blocking:** Parsing massive multi-megabyte XML files blocks Electron's main process when done synchronously. Resolved by designing regex-based lightweight parsers that read the files sequentially and batching SQLite insertions in chunk sizes of 400–500 rows, yielding execution time back to the event loop.
- **Progress Toast Race Condition on Fast Installs:** If a Bible file was small enough to install almost instantly, the main process sent progress/completed events synchronously before the renderer resolved `install()` and registered its local listener, leaving the toast stuck at 0% or empty. Resolved by pre-generating the `taskId` on the renderer, spawning the toast, and registering the progress listener _prior_ to triggering the `install(taskId)` IPC call. Also implemented auto-dismiss updates on cancellation and errors.
