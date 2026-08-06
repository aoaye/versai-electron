# VRS-062 — Implement Autosave Log

## Summary

Tiered autosave for the live service plan, with plan slides moved into `serviceFlowStore` so UI, manual save/load, and autosave share one model. Atomic history slots (Current / Previous / Backup 1–2) land under `.versai-autosave` (or userData fallback). Header shows Saved / Saving / Unsaved changes.

## Key Changes

### Phase 1 — slidesData → store

- Removed module-level `slidesData` from `App.tsx`.
- `serviceFlowStore` now owns `slidesByItemId` plus `setSlidesForItem` / `patchSlidesForItem` / `replaceAllSlides` / `clearAllSlides` / `getSlidesForItem`.
- Manual project save/load and autosave snapshots read the same map. Slide payloads stay out of undo (VRS-085).

### Phase 2 — tiered autosave + atomic rotation + status UI

- Renderer `AutosaveEngine`: immediate vs debounced tiers; `classifyItemsChange` for structural vs notes-only edits.
- Main `writeAutosaveSnapshot`: temp write → JSON verify → rotate slots → promote to `current.json`.
- IPC `project:autosave` + preload bridge; shared `AutosaveSnapshot` / status types.
- Header status wired to engine `onStatus` and unsaved-change signals.

### Ticket docs

- VRS-062 owns the slides-into-store migration (absorbed from VRS-083).
- VRS-083 remaining: settings consolidation and JSON-vs-DB service ownership.
- Master / 063–065 notes updated for autosave artifact handoff.

## How to verify

1. Edit flow structure (add/reorder) — autosave runs promptly; status flashes Saving → Saved.
2. Edit slide text or notes — write is debounced (~800ms).
3. Change live/preview slide — immediate tier fires.
4. Inspect `{project}/.versai-autosave/` for `current.json` / `previous.json` / backups after several saves.
5. Kill/restart is out of scope for restore UI (VRS-063); artifacts should still be on disk.
6. Unit: `npx jest tests/unit/autosaveEngine.test.ts tests/unit/autosaveService.test.ts tests/unit/stores/serviceFlowStore.test.ts`

## Out of scope

- Crash-recovery prompt UI → **VRS-063**
- Settings / dual persistence consolidation → remaining **VRS-083**
- Undo of slide payloads → **VRS-085**
