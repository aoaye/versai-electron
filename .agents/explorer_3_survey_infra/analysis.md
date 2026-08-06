# VersAI Project Infrastructure & Code Layout Analysis Report

**Date:** 2026-08-04  
**Author:** Subagent `explorer_3_survey_infra`  
**Target:** VersAI Electron Codebase Infrastructure, Directory Structure, Build Systems, Quality Checks, and Ticket Record Keeping

---

## 1. Executive Summary

This report provides a comprehensive survey of the infrastructure, architectural layout, configuration files, quality check pipelines, and ticket log history for the VersAI Electron application. The project is an Electron-based church/presentation app built with React, TypeScript, Vite, Tailwind CSS, Zustand, SQLite (via Drizzle ORM), and FFmpeg.

---

## 2. Build Infrastructure & Configuration Analysis

### 2.1 Package Configuration (`package.json`)

- **Main Entry Point:** `./out/main/index.js`
- **Key NPM Scripts:**
  - `npm run format`: `prettier --write .`
  - `npm run lint`: `eslint --cache .`
  - `npm run typecheck:node`: `tsc --noEmit -p tsconfig.node.json --composite false`
  - `npm run typecheck:web`: `tsc --noEmit -p tsconfig.web.json --composite false`
  - `npm run typecheck`: `npm run typecheck:node && npm run typecheck:web`
  - `npm run start`: `electron-vite preview`
  - `npm run dev`: `electron-vite dev`
  - `npm run build`: `npm run typecheck && electron-vite build`
  - `npm run build:unpack` / `build:win` / `build:mac` / `build:linux`: Platform-specific `electron-builder` targets
  - `npm run test` / `test:unit`: `jest` / `jest tests/unit`
  - `npm run test:e2e`: `playwright test`

- **Key Dependencies:**
  - UI & Drag-and-Drop: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `framer-motion`, `@phosphor-icons/react`, `@firecms/neat`
  - Core Electron & Utilities: `@electron-toolkit/preload`, `@electron-toolkit/utils`, `electron-store`, `electron-updater`
  - Database: `better-sqlite3` (v12.11.1), `drizzle-orm` (v0.45.2)
  - State Management: `zustand` (v5.0.13)
  - Media & Processing: `ffmpeg-static` (v5.3.0), `ffprobe-static` (v3.1.0), `fluent-ffmpeg` (v2.1.3)

### 2.2 TypeScript Configuration

The project uses TypeScript solution mode configured across three files:

1. `tsconfig.json`: Project reference orchestrator listing references `[{ "path": "./tsconfig.node.json" }, { "path": "./tsconfig.web.json" }]`.
2. `tsconfig.node.json`: Configures compiler options for Node/Main process targets (`src/main/`, `src/preload/`, `src/shared/`, `src/db/`, `src/outputs/`, `src/ai/`, `src/media/`).
   - Path Aliases:
     - `@main/*` -> `src/main/*`
     - `@shared/*` -> `src/shared/*`
     - `@db/*` -> `src/db/*`
     - `@outputs/*` -> `src/outputs/*`
     - `@ai/*` -> `src/ai/*`
     - `@media/*` -> `src/media/*`
     - `@assets/*` -> `src/assets/*`
3. `tsconfig.web.json`: Configures compiler options for Renderer (React) targets (`src/renderer/src/**/*`, `src/preload/*.d.ts`, `src/shared/**/*`).
   - Path Aliases:
     - `@renderer/*` -> `src/renderer/src/*`
     - `@shared/*` -> `src/shared/*`
     - `@assets/*` -> `src/assets/*`

### 2.3 ESLint & Formatting Setup

- **Config File:** `eslint.config.mjs` (ES Module Flat Config)
- **Presets & Plugins:**
  - `@electron-toolkit/eslint-config-ts` (TypeScript rules)
  - `eslint-plugin-react` & `eslint-plugin-react-hooks` (React & Hook rules)
  - `eslint-plugin-react-refresh` (Vite Fast Refresh rules)
  - `@electron-toolkit/eslint-config-prettier` (Prettier formatting reconciliation)
- **Ignores:** `**/node_modules`, `**/dist`, `**/out`

### 2.4 Bundler Configuration (`electron.vite.config.ts`)

- Uses `electron-vite` with `@vitejs/plugin-react`.
- Defines resolve aliases for Main, Preload, and Renderer processes matching `tsconfig` paths.
- Configures multi-window HTML entry points in Renderer rollup options: `index.html` (main window) and `splash.html` (splash window).

---

## 3. Directory Structure & Subsystem Architecture

