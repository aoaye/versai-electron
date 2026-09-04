# VRS-233 — Ship Companion and Stream Deck control mappings

**Ticket:** VRS-233 | **Epic:** 39 | **Status:** Complete

## Design Review

**Date:** 2026-09-04 | **Tree:** `vrs-233` from `origin/main` at `b9ca70e`
**Verdict:** Proceed as scoped. Blockers VRS-231 / VRS-232 are Complete.

### Decisions

1. Stream Deck via Bitfocus Companion only — no native Elgato plugin.
2. Canonical IDs = production-control registry IDs.
3. Shared manifest in `src/shared/localControl`; installable module under `integrations/companion/`.
4. Live executor remains `accepted_not_wired`; protocol fixtures + matrix document honesty.
5. Feedback from authoritative snapshots only; no command-from-feedback loops.
6. Missing targets → unavailable, never silent fallback.
7. Hardware matrix Result cells may stay blank until VRS-237; CI owns protocol fixtures.

## Implementation Review — iteration 1

**Verdict:** CHANGES_REQUIRED — protocol client claimed as installable Companion module; dead loop guard; status preset bound to `live.take`.

## Implementation Review — iteration 2

**Verdict:** CHANGES_REQUIRED — `runEntrypoint` ran on plain require after npm install.

## Implementation Review — iteration 3

**Verdict:** PASS — `runEntrypoint` gated on `MODULE_MANIFEST`; companion package tests 7/7; Jest companion suites pass; gates green.

## Completion summary

Shipped Companion mappings for VersAI local control:

- Canonical manifest + migration helpers (`companionManifest` / `companionMigrate`) aligned to VRS-230 IDs.
- Installable Bitfocus module at `integrations/companion` (`companion/manifest.json`, InstanceBase entry, WS client, reference profile). Explicitly **not** a native Stream Deck plugin.
- Operator docs + verification matrix under `docs/local-control/`.
- Automated drift, migration, reconnect/feedback-loop, and Companion client unit tests.

**Gates:** typecheck, lint, `npm test` (2430+ passed); companion `node --test` 7/7.
