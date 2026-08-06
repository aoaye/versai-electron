# Epic 12 Technical Survey & Analysis Report (Media Module: VRS-049 to VRS-053)

## Executive Summary

This document presents a comprehensive technical investigation of **Epic 12 (Media Module: VRS-049 to VRS-053)** within VersAI Electron. The analysis evaluates existing code structure, IPC bridges, database schema, media pipeline, UI components, playback controls, presentation background rendering, and missing file recovery tools.

---

## Ticket-by-Ticket Technical Breakdown

### 1. VRS-049: Media Library Browser

- **Files Examined**:
  - `src/renderer/src/components/workspace/MediaBrowser.tsx` (Lines 1-985)
  - `src/renderer/src/stores/mediaStore.ts` (Lines 1-313)
  - `src/preload/index.ts` (Lines 135-165)
  - `src/main/ipcHandlers.ts` (Lines 1059-1247)

- **Direct Drag-and-Drop File Import Analysis**:
  - **Current State**: Currently, media file import is only possible via clicking the **"Import File"** button, which triggers `handleImportTrigger` -> `importFiles({ toast, updateToast })` -> `window.api.media.importFiles` (which launches native Electron file picker `dialog.showOpenDialog`).
  - **Canvas Drag-and-Drop Handlers**: `MediaBrowser.tsx` currently has **NO** `onDragOver`, `onDragLeave`, or `onDrop` event listeners attached to the canvas or grid container. Dropping files from the operating system's File Explorer onto the Media Browser canvas is unhandled.
  - **IPC Pipeline Deficit**: `ipcHandlers.ts` lacks an IPC handler (e.g. `media:importFromPaths` or `media:importPathList`) to take raw array of dropped file paths from `event.dataTransfer.files`, copy them to `userData/media/uploads`, and run `processMediaFile`.

- **Multi-File Selection & UI State**:
  - **Current State**: `MediaBrowser.tsx` only supports single-item clicking (previews item) or double-clicking (triggers live presentation). Context menu operations (rename, delete, reprocess, relink) act on a single target.
  - **Deficit**: `mediaStore.ts` and `MediaBrowser.tsx` lack multi-selection state (`selectedIds: string[]` or `Set<string>`). Key modifiers (Ctrl+Click, Shift+Click) are not handled, and there are no batch action controls (e.g., bulk delete, batch add to service flow, bulk relink).

---

### 2. VRS-050: FFmpeg Metadata Pipeline & Custom Protocol

- **Files Examined**:
  - `src/media/ffmpegService.ts` (Lines 1-134)
  - `src/main/index.ts` (Lines 9-22, 55-66)
  - `src/main/ipcHandlers.ts` (Lines 1324-1358)
  - `src/renderer/src/components/workspace/MediaBrowser.tsx` (Lines 392-436, 662-666)

- **FFmpeg Metadata Pipeline**:
  - Direct binary execution via `execFile` using `ffmpeg-static` and `ffprobe-static`.
  - `probeFile(filePath)`: Executes `ffprobe` with `-select_streams v:0 -show_entries stream=width,height -show_entries format=duration -of json`. Successfully extracts floating point duration (seconds), width, and height.
  - `generateThumbnail(videoPath, outputPath, seekSeconds)`: Executes `ffmpeg` with `-i videoPath -ss seekSeconds -vframes 1 -y outputPath`. Crucially places `-i` BEFORE `-ss` to ensure compatibility with Windows DirectShow/FFmpeg decoders.
  - `processMediaFile(filePath, mediaType, thumbnailDir, thumbnailId)`: Seeks to 10% of video duration (or 1s fallback) and outputs thumbnail PNG to `userData/media/thumbnails/${id}.png`.

- **Custom Protocol Handling (`local-file://`)**:
  - `src/main/index.ts` registers scheme `local-file` as privileged with `standard`, `bypassCSP`, `secure`, `supportFetchAPI`, `corsEnabled`, `stream`.
  - Protocol handler:
    ```ts
    protocol.handle('local-file', (request) => {
      const fileUrl = request.url
        .replace(/^local-file:\/\/\//, 'file:///')
        .replace(/^local-file:\/\/\//, 'file://')
      return net.fetch(fileUrl)
    })
    ```
  - Renderer uses `src={`local-file:///${path.replace(/\\/g, '/')}`}` which safely streams local video, audio, and thumbnail images into Chromium without CORS or CSP blocks.

