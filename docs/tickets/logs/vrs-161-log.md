# VRS-161 — Establish an authoritative service event stream

**Ticket:** VRS-161
**Epic:** 31 — Adaptive Lyric Following
**Status:** In progress
**Opened:** 2026-08-20

## Design Review

**Date:** 2026-08-20
**Tree:** `vrs-161` worktree
**Verdict:** **Proceed**

### Blast radius

| Module                                                   | Why                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| **New** `src/shared/serviceEvents.ts`                    | Run/event unions, payload schemas, clock helpers                  |
| `src/db/schema.ts` + migration `0018`                    | `service_runs`, `service_events`                                  |
| **New** `src/db/repositories/serviceEventRepository.ts`  | Run lifecycle, transactional append, list                         |
| **New** `src/main/serviceEvents/serviceClock.ts`         | App-owned `start_ms` from run wall start                          |
| **New** `src/main/ipc/handlers/serviceEvents.ts`         | Zod + operator gate + wrapHandler                                 |
| `registerIpcHandlers`, preload, `versaiApi.ts`           | `VersaiServiceEventsApi` surface                                  |
| **New** `src/renderer/src/stores/serviceEventStore.ts`   | openRun, fallback notice, elapsed, IPC wrappers                   |
| `useAppBoot.ts`                                          | `getOpenRun` after settings; INTERRUPTED notice                   |
| `WorkspaceHeader.tsx` + `App.tsx`                        | Start/End/Discard + elapsed + overflow                            |
| `goLiveSequences.ts`, `presentationStore`, `outputStore` | Factual instrumentation (fire-and-forget)                         |
| **New** instrumentation helper                           | Song boundaries, OPERATOR_ACTION + result batches                 |
| `main/index.ts`                                          | `markInterruptedOnStartup` after DB init                          |
| Tests                                                    | Repository, IPC, live instrumentation, migration, e2e/integration |

**Must not:** VRS-174 clock mapping tables; recording (141); multichannel (180); SQLite work on render path.

### Duplication check

- No existing service-run or presentation-history tables. Plan tables (`services` / `service_items`) stay plan-only.
- Reuse VRS-098 `wrapHandler` + operator-sender gate pattern from transcription.
- Instrument shared VRS-094 command paths rather than Zustand subscriptions.

### Interface proposal

```text
Renderer serviceEventStore / go-live instrumentation
  → serviceEvents:* IPC (validated)
Main handlers (operator-only)
  → serviceEventRepository + serviceClock
SQLite service_runs / service_events
```

- `startRun` / `endRun` / `discardRun` / `getOpenRun` / `append` / `appendBatch` / `list`
- Payloads versioned; this ticket emits `FACTUAL` only
- Sequence allocated inside the same transaction as insert

### Edge cases

- Second ACTIVE run rejected with operator-visible error
- Append on ENDED rejected; INTERRUPTED readable but not appendable until ended/discarded or new EXPLICIT end path
- Preview / plan edit never starts a run or emits presentation events
- Failed Live transition does not create fallback run
- Crash: ACTIVE → INTERRUPTED on startup; no manufactured SERVICE_ENDED
- Discard requires explicit confirmation in UI
- Concurrent appends: gap-free sequence via transactional max(sequence)+1
- Corrections only via `supersedes_event_id` append
- Interrupted clock: do not continue; archived `start_ms` only until a new ACTIVE run

### Test plan

- Unit: repository sequence uniqueness, sequential appends, immutability/supersede, dual-active reject, end blocks append, interrupted recovery
- Unit: goLive / instrumentation — preview ignored; live emits; song boundaries
- Unit: IPC unauthorized + happy path
- Migration via `createTestDatabase` on empty + preexisting content
- Integration: markInterrupted + reopen preserves order
- E2E: start → live → end → restart → list same order (or note if Electron headless blocked)

**Verdict:** Proceed.

## Implementation notes

- Shared `serviceEvents` types + Zod payloads; Drizzle `service_runs` / `service_events` + migration `0018`.
- Repository: transactional start/end/discard/appendBatch, gap-free sequence, `markInterruptedOnStartup`.
- IPC `serviceEvents:*` (operator-gated) + preload + `serviceEventStore` + WorkspaceHeader Start/End/Discard.
- Live instrumentation on go-live sequences, presentation next/prev, output mode; preview stays silent.
- `ensureServiceRunForLive` hydrates when renderer store is desynced from an already-ACTIVE main run.
- Quality gates: typecheck OK; jest 915 passed; e2e `service-events` passed after build.

## Implementation Review

### Iteration 1 — Bugbot + independent seven-dimension review

**Verdict:** CHANGES_REQUIRED

Findings addressed:

1. `startRun` now rejects existing `ACTIVE` **or** `INTERRUPTED` open runs (single-open invariant).
2. `ensureServiceRunForLive` refuses to start over `INTERRUPTED` and surfaces the recovery notice.
3. Ending an `INTERRUPTED` run stamps `SERVICE_ENDED.start_ms` at the last archived event `start_ms` (no downtime inflation).
4. `recordLiveSlideChange` awaits `ensureServiceRunForLive` so early next/prev after FIRST_LIVE is not dropped.
5. `setLiveOutputText` records clear→live `OUTPUT_MODE_CHANGED`.
6. Concurrent append + interrupted-gate regression tests added.

**Design note (not wired):** auto `transcription.start` on capture enable is not an explicit service boundary; `ensureServiceRunForFallback('TRANSCRIPTION'|'RECORDING')` remains for VRS-141 / an explicit start path so rehearsal capture does not silently open runs.

### Iteration 2 — re-verify after fixes

Quality gates: focused suites + full `npm test` (919 passed) + CI on PR #62 green.

**Overall:** PASS after fixes. Merged to `main` as PR #62 (`d7a37c6`).

## Completion summary

Shipped the authoritative service event stream for live services:

- SQLite `service_runs` / `service_events` with migration `0018`, transactional sequencing, interrupt-on-startup, and discard cascade.
- Operator IPC + preload API; WorkspaceHeader Start/End/Discard with elapsed time and fallback notices.
- Live instrumentation for takes, slide advances, song boundaries, and output modes (preview remains silent).
- Single-open-run invariant (ACTIVE or INTERRUPTED); interrupted end stamps use last archived `start_ms`.
- Unit/IPC/instrumentation coverage plus e2e start→live→end→restart persistence.

Issues resolved during implementation review: dual open runs after interrupt, inflated interrupted end timestamps, dropped early slide events, and clear→live mode omission.

PR: https://github.com/aoaye/versai-electron/pull/62
