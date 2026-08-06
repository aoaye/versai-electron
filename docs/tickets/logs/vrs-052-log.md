# VRS-052 — Add Image / Background Presentation

**Ticket:** VRS-052  
**Epic:** 12 (Media Module)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Stills and motion loops as slide backgrounds or standalone scenes behind text overlays on Preview and Live.

## What Was Implemented

### Slide backgrounds

- `backgroundType` includes `video` for motion loops.
- `SlideDeckEditor` / `SlideEditor`: pick images or video loops; canvas/thumbnail preview via `toLocalFileUrl`.
- `OutputPreview.renderBackground`: color, image, or looping muted `<video>` behind slide text.

### Standalone media scenes

- Selecting library media sets `previewBackgroundMedia` and opens Media Preview.
- Foreground media (video/image/audio) hides lyric/scripture overlay; background media keeps overlays.
- Shared playback sync (VRS-051) applies when the standalone scene is A/V.

## Verification

- Set slide background to image and to video loop → Preview/Live show background under text.
- Present a still image as standalone scene.
- Present a motion background with lyrics overlaid.

## Notes

Background `<video>` elements use the same `local-file` protocol as library playback. Image-only layouts also use `toLocalFileUrl` (no leftover double-prefix paths).
