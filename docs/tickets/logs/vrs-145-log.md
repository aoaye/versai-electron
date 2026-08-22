# VRS-145 — Suggestion card surface

**Ticket:** VRS-145 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

`SuggestionCardStrip` in output column with pointer-down freeze, recent drawer, and `suggestion-strip` keyboard scope (vertical navigation only).

## Completion summary

**Date:** 2026-08-22

Card strip shows reference, snippet, score/dwell. Pointer-down sets `frozenRefId` until release. Recent suggestions recall decayed cards. Component tests cover freeze and recall. Global live arrow keys remain available when the strip is focused (only scoped up/down/enter are captured).
