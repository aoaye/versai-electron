# VRS-029 — Build Preview / Live State Engine

**Ticket:** VRS-029  
**Epic:** 7 (Preview / Live)  
**Status:** Complete  
**Opened:** (original Preview/Live engine)  
**Updated:** 2026-08-07

---

## Summary of Changes

Separated preview selection and live output projection state at the slide level.

### 1. Store Updates

- `liveSlides` / `liveSlideId` in `presentationStore.ts`.
- `goLive` transaction; `nextSlide` / `prevSlide` navigate live selection.

### 2. View Component Enhancements

- Slide Editor: PREVIEW vs LIVE badges.
- Agenda: double-click list items to send live instantly.

### 3. Application Integration

- `goLive` wired from App + shortcuts; double-click item/slide handlers.

### 4. Shared stage compositor (2026-08-07)

- Preview and Live must show the same pixels for the same slide.
- `SlideStageContent` is the shared render tree used by Preview mirrors and Live/Audience (`LiveRenderer`).
- Closes operator trust gap: “what I preview is what goes live” for imported PPTX images and scripture layouts.
- Cross-logged with VRS-047 / VRS-048.

## Verification

- Select preview slide → Go Live → Live matches Preview.
- Typecheck / lint / unit tests for stage content.
