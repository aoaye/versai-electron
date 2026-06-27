# VRS-050 — FFmpeg Metadata Pipeline (Complete)

**Branch:** `vrs-050`
**Epic:** 12
**Status:** Complete — committed, branch open pending merge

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

**`src/media/ffmpegService.ts`** _(new file)_

- `probeFile(filePath)` — wraps `ffprobe` in a Promise, returns `{ duration, width, height }` or null on failure
- `generateThumbnail(videoPath, outputPath, seekSeconds=1)` — extracts a single frame at 1s using `ffmpeg`, saves as PNG
- `processMediaFile(filePath, mediaType, thumbnailDir, thumbnailId)` — orchestrates probe + thumbnail:
  - `video` / `background`: probe + thumbnail generation
  - `image`: probe for resolution (no thumbnail — image itself is the preview)
  - `audio`: probe for duration only
  - All operations degrade gracefully — import continues even if FFmpeg fails

Used `createRequire(import.meta.url)` to safely `require()` the static binary paths in an ESM/ESNext TypeScript context.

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
- **`media:reprocessMetadata`** _(new)_ — Re-runs probe + thumbnail generation for an existing item (e.g. files imported before this ticket)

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

## Issues Encountered

- **TS parse error on JSDoc glob patterns**: A `/**` comment block containing `**/node_modules/**` caused TypeScript to error with `TS1005: ';' expected`. Fixed by converting the JSDoc block to plain `//` comments.
- **`require()` in ESNext context**: `const x = require('ffmpeg-static')` caused `TS1005` since the tsconfig uses `moduleResolution: bundler`/`ESNext`. Fixed using `createRequire(import.meta.url)` from the Node `module` built-in.
- **Electron Web Security File Protocol Block**: By default, Chromium blocks rendering local files via `file:///` protocols from web origins. Fixed by setting `webSecurity: false` in `webPreferences`.
- **fluent-ffmpeg Windows Pipeline Failure**: Higher-level `.output().run()` pipelines failed to write frames properly on Windows. Replaced with direct `execFile` calling the static `ffmpeg` binary with `-ss`, `-i`, `-vframes 1`, `-y` arguments.
- **Seek Offset Preference**: Adjusted thumbnail seek offset to generate frames 10% into the video rather than a static 1-second offset.

---

## Verification

- `npm run typecheck` → ✅ 0 errors
- `npm run lint` → ✅ 0 warnings
- **Manual test recommended:**
  1. Open Media Browser → Videos or Loops tab
  2. Click Import File, select an MP4 — observe the progress toast updating through "Copying" → "Processing" → success
  3. Verify thumbnail image appears in the card with a duration badge (e.g. `0:45`) — thumbnail will capture the frame at 10% of the video length
  4. Import a PNG image — verify it renders directly (no thumbnail generated, no duration)
  5. Right-click a video card → Reprocess Metadata — verify toast confirms success and thumbnail is updated
  6. Right-click cards near the bottom of the screen — verify the context menu is positioned cleanly upwards and is not cut off
  7. Delete the video — verify both the media file and thumbnail PNG are removed from `userData/media/`
