# VRS-054 — Detect Connected Displays

**Ticket:** VRS-054  
**Epic:** 13 (Application Architecture & Routing)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Enumerate connected monitors and expose them for Audience / Stage / Stream assignment. Operators assign displays independently and enable only the outputs they need.

## What Was Implemented

### Display enumeration

- `display:getScreens` / `display:getPrimaryScreen` IPC returning `DisplayInfo` (id, label, bounds, isPrimary).
- Preload + settings UI list displays with resolution and Primary badge.

### Hot-plug

- Main listens for `display-added` / `display-removed` / `display-metrics-changed` and emits `display:changed`.
- Renderer clears dead `displayId` assignments and disables those outputs.

### Assignment rules

- Per-role display target in Output Manager / settings.
- Dual-assign blocked (one physical display cannot be claimed by two roles).
- Audience/Stage require assignment before enable; Stream may use operator capture window when unassigned.

## Verification

- Multiple monitors appear with labels and sizes.
- Unplugging a monitor clears its assignment and turns that output off.
- Assigning the same display to two roles is rejected with a toast.
