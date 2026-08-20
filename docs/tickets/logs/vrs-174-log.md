# VRS-174 — Establish the authoritative service clock and clock-mapping contract

**Ticket:** VRS-174
**Epic:** 33 — Professional Stage, Broadcast & Synchronized Media
**Status:** In progress
**Opened:** 2026-08-20

## Design Review

**Date:** 2026-08-20
**Tree:** `vrs-174`
**Verdict:** **Proceed**

### Blast radius

| Module                                             | Why                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **New** `src/shared/serviceClock.ts`               | `ServiceTimeUs`/`ServiceTimeMs`, mapping segments, conversion results                |
| Extend `src/db/serviceClock.ts` + main owner       | Monotonic µs clock per ACTIVE run (performance.now-based, not wall)                  |
| **New** `clock_mapping_segments` table + migration | Append-only mappings tied to `service_runs`                                          |
| Repository + IPC                                   | open/close segment, list, convert helpers (pure in shared)                           |
| Wire VRS-161 run start/end/interrupt               | Clock lifecycle ownership                                                            |
| Adapters                                           | wall, audio samples, media PTS, transcript ms                                        |
| Tests                                              | OS clock jump immunity, discontinuities, gaps, 6h precision, interrupted no-continue |

**Must not:** Decode LTC/MTC (VRS-175); drive slides from timecode; continue clock across restart.

### Interface proposal

```text
ServiceClockOwner (main) — start/stop with service run
ClockMappingRepository — append-only segments
shared convertService↔Source → Ok | Gap | Ambiguous | OutOfRange
```

Internal clock: `performance.now()` origin at run start → integer µs; ms projection for events/UI.

### Edge cases

- Wall clock jump must not move service time
- External source disconnect → gap, not jump
- Interrupted run: clear in-memory clock; no fabricated continuity
- Rate change / seek → close segment + open new; supersedes link

**Verdict:** Proceed.

## Implementation notes

**Date:** 2026-08-20
**Tree:** `vrs-174`

### What shipped

- Shared contract `src/shared/serviceClockMapping.ts`: `ServiceTimeUs` / `ServiceTimeMs` (safe-integer µs),
  `ClockSourceKind`, versioned `ClockMappingSegment`, Zod persistence schemas, pure
  `serviceUsFromSource` / `sourceFromServiceUs` / `closeAndOpenSegment` with
  `GAP` | `AMBIGUOUS` | `OUT_OF_RANGE`.
- Adapters `src/shared/serviceClockAdapters.ts`: wall, audio samples, media PTS, transcript ms.
- Main/db clock owner (`src/db/serviceClock.ts`): `performance.now()` origin at ACTIVE start;
  `nowServiceUs` / `nowServiceMs` / snapshot; cleared on end/interrupt/discard. Wall `runStartedAt`
  is display-only. `getOpenRun` no longer rebinds the origin from wall `startedAt`.
- Migration `0020_clock_mapping_segments.sql` + `clockMappingRepository` (append/close/list/getActive);
  CASCADE on `service_runs` delete.
- IPC `serviceClock:getSnapshot|listMappings|appendMapping|closeMapping` (operator-gated), preload +
  `VersaiServiceClockApi`.

### Tests / quality

- Unit: performance vs Date.now jump, discontinuity close/open, conversion failures, 6h @ 48kHz within
  1 sample, interrupted clock clear, repository cascade, IPC auth/happy path.
- `npm run typecheck` PASS; `npm run lint` PASS; `npm test` 947 passed (1 skipped).

### Gaps / follow-ups

- LTC/MTC decode and live adapters → VRS-175.
- No renderer UI for mapping inspection yet (API only).
- Implementation review gate still required before PR/merge.

## Completion

**Date:** 2026-08-20
**Status:** Complete

VRS-174 shipped the authoritative service clock (`performance.now()` origin), append-only
`clock_mapping_segments`, pure mapping helpers, adapters (including `audioSampleAdapter`), and
operator-gated `serviceClock:*` IPC. Unblocks VRS-141 recording sample→service-time alignment.
