# VRS-170 — Select the instrumental tracking strategy

**Ticket:** VRS-170
**Epic:** 31 — Adaptive Lyric Following
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Verdict:** **Proceed** (conservative no-ship / VAD-only)

### Blocker status

| Ticket  | Status   |
| ------- | -------- |
| VRS-135 | Complete |
| VRS-136 | Complete |
| VRS-166 | Complete |

### Scope decision

No packageable onset/chroma/fingerprint musical runtime exists in-repo. Prototyping those families would add packaging/contention risk without a measured win. Ship the typed `MusicalSectionEvidenceProvider` contract + no-op, optionally wire the tracker to a safe-wrapped provider that never mutates presentation, and **REJECT** musical providers for v1. Retain VAD `silence_start` / `silence_end` INSTRUMENTAL behaviour.

### Blast radius

| Area                                 | Change                                                    |
| ------------------------------------ | --------------------------------------------------------- |
| `evidence/musicalSectionEvidence.ts` | Contract, bounds, no-op, safe wrapper, strategy record    |
| `AdaptiveLyricTracker`               | Optional musical provider; soft-poll; ignore under REJECT |
| Tests                                | Provider safety + VAD path unchanged                      |
| Ticket log                           | REJECT decision                                           |

### Overall verdict

**Proceed**

---

## Strategy decision

**Date:** 2026-08-31  
**Decision:** **DO NOT SHIP** a musical section provider in v1
**Retained path:** VAD-only (`silence_start` / `silence_end` → `INSTRUMENTAL` / `REACQUIRING`)

This was not a measured comparison of external runtimes. No candidate package was installed, no
audio was processed, and no packaged-platform RTF/memory/contention benchmark was run. The evidence
supported rejecting an **unmeasured production integration**, not concluding that all external
runtimes were unsuitable. See `scripts/musical-section-benchmark/README.md` for the external survey
and the benchmark required to revisit this decision.

### Candidates considered (not implemented)

| Family                             | Outcome    | Reason                                                  |
| ---------------------------------- | ---------- | ------------------------------------------------------- |
| VAD-only hold/reacquire            | **Retain** | Already in tracker + synthetic `instrumental` fixture   |
| Onset/energy/tempo/change-point    | Reject     | Cannot identify chorus; no measured package in-repo     |
| Chroma / learned embeddings        | Reject     | No locally packageable runtime evaluated                |
| Fingerprint vs rehearsal recording | Reject     | Live key/tempo/arrangement fragility; consent/packaging |

### Platform gaps

No desktop-packaged musical analysis dependency was available to measure RTF/memory/contention against ASR/output. Absence is recorded as a capability gap, not assumed equivalent across platforms.

### Divergence from plan

Skipped feature-family prototypes (steps 2–4) rather than add unused native deps. Shipped typed contract + no-op + tracker safe-poll under REJECT.

---

## Implementation review

**Date:** 2026-08-31  
**Bugbot:** PASS (no bugs)  
**Dimensions:** PASS  
**Overall:** **PASS**

Quality gates: typecheck, lint, musical/adaptive tracker unit tests.

---

## Completion summary

**Merged:** 2026-08-31 as PR #105 (`b5be8d8`).

Shipped typed `MusicalSectionEvidenceProvider` plus a no-op implementation and made the
conservative decision not to ship an unmeasured provider. No external candidate was installed or
benchmarked, so this is not evidence that available runtimes are unsuitable. VAD-only
`INSTRUMENTAL` handling remains the v1 path; the required comparison is documented in
`scripts/musical-section-benchmark/README.md`.
