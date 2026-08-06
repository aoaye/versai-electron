# Project: VersAI Electron — Epics 11 & 12 Stabilization & Enhancement

## Architecture & Code Layout

- **Main Process (`src/main/`)**:
  - `index.ts`: App lifecycle, protocol registration (`local-file`), IPC handler registration.
  - `ipcHandlers.ts`: IPC handlers for DB, files, media, slides, PowerPoint import.
  - `windowManager.ts`: Main window, live window, preview window management.
  - `pptxService.ts`: Dual conversion pipeline (PowerShell Interop script runner + JSZip XML text extractor).
- **Preload (`src/preload/`)**:
  - `index.ts`: Exposes `window.api` IPC channels via Electron `contextBridge`.
- **Database & Services (`src/db/`, `src/media/`)**:
  - `schema.ts`: Drizzle SQLite database table schemas (including `slides` with `category` column and `media` tables).
  - `ffmpegService.ts`: FFmpeg metadata probing and static PNG thumbnail generation via `ffprobe-static` / `ffmpeg-static`.
- **Renderer (`src/renderer/src/`)**:
  - `components/workspace/MediaBrowser.tsx`: Media & slides library grid, drag-and-drop zone, categories, multi-selection, search filter.
  - `components/workspace/SlideDeckEditor.tsx`: Slide editor, reordering, duplication, transition type & speed controls.
  - `components/workspace/MediaPreview.tsx`: Media player with scrub, loop, volume, play/pause.
  - `components/workspace/OutputPreview.tsx`: Live/preview window background & text overlay presentation renderer.
  - `components/workspace/MediaRecoveryModal.tsx`: Missing file recovery and bulk auto-relink modal.
  - `stores/`: Zustand state management (`slideStore.ts`, `mediaStore.ts`, `presentationStore.ts`).
- **Ticket Logs (`docs/tickets/logs/`)**:
  - Record-keeping markdown logs per ticket (`vrs-045-log.md` through `vrs-053-log.md`).

---

## Feature Inventory

| #   | Ticket  | Feature                            | Description                                                                         | Milestone | Source |
| --- | ------- | ---------------------------------- | ----------------------------------------------------------------------------------- | --------- | ------ |
| 1   | VRS-045 | Slides Library Categories          | Add deck category filters (Sermon, Announcement, Notice, Timer)                     | M2        | Survey |
| 2   | VRS-045 | Deck Cloning & Search              | Add deck cloning in store/UI and title search filtering                             | M2        | Survey |
| 3   | VRS-046 | Slide Reorder & Duplicate          | Move Up/Down slide reordering & slide duplication in editor                         | M2        | Survey |
| 4   | VRS-046 | Transition Speed Controls          | Add transition speed duration (ms/s) controls to slide editor                       | M2        | Survey |
| 5   | VRS-047 | Slide Deck Presentation Navigation | Ensure Left/Right arrow keys navigate slides in Live & Preview                      | M2        | Survey |
| 6   | VRS-048 | PowerPoint Import Pipeline         | Dual conversion: PowerShell Interop PNG images + JSZip XML text parsing             | M3        | Survey |
| 7   | VRS-049 | Media Browser Drag-and-Drop        | Direct drag-and-drop file import on Media Browser canvas & multi-file selection     | M1        | Survey |
| 8   | VRS-050 | FFmpeg Metadata & Badges           | Resolution badges, `local-file:///` rendering, automated startup reprocessing       | M1        | Survey |
| 9   | VRS-051 | Media Playback Controls            | Workspace player timeline scrub, play/pause, loop, unmuted autoplay policy fallback | M1        | Survey |
| 10  | VRS-052 | Background Presentation            | Still image and motion video loops as slide & standalone background scenes          | M1        | Survey |
| 11  | VRS-053 | Missing File Recovery              | Missing file detection, warning badges, single-file & bulk folder relinking         | M1        | Survey |
| 12  | Quality | Clean Typecheck & Lint             | 0 TypeScript errors (`npm run typecheck`) & 0 ESLint warnings (`npm run lint`)      | M1, M4    | Survey |
| 13  | Record  | Ticket Logs                        | Update/create ticket logs in `docs/tickets/logs/`                                   | M4        | Survey |

---

## Milestones

| #   | Name                                      | Scope                                                                                                                                          | Dependencies | Status |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------ |
| M1  | Epic 12 (Media Module & Type Fixes)       | Fix MediaBrowser typecheck error, drag-and-drop import, multi-selection, resolution badges, automated reprocessing loop, playback verification | none         | DONE   |
| M2  | Epic 11 (Slides Engine & Presentation)    | Slide categories in DB/store/UI, deck cloning, search filter, transition speed controls, keyboard arrow navigation for Live & Preview          | none         | DONE   |
| M3  | Epic 11 (PowerPoint Dual Import Strategy) | JSZip XML text extraction, PowerShell Interop slide PNG export, `slides:importPptx` IPC endpoint, UI import integration                        | M2           | DONE   |
| M4  | Final Quality, Ticket Logs & Verification | Pass `npm run typecheck` (0 errors), `npm run lint` (0 warnings), `npm test` (100% pass), update `docs/tickets/logs/` ticket logs              | M1, M2, M3   | DONE   |

---

## Interface Contracts

### Media Drag & Drop IPC

- `media:importFromPaths(filePaths: string[]) => Promise<{ success: boolean; importedCount: number; items: MediaItem[] }>`

### PowerPoint Import IPC

- `slides:importPptx(filePath: string) => Promise<{ success: boolean; slideDeckId: string; title: string; slides: SlideItem[] }>`

### Database Schema Updates

- `slides` table: add `category` text column (`'Sermon' | 'Announcement' | 'Notice' | 'Timer' | 'General'`), defaulting to `'General'`.
