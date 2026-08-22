# VRS-147 — Automation level setting scaffold

**Ticket:** VRS-147 | **Epic:** 29 | **Status:** Complete

## Design Review

**Date:** 2026-08-22 | **Verdict:** Proceed

`automationLevel` persisted in settings; `isAutomationEnabled` gates v1 to `suggestions_only` only.

## Completion summary

**Date:** 2026-08-22

Settings enum with all ladder values; Audio section select disables higher tiers with “coming soon” copy. Default `suggestions_only` in main store. Unit tests in `automation.test.ts`.
