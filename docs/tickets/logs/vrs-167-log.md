# VRS-167 — Orchestrate live lyric tracking and manual re-anchoring

**Ticket:** VRS-167
**Epic:** 31 — Adaptive Lyric Following
**Status:** In review
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Verdict:** **Proceed**

### Blocker status

| Ticket  | Status   |
| ------- | -------- |
| VRS-161 | Complete |
| VRS-166 | Complete |

### Process placement

**Main-process coordinator** (same ownership as VRS-138 stabilizer). Pure matcher/tracker remain in `src/shared/lyricTracking`. Renderer only binds Live song context at command boundaries and subscribes read-only.

### Blast radius

| Area                                      | Change                                              |
| ----------------------------------------- | --------------------------------------------------- |
| `src/shared/lyricTracking/coordinator/**` | Lifecycle, health, queues, session                  |
| `src/main/lyricTracking/` + IPC handlers  | Singleton wiring, snapshot broadcast                |
| `serviceEvents.ts` + repository           | INTERPRETED lyric tracker event types               |
| `goLiveSequences` / instrumentation       | Bind/unbind Live song context                       |
| Preload / `versaiApi`                     | `lyricTracking` read-only API                       |
| Tests                                     | Lifecycle, ordering, backpressure, no Live mutation |

### Interface proposal

- `LyricTrackingHealth`: `OFF | STARTING | ACTIVE | DEGRADED | ERROR`
- `LyricTrackingSessionSnapshot` — health + tracker snapshot + song/run ids
- `LyricTrackingCoordinator` — `bindLiveSong`, `ingestFactualEvent`, `ingestTranscript`, `stop`
- Bounded provisional coalesce queue + ordered factual queue
- Async best-effort INTERPRETED event append (never blocks Live)

### Edge cases

Preview never binds; non-song items ignored; lyric revision mismatch → DEGRADED/reset; OOO factual ignored by tracker; DB append failure does not stop in-memory tracking; restart requires fresh bind (no stale position resume).

### Overall verdict

**Proceed** — coordinator owns lifecycle; no AI presentation mutations.

---

## Implementation notes

- Live bind is triggered from `recordLiveTransition` via `syncLyricTrackingForLiveItem` (library song id parsed from agenda item id). Preview paths never call it.
- Tracker clock is a coordinator-owned monotonic `logicalMs` so service-clock factual events and wall-delta transcripts do not trip OOO ignores after bind; rebinds advance the clock instead of resetting to 0.
- Bind awaits before factual append; `initialSlideId` seeds the take slide. Queues clear on bind/unbind.
- Transcription stop soft-degrades the session (`degrade('transcription_stopped')`); song/service end and run discard fully stop.
- Renderer IPC cannot append INTERPRETED levels or lyric tracker event types (main-only persist).
- Suggestion UI remains VRS-168.

---

## Implementation Review

### Iteration 1 — 2026-08-31

**Verdict:** **CHANGES_REQUIRED** — take/bind race dropped anchors; IPC allowed forged INTERPRETED; AC over-claimed.

### Iteration 2 — 2026-08-31

**Changes:** bind-before-append + `initialSlideId`; IPC INTERPRETED reject; AC narrowed; STATE_CHANGED dedupe.

**Verdict:** **CHANGES_REQUIRED** — stale queues / OOO reset on song switch.

### Iteration 3 — 2026-08-31

**Changes:** `clearQueuedWork` on bind/unbind; monotonic reset clock across rebinds; reject lyric event types on IPC; song-switch test.

**Quality gates:** typecheck 0; lint 0; test 1432 passed (1 skipped).

**Bugbot:** high — take race (fixed). **Security:** medium — INTERPRETED IPC forge (fixed).

**Verdict:** **PASS**

---

## Completion Summary

Merged via [PR #101](https://github.com/aoaye/versai-electron/pull/101) into `main` (`0264b99`).

Shipped a main-process `LyricTrackingCoordinator` with Live-only bind from `recordLiveTransition`, factual + stabilized transcript ingest through bounded queues, take seeding via `initialSlideId`, soft-degrade on transcription stop, and async INTERPRETED persistence. Renderer gets a read-only snapshot API; Preview never starts tracking. Review fixed take/bind race, INTERPRETED IPC forge, and song-switch OOO reset.

---
