# VRS-237 — Add automation management, preflight, and epic verification

**Ticket:** VRS-237 | **Epic:** 39 | **Status:** In progress

## Design Review

**Date:** 2026-09-05 | **Tree:** `vrs-237` from `origin/main` at `d2cb3ba`
**Verdict:** Proceed with hard MVP cut. VRS-230–236 and VRS-182 Complete. VRS-326 Not started owns packaged marathon only — not a hard MVP blocker after AC rewrite.

### Blast radius

| Area                                        | Change                                                                           |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| **New** `src/shared/automationWorkspace/**` | Snapshot types, conflicts, import/export bundle, dry-run report                  |
| `src/shared/preflight/catalogue.ts`         | Subsystems `local_control`, `midi`, `lighting`, `timecode_cues` + context probes |
| `productionPreflightStore`                  | Unstub TC; collect Local Control / MIDI / lighting / cue probes                  |
| `commandBridge`                             | `mode: 'live' \| 'dry_run'` — validate/schedule, no side effects                 |
| Main services                               | Dry executors for cues; lighting `previewLook` reuse                             |
| IPC / preload / UI                          | Workspace snapshot, dry-run, import preview/apply                                |
| Tests                                       | Preflight, dry-run isolation, import review, sticky freeze, virtual-clock faults |
| Docs                                        | Epic 39 close notes; marathon → VRS-326                                          |

### Decisions

1. Workspace aggregates existing profiles — Settings strips remain enable/arm.
2. Dry-run never presentation/MIDI-out/lighting-UDP; detail `dry_run_would_execute`.
3. Extend VRS-182 catalogue; `preflightBlocksCore` stays false.
4. Import requires review acceptance; secrets never exported.
5. Sticky automation allow via existing VRS-188 — unit fixtures only.
6. Packaged six-hour Win/mac/Linux → VRS-326 (blocker edge softened).

### Edge cases

Dry-run while Live; armed_only while disarmed; import version mismatch; mid-run entitlement sticky; Core never blocked; lighting unclaimed loopback honesty.

### Test plan

Unit preflight/dry-run/import/conflicts/sticky; virtual-clock reconnect/flood/loss/jump/crash; typecheck/lint/test. No packaged marathon in this ticket.

### Not Blocked / Not Split

MVP Proceed; marathon half already owned by VRS-326.
