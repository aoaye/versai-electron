# VRS-182 — Add production preflight for professional outputs

## Design Review

**Date:** 2026-09-01  
**Verdict:** Proceed after split — preflight UI/catalogue here; packaged marathon → VRS-326.

### Blast radius

| Area     | Touch                                                            |
| -------- | ---------------------------------------------------------------- |
| Shared   | `preflight/` check catalogue + report types                      |
| Main     | Freeze bind accepts acknowledgement; optional storage probe      |
| Renderer | ProductionPreflightDialog + store; Start Service opens it        |
| Outputs  | Stop silent Audience auto-assign when display unset              |
| Tests    | Severities, acknowledgement, fallback incomplete, Core unblocked |

### Duplication check

Compose existing NDI/audio/stage/timecode status; reuse RecordingPreflight disclosure pattern without merging dialogs. VRS-188 owns freeze; this fills `acknowledgedWarningIds`.

### Interface proposal

- `PreflightCheckResult` + `ProductionPreflightReport` + registered Epic 33 checkers
- `StartServiceRunInput.preflight?: { completed; acknowledgedWarningIds }`
- Non-modal? No — Modal like recording preflight; never blocks Core Audience path

### Edge cases

Proceed with only blocked_for_capability; INTERRUPTED run open; entitlements change between open and start (freeze at start wins); storage unwritable; dual dialog with recording mid-run.

### Test plan

Unit catalogue + acknowledgement persistence; Start Service cancel; fallback completed false; no Audience auto-assign.

---

## Implementation Review — Iteration 1

**Date:** 2026-09-01  
**Verdict:** CHANGES_REQUIRED

Unused import / dead recording override switch; Audience still openable without displayId on boot path; storage/timecode probes stubbed.

---

## Implementation Review — Iteration 2

**Date:** 2026-09-01  
**Fixes:** Policy-only recording disclosure; skip Audience open when unassigned; restore sticky unit test; Audience open regression tests.

**Overall: PASS** (bugbot: no bugs; storage/timecode probes deferred as stubs in collectReport)

---

## Completion Summary

Shipped production preflight (split marathon → VRS-326):

- Shared Epic 33 check catalogue with ready/warning/blocked_for_capability/unavailable; Core never blocked.
- Start Service and anytime “Production Preflight…” open the dialog; proceed-with-warnings writes `acknowledgedWarningIds` onto the VRS-188 run freeze.
- Audience no longer silently auto-assigns or opens without an explicit displayId.
- Recording policy disclosed in preflight; per-run record override stays on VRS-141 Start Recording.

Residual: disk/timecode live probes stubbed until dedicated IPC; packaged marathon verification → VRS-326.
