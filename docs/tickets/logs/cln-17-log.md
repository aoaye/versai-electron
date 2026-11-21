# CLN-17 — Fail-Fast FFmpeg Missing-Binary Guard (`ENOENT`)

## Design Review

- **Reviewer:** Independent `self` subagent (`5585427a`)
- **Blast Radius:**
  - `src/media/ffmpegService.ts`:
    - `ffmpegPath` / `ffprobePath` top-level `cjsRequire` resolution (L20-21)
    - `getFfmpegBinaryPaths()` (L24-26)
    - `generateThumbnail(videoPath, outputPath, seekSeconds = 1)` (L257-299)
    - `processMediaFile()` (L311-341)
  - Callers: `src/main/ipc/handlers/media.ts` (`media:importFiles`, `media:importFromPaths`, `media:reprocessMetadata`, `media:reprocessMissingThumbnails`, `media:relinkFile`), `src/main/diagnostics/status.ts`, `src/main/diagnostics/exportDiagnostics.ts`.
  - Renderer background loop: `src/renderer/src/components/workspace/MediaBrowser.tsx` (`ensureThumbnailQueueRef` + `fetchCategoryContents` re-render when `thumbnailPath` remains `null`).
- **Duplication Check:** No duplicate FFmpeg path resolution or availability cache exists; follows `libreOfficeConvert.ts` (`cachedSoffice`) and `utilityProcessHost.ts` (`app.asar.unpacked`) patterns.
- **Interface Proposal:**
  - Add `resolveFfmpegPath(): Promise<string | null>` (checks normalized `ffmpeg-static` via `fs.access`, falls back to `execFileAsync('ffmpeg', ['-version'])`, caches result/null for the session, deduplicates concurrent resolution via `pendingFfmpegResolution`, logs single warning via `warnFfmpegUnavailableOnce`).
  - Update `generateThumbnail` to check `resolveFfmpegPath()`, handle `ENOENT` in `tryGenerate` by caching `resolvedFfmpegPath = null`, warning once, and returning `{ path: null, enoent: true }` so the `0s` retry is skipped on `ENOENT` while preserved on non-`ENOENT` errors.
  - Export `isFfmpegAvailable(): boolean` (so `media:reprocessMissingThumbnails` stops looping once FFmpeg is unavailable) and `resetFfmpegAvailabilityForTests(): void`.
  - Guard `MediaBrowser.tsx` against re-enqueuing items whose thumbnail generation already failed in the current session.
- **Edge Cases & Failure Modes:**
  - `ffmpeg-static` returning `null` or non-existent path; system `ffmpeg` fallback vs neither present; `ENOENT` vs corrupt video (`0s` retry still runs); concurrent calls (`pendingFfmpegResolution`); `app.asar.unpacked` normalization; Jest cache reset.
- **Test Plan:**
  - Unit tests in `tests/unit/media/ffmpegService.test.ts` for `ENOENT` fail-fast (no `0s` retry, single warning, cached across calls), system `ffmpeg` fallback, non-`ENOENT` `0s` retry preservation, and normal midpoint thumbnail generation.
  - Run `npm run typecheck`, `npm run lint`, and `npx jest tests/unit/media/ffmpegService.test.ts tests/unit/diagnostics.test.ts tests/unit/ipc/mediaAutoRelink.test.ts`.

## Implementation Review

- **Reviewer (`8eec5b69`, 7-Dimension Implementation Reviewer):** **PASS** across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Quality Gates Verified:**
  - `npm run typecheck` (`typecheck:node` + `typecheck:web`): **PASS** (0 errors).
  - `npm run lint`: **PASS** (0 errors; 1 pre-existing warning in untouched `src/renderer/src/App.tsx:904`).
  - `npx jest tests/unit/media/ffmpegService.test.ts tests/unit/diagnostics.test.ts tests/unit/ipc/mediaAutoRelink.test.ts`: **PASS** (3/3 suites, 20/20 tests passed).

## Completion Summary

1. **Fail-fast FFmpeg availability & `ENOENT` guard (`src/media/ffmpegService.ts`):**
   - Safely coerced `ffmpeg-static` and `ffprobe-static` exports (`typeof raw === 'string' ? raw : ''`) so missing/null package exports do not crash.
   - Added `resolveFfmpegPath()` with `app.asar.unpacked` normalization, `fs.access` check on `ffmpeg-static`, system `PATH` fallback (`execFileAsync('ffmpeg', ['-version'])`), concurrent call deduplication (`pendingFfmpegResolution`), session-level caching (`resolvedFfmpegPath`), and single-warning logging (`warnFfmpegUnavailableOnce`).
   - Updated `generateThumbnail()` to resolve `ffmpegBin` first, catch `ENOENT` in `tryGenerate()` to cache unavailability and warn once, and skip the `0s` fallback retry on `ENOENT` while preserving `0s` retry for non-`ENOENT` errors.
   - Exported `isFfmpegAvailable()` and `resetFfmpegAvailabilityForTests()`.
2. **Renderer background thumbnail loop guard (`src/renderer/src/components/workspace/MediaBrowser.tsx`):**
   - Added `attemptedThumbIdsRef` so `fetchCategoryContents()` refreshes do not re-enqueue items whose thumbnail generation already ran/failed in the current session (cleared on item delete).
3. **Unit tests (`tests/unit/media/ffmpegService.test.ts`):**
   - Added 4 tests covering `ENOENT` fail-fast (missing static + `ENOENT` PATH probe), `ENOENT` on thumbnail spawn skipping `0s` retry, system `ffmpeg` PATH fallback, and `0s` fallback retry preservation on non-`ENOENT` errors.
