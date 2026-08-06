# VRS-053 — Add Missing File Recovery Tools

**Ticket:** VRS-053  
**Epic:** 12 (Media Module)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Detect missing media files on disk and relink them individually or in bulk without losing library references.

## What Was Implemented

### Detection

- `media:checkMissing` — `fs.access` over media rows; returns `missingIds`.
- Media Browser runs check on mount / after imports; header **Missing (N)** badge.
- Missing cards show warning chrome and recover affordance.

### Recovery UI (`MediaRecoveryModal.tsx`)

- List missing items.
- Single-file **Relink** → `media:relinkFile` (validate path, re-run FFmpeg metadata/thumbnail, update DB).
- **Auto-Search Directory…** → `media:autoRelinkFolder` (recursive basename match, reprocess, count relinked).

### Context menu

- Per-item Relink / Reprocess metadata for damaged or moved files.

## Verification

- Move/rename a media file on disk → Missing badge appears.
- Relink to new path → thumbnail/metadata refresh; badge clears.
- Bulk auto-search recovers multiple files sharing original basenames.

## Notes

Recovery assumes import/playback paths already work (VRS-050 protocol). Relink reuses `processMediaFile` for fresh thumbs after the path is restored.
