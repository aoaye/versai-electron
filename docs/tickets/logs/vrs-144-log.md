# VRS-144 — Temporal ranking, hysteresis, and dwell

**Ticket:** VRS-144 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

`SuggestionTracker` in `src/shared/liveSuggestions/suggestionTracker.ts` with smoothed scores, promote/remove hysteresis, dwell, and incumbency-aware ordering.

## Completion summary

**Date:** 2026-08-22

Tracker state machine implemented with unit tests for oscillation resistance, minimum dwell, and incumbency band. Diagnostics snapshot exported for VRS-148.
