# VRS-050 — FFmpeg Metadata Pipeline (Incomplete / Inconclusive)

**Branch:** `vrs-050`
**Epic:** 12
**Status:** Incomplete / Inconclusive — imports are successful, but thumbnails still fail to render in the UI. Left open for future troubleshooting.

---

## What Was Done

### Goal

Enhance the media import pipeline to automatically extract duration, resolution, and thumbnail images from imported media files using FFmpeg. Display thumbnails and duration badges in the Media Browser. Match the Bible-import toast pattern for live progress feedback.

### Packages Installed

| Package                         | Role                                                  |
| ------------------------------- | ----------------------------------------------------- |
| `fluent-ffmpeg`                 | High-level FFmpeg/FFprobe Node.js API                 |
| `ffmpeg-static`                 | Bundled FFmpeg binary (no system install required)    |
| `ffprobe-static`                | Bundled FFprobe binary                                |
| `@types/fluent-ffmpeg` (devDep) | TypeScript types (stub — fluent-ffmpeg ships its own) |

> **Note (Production):** When packaged with electron-builder (vrs-076), `ffmpeg-static` and `ffprobe-static` binaries must be unpacked from the asar archive via `asarUnpack`.

---

### Database Layer

**`src/db/schema.ts`**

- Added four nullable columns to the `media` table:
  - `thumbnailPath text` — path to extracted PNG frame (video/background only)
  - `duration integer` — duration in seconds
  - `width integer` — pixel width
  - `height integer` — pixel height

**`src/db/migrations/0005_steady_mole_man.sql`**

- Auto-generated Drizzle migration for the above schema additions

---

### Media Processing Layer

**`src/media/ffmpegService.ts`**

- Switched from fluent-ffmpeg to direct `execFile` calls to standard static `ffmpeg`/`ffprobe` binaries for absolute reliability and avoiding overhead wrapper library issues.
- `probeFile(filePath)` — directly calls `ffprobe` and parses stream duration, width, height from output JSON.
- `generateThumbnail(videoPath, outputPath, seekSeconds)` — extracts a single frame using `ffmpeg` with output seeking (`-i` before `-ss`) to resolve Windows unspecified pixel format issues, and saves as PNG.
- Seek offset: adjusted to capture the frame at 10% of the video duration instead of the first second.

---

### Repository Layer

**`src/db/repositories/mediaRepository.ts`**

- Extended local `MediaInfo` interface with `thumbnailPath?`, `duration?`, `width?`, `height?`

---

### Shared Types

**`src/shared/types.ts`**

- Added `thumbnailPath?`, `duration?`, `width?`, `height?` to `MediaInfo`
- Added `reprocessMetadata(id)` to `VersaiAPI.media`
- Added `onImportProgress(callback)` event listener to `VersaiAPI.media`

---

### Main Process

**`src/main/ipcHandlers.ts`**

- **`media:importFiles`** — Rewrote to call `processMediaFile` per file after copying; emits `media:importProgress` IPC events at each phase (copying → processing → done → complete) with `{ current, total, fileName, phase, progress }` payload
- **`media:deleteItem`** — Updated to also unlink `thumbnailPath` when deleting media
- **`media:reprocessMetadata`** — Re-runs probe + thumbnail generation for an existing item (e.g. files imported before this ticket)

---

### Preload

**`src/preload/index.ts`**

- Exposed `api.media.reprocessMetadata(id)`
- Exposed `api.media.onImportProgress(callback)` — registers an `ipcRenderer.on` listener and returns an unsubscribe function

---

### Renderer

**`src/renderer/src/stores/mediaStore.ts`**

- `importFiles` now accepts `toastApi: { toast, updateToast }` (matching `bibleStore.installTranslation` pattern)
- Subscribes to `onImportProgress` before calling the IPC import
- Updates a persistent toast (duration=0) live with file name and progress bar through copying → processing → complete states
- Handles cancellation and error cases with appropriate toast types
- Added `reprocessMetadata(id)` action

**`src/renderer/src/components/workspace/MediaBrowser.tsx`**

- `handleImportTrigger` now passes `{ toast, updateToast }` to `importFiles`
- `getMediaThumbnail`: for `video`/`background`, renders `<img src="file:///thumbnailPath">` if available, falls back to icon
- Added `formatDuration(seconds)` helper → `m:ss` format
- Duration badge overlay on video/audio cards (bottom-right, semi-transparent black pill)
- Duration badge also appears in the Recent tab
- Added **Reprocess Metadata** to the media item context menu
- `handleContextAction` extended with `'reprocess'` action
- Switched layout from a single horizontal scroll row to a vertically-scrolling wrapping flex grid (`flex-wrap`)
- Implemented smart dynamic positioning for context menus to prevent menu cutoff at the bottom and sides of the screen (opens upwards when clicked low)

**`src/main/windowManager.ts`**

- Configured `webSecurity: false` in `webPreferences` of the main `BrowserWindow` so the local Vite server (running on `localhost`) is allowed to load local files and thumbnails from the user's local filesystem (`file:///` protocol)

---

## Remaining Issues

- While the metadata extraction, duration badges, and vertical wrapping grid work successfully, and the physical thumbnails are generated and saved onto the disk (`C:\Users\aoaye\AppData\Roaming\versai-electron\media\thumbnails\`), they still fail to render in the UI (showing a broken image placeholder). This requires further investigation of Electron file protocols, sandboxing, or renderer-side path mapping.
