# VRS-050 — Implement FFmpeg Metadata Pipeline

**Ticket:** VRS-050  
**Epic:** 12 (Media Module)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

FFmpeg/ffprobe pipeline for duration, resolution, and video thumbnails; Media Browser badges; `local-file://` serving so thumbs actually render in the UI.

## What Was Implemented

### Processing (`ffmpegService.ts`)

- `probeFile` — duration / width / height via `ffprobe-static`.
- `generateThumbnail` — PNG frame via `ffmpeg-static` (`-i` then `-ss`); retry at `0s` on failure; soft-fail (null) so import continues.
- `processMediaFile` — probe + thumbnail for video/background types.

### Serving local media

- Privileged `local-file` scheme with Windows-safe URLs: `local-file://local/?path=<encoded absolute path>` (`src/shared/utils.ts`).
- Handler (`src/main/localFileProtocol.ts`): resolve path, MIME types, **HTTP Range / 206** streaming for Chromium `<video>` / `<img>`.
- CSP updated: `img-src` / `media-src` allow `local-file:`.
- Packaging: `asarUnpack` for `ffmpeg-static` / `ffprobe-static`.

### UI

- Duration + resolution badges (`4K`, `1080p`, `WxH`) on media cards.
- Thumbnails via `toLocalFileUrl(thumbnailPath)`.
- Startup `media:reprocessMissingThumbnails` for legacy rows missing metadata/thumbs.

## Verification

- Import video → title, duration badge, **visible** thumbnail (not broken image).
- Unit tests for URL helpers: `tests/unit/utils/localFileUrl.test.ts`.

## Issues & Resolutions

| Issue                                                     | Resolution                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| Title/duration worked; thumbs broken; player duration NaN | Custom protocol path corruption on Windows + missing Range support |
| Thumbnail throw aborted whole import batch                | Soft-fail thumbnail generation again                               |
| CSP blocked custom scheme                                 | Allow `local-file:` in `img-src` / `media-src`                     |