```
c:\Users\aoaye\OneDrive\Desktop\versai-electron\src\
├── ai/                      # AI assistant integration interfaces (index.ts)
├── assets/                  # Shared project static assets
├── db/                      # Database persistence layer
│   ├── migrations/          # Auto-generated Drizzle SQL migrations (0000_... to 0006_...)
│   │   └── meta/            # Drizzle migration journal and snapshots
│   ├── repositories/        # Repository pattern modules
│   │   ├── bibleRepository.ts
│   │   ├── mediaRepository.ts
│   │   ├── scriptureRepository.ts
│   │   ├── serviceRepository.ts
│   │   ├── settingRepository.ts
│   │   ├── slideRepository.ts
│   │   └── songRepository.ts
│   ├── db.ts                # Better-sqlite3 database initialization & Drizzle migrator
│   ├── index.ts             # Re-exporting database helpers
│   └── schema.ts            # Drizzle SQLite schema definitions (13 tables)
├── main/                    # Electron Main process code
│   ├── bibleIO.ts           # XML/USX/OSIS/USFM Bible parser
│   ├── config.ts            # App environment configuration loader
│   ├── index.ts             # Main entry point (app lifecycle, protocol handler, IPC setup)
│   ├── ipcHandlers.ts       # Comprehensive IPC handler registrations (~1520 lines)
│   ├── menu.ts              # Native application menu builder
│   ├── store.ts             # Electron store settings manager
│   ├── updateManager.ts     # Auto-updater lifecycle manager
│   └── windowManager.ts     # Splash and Main BrowserWindow factory & window options
├── media/                   # Media extraction and processing pipeline
│   ├── ffmpegService.ts     # Direct binary execution of ffprobe-static & ffmpeg-static
│   └── index.ts             # Media module exporter
├── outputs/                 # Output window management abstractions
├── preload/                 # Electron Preload script
│   ├── index.d.ts           # Ambient TypeScript type definitions for window.api
│   └── index.ts             # ContextBridge API exposure to Renderer
├── renderer/                # React Renderer process
│   └── src/
│       ├── App.tsx          # Master UI coordinator & layout composition
│       ├── assets/          # CSS stylesheets (base.css, main.css, theme.css) and logos
│       ├── components/
│       │   ├── ui/          # Generic UI primitives (Button, Dropdown, Modal, Panel, etc.)
│       │   └── workspace/   # Domain-specific panels (MediaBrowser, MediaPreview,
│       │                    # SlideDeckEditor, SlideEditor, ServiceFlow, OutputPreview, etc.)
│       ├── hooks/           # Custom React hooks
│       ├── stores/          # Zustand state stores (slideStore, mediaStore, presentationStore,
│       │                    # songStore, bibleStore, scriptureStore, serviceFlowStore, etc.)
│       └── utils/           # Utility functions
└── shared/                  # Code shared between Main, Preload, and Renderer
    ├── config.ts
    ├── env.d.ts
    ├── index.ts
    └── types.ts             # Domain interfaces, IPC contracts, and settings types
```

### 3.1 Database Schema (Drizzle ORM / SQLite)

Location: `src/db/schema.ts`  
Tables defined (13 total):

1. `songs`: ID, title, artist, composer, lyrics, verseArrangement, isFavorite, timestamps.
2. `tags`: ID, name, createdAt.
3. `song_tags`: Join table for songs <-> tags with composite PK.
4. `services`: ID, title, description, serviceDate, timestamps.
5. `service_items`: ID, serviceId, position, itemType (`song` | `slide` | `media`), itemId, notes, timestamps.
6. `slides`: ID, title, content, timestamps.
7. `media_folders`: ID, name, parentId, mediaType (`image` | `video` | `audio` | `background`), timestamps.
8. `media`: ID, title, filePath, mediaType, folderId, thumbnailPath, duration, width, height, loop, preload, timestamps.
9. `settings`: Key-value configuration pair table (`key`, `value`).
10. `recent_items`: ID, itemType, itemId, openedAt.
11. `bible_translations`: ID, name, language, timestamps.
12. `bible_verses`: ID, translationId, bookNumber, bookName, bookAbbreviation, chapter, verse, text, with lookup index.
13. `favorite_scriptures`: ID, bookNumber, bookName, chapter, verseStart, verseEnd, createdAt.

### 3.2 Electron Protocol Infrastructure

- **Custom Scheme:** `local-file`
- **Registration:** In `src/main/index.ts`, `protocol.registerSchemesAsPrivileged` registers `local-file` with `standard`, `bypassCSP`, `secure`, `supportFetchAPI`, `corsEnabled`, and `stream` permissions.
- **Handler:** `protocol.handle('local-file', (request) => net.fetch(fileUrl))` maps `local-file:///` request paths to local `file:///` filesystem URLs.
- **Usage:** All renderer components (`MediaBrowser`, `OutputPreview`, `SlideDeckEditor`, `MediaPreview`) utilize `local-file:///` to load media files, images, and FFmpeg-generated thumbnails cleanly under active CSP and web security policies.

