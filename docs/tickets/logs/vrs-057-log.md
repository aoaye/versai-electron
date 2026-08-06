# VRS-057 — Stream Output Window

**Ticket:** VRS-057  
**Epic:** 13 (Application Architecture & Routing)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Fixed **1920×1080** capture window for OBS / livestream tools. Defaults to a framed window on the operator (or assigned) display — not forced fullscreen. Supports lower-third, chroma, black, theme, and transparent backgrounds.

## What Was Implemented

### Capture window defaults

- `createStreamWindow` uses fixed 1920×1080, centered on primary or assigned display.
- Optional `transparent` flag; recreates window when transparency mode changes.

### Stream UI (`StreamApp.tsx`)

- Layouts: lower-third and full.
- Background modes: black, chroma, theme (+ media), transparent.
- Syncs live text, scripture split, and media playback clock.

### Independent enable

- Stream can run alone or with Stage (studio) without Audience.
- Unassigned stream still opens the operator capture window.

## Verification

- Stream On → 1920×1080 titled capture window.
- Lower-third + chroma green work for keying.
- Transparent mode recreates the window cleanly.
