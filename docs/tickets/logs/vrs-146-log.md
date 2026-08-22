# VRS-146 — Preview / take model integration

**Ticket:** VRS-146 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

Accept path builds scripture slides via `buildScriptureSlides` into preview only; manual scripture selection re-anchors tracker.

## Completion summary

**Date:** 2026-08-22

`acceptCard` loads verses, calls `handlePreviewScripture`, asserts `liveSlideId` unchanged, re-anchors tracker, and moves card to recent. `useLiveSuggestions` watches `scriptureStore.selection` and calls `reanchor()` on manual changes.
