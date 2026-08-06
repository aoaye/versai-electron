# VRS-056 — Stage / Confidence Output Window

**Ticket:** VRS-056  
**Epic:** 13 (Application Architecture & Routing)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Separate stage confidence monitor with clock, countdown timer, large lyrics, and real logo mode. Independently enabled from Audience and Stream.

## What Was Implemented

### Stage UI (`StageApp.tsx`)

- Top bar: live clock + synced countdown when timer is active.
- Large centered lyrics / scripture text.
- Video remaining-time display when media is playing without text.
- Logo mode shows VersAI logo image (not placeholder text).

### Window + sync

- Fullscreen on assigned display; relocates on display change.
- Sync includes `isTimerActive` / `countdownTimeLeft` from presentation store.
- Enable/disable independent of other outputs.

## Verification

- Stage-only enable works for rehearsal without house or stream.
- Timer on operator console appears on stage.
- Logo mode shows VersAI mark.