- **Duration & Resolution Badges**:
  - Duration badge is rendered on video and audio cards in `MediaBrowser.tsx`:
    ```tsx
    {
      item.duration != null && (
        <span className="absolute bottom-[3px] right-[4px] bg-black/75 text-white text-[9px] font-mono px-[4px] py-[1px] rounded-sm leading-none">
          {formatDuration(item.duration)}
        </span>
      )
    }
    ```
  - **Resolution Badge Deficit**: `media` SQLite schema contains `width` and `height`, but resolution tags (e.g. `1080p`, `4K`, `720p`) are currently omitted from item cards in `MediaBrowser.tsx`.

- **Automated Reprocessing Logic**:
  - Individual item reprocessing is available via right-click context menu -> `media:reprocessMetadata` IPC call.
  - **Deficit**: No automated background check exists on startup to detect older DB records missing `thumbnailPath`, `duration`, `width`, or `height` and automatically reprocess them.

---

### 3. VRS-051: Video & Audio Playback

- **Files Examined**:
  - `src/renderer/src/components/workspace/MediaPreview.tsx` (Lines 1-361)

- **Playback Controls & Player Architecture**:
  - Full HTML5 player supporting `<video>` and `<audio>` tags.
  - Timeline scrubbing: Styled `<input type="range">` bound to `currentTime` and `duration` with gradient fill.
  - Play/Pause toggle button (`isPlaying` state, `el.play()` / `el.pause()`).
  - Skip -10s / +10s navigation buttons.
  - Loop playback toggle button (`isLooping` state, `el.loop`).
  - Mute/Unmute toggle button (`isMuted` state, `el.muted`).

- **Autoplay Policy & Muted Fallback**:
  - `MediaPreview.tsx` sets `isMuted` default to `true` to comply with Chromium autoplay policy.
  - In `useEffect`:
    ```ts
    el.play().catch((err) => {
      console.warn('Initial autoplay blocked: attempting muted fallback.', err)
      el.muted = true
      setIsMuted(true)
      el.play().catch(console.error)
    })
    ```
  - Slide overlay text renderer (`renderTextContent`) displays live text preview over media playback in standard centered, scripture, or lower-third layouts.

---

### 4. VRS-052: Image & Motion Background Presentation

- **Files Examined**:
  - `src/renderer/src/components/workspace/OutputPreview.tsx` (Lines 1-800)

- **Slide Backgrounds vs Standalone Motion Scenes**:
  - Handled via `renderBackground()` and `renderSlideContent()` in `OutputPreview.tsx`.
  - **Slide Backgrounds**: Supports `backgroundType === 'color'`, `backgroundType === 'image'`, and `backgroundType === 'video'`. Video backgrounds render `<video>` tags with `autoPlay`, `loop`, `muted`, `playsInline`, and `src="local-file:///${bgPath}"`. Still images render `div` elements with `backgroundImage: url(local-file:///${bgPath})`.
  - **Standalone Motion Scenes**: When selected in Media Browser or Service Flow agenda, media plays on background layer (`z-0`).
  - **Text Overlays**: Slide text, song lyrics, or scripture render on layer (`z-10`) over background media with text drop shadows and backdrop blur containers.

---

### 5. VRS-053: Missing File Recovery Tools

- **Files Examined**:
  - `src/main/ipcHandlers.ts` (Lines 1360-1502)
  - `src/renderer/src/components/workspace/MediaBrowser.tsx` (Lines 98-140, 510-519, 707-719, 964-981)
  - `src/renderer/src/components/workspace/MediaRecoveryModal.tsx` (Lines 1-203)