---

## 4. Record-Keeping & Ticket Log Survey (`docs/tickets/logs/`)

### 4.1 Record-Keeping Rules

According to `.agents/rules/record-keeping.md`:

- Every completed ticket must have a summary log written to `docs/tickets/logs/` describing changes, files modified, verification status, and issues/resolutions.

### 4.2 Survey of Epic 11 & Epic 12 Tickets

| Ticket ID   | Title / Feature           | Log File Path                | Status         | Summary / Observations                                                                                                                                              |
| ----------- | ------------------------- | ---------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **VRS-045** | Slides Library            | `vrs-045-log.md`             | Complete       | Built slides library tab in MediaBrowser, SQLite slide repo, `slideStore`.                                                                                          |
| **VRS-046** | Slide Editor              | `vrs-046-log.md`             | Complete       | SlideDeckEditor panel, 5 layout presets, reordering/duplicating, background types.                                                                                  |
| **VRS-047** | Slide Deck Presentation   | `vrs-047-log.md`             | Complete       | Slideshow navigation, deck-level looping, auto-advance timers in presentationStore.                                                                                 |
| **VRS-048** | PowerPoint Import         | `vrs-048-log(Incomplete).md` | **Incomplete** | Initial skeleton implemented, but PPTX layout conversion and slide rendering remain broken.                                                                         |
| **VRS-049** | Media Library Browser     | `vrs-049-log.md`             | Complete       | Folder hierarchy, media category tabs, import/copy to user data directory.                                                                                          |
| **VRS-050** | FFmpeg Metadata Pipeline  | `vrs-050-log(Incomplete).md` | **Incomplete** | FFmpeg static probe/thumbnail generation implemented, but thumbnail display in UI showed broken icon due to missing `local-file:///` protocol handling at the time. |
| **VRS-051** | Video Playback Support    | `vrs-051-log.md`             | Complete       | Registered privileged `local-file:///` protocol, built Live Output HUD controls & workspace `MediaPreview` player.                                                  |
| **VRS-052** | Image & Motion Background | `vrs-052-log.md`             | Complete       | Video/motion loops in slide backgrounds and standalone scenes across editor & preview.                                                                              |
| **VRS-053** | Missing File Recovery     | `vrs-053-log.md`             | Complete       | `media:checkMissing`, single relink modal, and bulk directory auto-search relinking.                                                                                |

---

## 5. Quality Check Verification & Detailed Linter / Typecheck Errors

Commands tested:

1. `npm run typecheck`
   - Executes: `npm run typecheck:node && npm run typecheck:web`
   - Result: **FAILED with Exit Code 1 (4 TypeScript Errors)**.
   - Exact Errors Found:
     ```
     src/renderer/src/components/workspace/MediaBrowser.tsx(118,13): error TS2304: Cannot find name 'checkMissingFiles'.
     src/renderer/src/components/workspace/MediaBrowser.tsx(131,13): error TS2304: Cannot find name 'checkMissingFiles'.
     src/renderer/src/components/workspace/MediaBrowser.tsx(976,17): error TS2304: Cannot find name 'checkMissingFiles'.
     src/renderer/src/components/workspace/MediaBrowser.tsx(980,27): error TS2304: Cannot find name 'checkMissingFiles'.
     ```
   - **Root Cause Analysis:** In `MediaBrowser.tsx` (lines 102-112), `window.api.media.checkMissing()` is invoked directly inside an anonymous `useEffect` callback, but the named helper function `checkMissingFiles` is referenced at lines 118, 131, 976, and 980 without being defined in component scope.

2. `npm run lint`
   - Executes: `eslint --cache .`
   - Result: **Passed with 0 warnings/errors** (Exit code 0).

---

## 6. Recommendations & Actionable Key Insights

1. **Fix `MediaBrowser.tsx` Type Errors (Immediate Blocker)**: Extract `checkMissingFiles` as a `useCallback` or named async function in `MediaBrowser.tsx` that calls `window.api.media.checkMissing()` and updates `missingIds` state so `npm run typecheck` passes cleanly.
2. **VRS-048 (PowerPoint Import)**: Implement dual conversion strategy (PowerShell Interop on Windows for pixel-perfect image rendering + JSZip XML parsing for editable text elements).
3. **VRS-050 (FFmpeg Metadata Pipeline)**: Verify thumbnail display using `local-file:///` protocol in `MediaBrowser.tsx` and provide automated reprocessing for legacy files.
4. **VRS-045 & VRS-046 (Slides Engine Usability)**: Implement category filters (Sermon, Announcement, Notice, Timer) in deck view, deck cloning, slide duplication, and reordering.
