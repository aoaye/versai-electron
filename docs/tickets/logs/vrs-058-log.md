# VRS-058 — Output Routing UI

**Ticket:** VRS-058  
**Epic:** 13 (Application Architecture & Routing)  
**Status:** Complete  
**Updated:** 2026-08-06

---

## Summary

Output Manager treats Audience, Stage, and Stream as independent profiles with On/Off, display assignment, layout, and background settings. Operators pick any subset for the service; unused destinations stay closed.

## What Was Implemented

### Output Manager

- Per-role enable toggles with clear labels (Audience display / Stage confidence / Stream capture).
- Display chips show label, resolution, Primary; stream shows “Operator window” when unassigned.
- Gear opens `OutputConfigModal` for layout + background + display.

### Persistence + status

- `OutputProfile.enabled` persisted in settings (default false).
- Footer shows Audience/Stage/Stream On/Off (no fake NDI Active).
- Panel collapse no longer opens all three windows.

## Verification

- Audience only, Stage+Stream, and full three setups work without extra teardown.
- Go Live with all off leaves no external windows.
- Dual-assign is blocked with a toast.