- **Real-Time Detection & Warning Badges**:
  - `media:checkMissing` IPC uses `fs.access` across all media records in SQLite DB. Returns `missingIds`.
  - `MediaBrowser.tsx` runs `checkMissing()` on mount and update.
  - Header warning badge `Missing (N)` displays when missing files exist. Clicking opens `MediaRecoveryModal`.
  - Missing cards in Recent category show amber border and red warning badge with direct recover link.

- **Single-File Relinking Modal & IPC**:
  - `media:relinkFile` accepts `id` and `newPath`. Validates disk existence, re-runs FFmpeg `processMediaFile` to refresh thumbnail and metadata, updates DB, and returns updated item.
  - Exposed via modal ("Relink" button) and item right-click context menu.

- **Bulk Directory Auto-Search Relinking**:
  - `media:autoRelinkFolder` IPC handler:
    - Prompts or receives `folderPath`.
    - Recursively scans directory (`scanDir`) to build `Map<lowercase_filename, absolute_path>`.
    - Compares basename of each missing item against map.
    - Matches are automatically relinked, re-probed via FFmpeg, and updated in DB. Returns `relinkedCount`.
  - `MediaRecoveryModal.tsx` provides "Auto-Search Directory..." button triggering this feature seamlessly.

- **TypeScript Compilation Deficit in `MediaBrowser.tsx`**:
  - `MediaBrowser.tsx` contains a compile-time bug: lines 118, 131, 976, and 980 call `checkMissingFiles()`, but no function named `checkMissingFiles` is defined in `MediaBrowser.tsx`.
  - **Required Fix for Implementer**: Define `checkMissingFiles` inside `MediaBrowser.tsx`:
    ```ts
    const checkMissingFiles = useCallback(async () => {
      const res = await window.api.media.checkMissing()
      if (res.success && res.data) {
        setMissingIds(res.data.missingIds)
      }
    }, [])
    ```

---

## Architectural Findings & Recommendations

| Topic                            | Current Status                                               | Recommended Enhancement                                                                                      |
| -------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **VRS-049 Drag-and-Drop**        | Missing canvas drop handlers & path import IPC               | Add `onDragOver`, `onDragLeave`, `onDrop` handlers to `MediaBrowser` + `media:importFromPaths` IPC endpoint  |
| **VRS-049 Multi-Selection**      | Single item click/double-click only                          | Add `selectedIds` state in `mediaStore`, Shift/Ctrl click handlers, bulk action toolbar                      |
| **VRS-050 Resolution Badges**    | DB tracks width/height, but UI only shows duration           | Render resolution badge (e.g. `1080p`, `4K`, `720p`) alongside duration in item cards                        |
| **VRS-050 Auto Reprocessing**    | Reprocessing requires manual context menu click              | Add automatic startup/mount sweep for DB records with null metadata/thumbnail                                |
| **VRS-051 Playback Controls**    | Scrub, play/pause, loop, mute present                        | Complete & robust; minor addition of volume level slider (0-100%)                                            |
| **VRS-052 Background Rendering** | Still & motion loop background rendering active              | Working as intended; ensure smooth crossfade between background loop changes                                 |
| **VRS-053 Missing Recovery**     | Real-time check, badges, single & bulk relinking implemented | Define missing `checkMissingFiles` helper function in `MediaBrowser.tsx` to fix TypeScript compilation error |

---

## Baseline Quality & Build Checks

- `npm run lint`: **PASSED (0 ESLint warnings)**
- `npm run typecheck`: **FAILED with 4 TS errors in `MediaBrowser.tsx`**:
  - `src/renderer/src/components/workspace/MediaBrowser.tsx(118,13): error TS2304: Cannot find name 'checkMissingFiles'`
  - `src/renderer/src/components/workspace/MediaBrowser.tsx(131,13): error TS2304: Cannot find name 'checkMissingFiles'`
  - `src/renderer/src/components/workspace/MediaBrowser.tsx(976,17): error TS2304: Cannot find name 'checkMissingFiles'`
  - `src/renderer/src/components/workspace/MediaBrowser.tsx(980,27): error TS2304: Cannot find name 'checkMissingFiles'`
