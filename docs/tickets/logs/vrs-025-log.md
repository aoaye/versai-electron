# VRS-025 — Service Flow / Agenda CRUD Actions

**Ticket:** VRS-025  
**Epic:** 6 (Service Flow / Agenda)  
**Status:** Complete  
**Opened:** (original Service Flow CRUD)  
**Updated:** 2026-08-07

---

## Summary of Changes

Implemented full CRUD for the Agenda panel (originally Service Flow): add by type, duplicate, delete, inline rename, move up/down, notes, and bulk clear.

### Add by Type (`ServiceFlow.tsx` & `App.tsx`)

- Header `+` dropdown: Worship Song, Scripture, Presentation, Other.
- Type-specific default slides in `slidesData`.

### Item Actions

- Three-dots menu: Rename, Duplicate, Move Up/Down, Edit Notes, Delete.
- Inline rename (double-click / menu); notes dialog; Clear All with confirm + undo.

### Agenda temporary documents (2026-08-07)

- **Add Presentation / Document…** — pick PPTX/PPSX/PPT, PDF, ODP, or lyrics/text; attach as a temporary Agenda item (does not create a Slides library entry). See VRS-048.
- **Add Media File…** — one-off media on Agenda without library import.
- Toasts report import progress and which PPTX visual stage succeeded (PowerPoint / LibreOffice / pptx-glimpse / text only).

## Errors Faced and Overcoming Them

- Avoided `useEffect` set-state-in-effect for rename by initializing local edit state on enter-edit.

## Notes

- CRUD + history/undo remain the baseline; temporary file attach is the 2026-08-07 extension.
- User-facing name is **Agenda** (VRS-024 rename).
