# VRS-055 — Audience / Front of House Output Window

**Ticket:** VRS-055  
**Epic:** 13 (Application Architecture & Routing)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Dedicated fullscreen audience window on an assigned display. Content follows **live** program state (`liveSlideId` / `liveSlides`), not preview. Window opens only when the Audience output is enabled.

## What Was Implemented

### Window + sync

- `createAudienceWindow(displayId)` fullscreen on assigned display; relocates if `displayId` changes.
- `App.tsx` sync pushes live slide, scripture flag, timer, media playback, and profile to the audience window.
- `LiveRenderer` shows lyrics/media with foreground-media rules aligned to Output Preview; logo uses VersAI asset.

### Independent enable

- Audience On/Off in Output Manager; default off.
- Go Live and Output Preview panel toggle do **not** open this window.
- Unassigned enable shows “Assign a display first”.

## Verification

- Enable Audience only → only audience window opens.
- Go Live with Audience off → no external window.
- Live slide advances on audience; preview changes do not.
- Audience On with no external → windowed on the operator screen.
- Plug in an external display → Audience auto-assigns and goes fullscreen there.
- Stage/Stream stay Off until manually enabled.
