# VRS-171 — Enable graduated lyric automation

**Ticket:** VRS-171
**Epic:** 31 — Adaptive Lyric Following
**Status:** Complete
**Updated:** 2026-08-31

---

## Design Review

**Date:** 2026-08-31
**Verdict:** **Proceed** (fail-closed ship)

### Blocker status

| Ticket  | Status   |
| ------- | -------- |
| VRS-147 | Complete |
| VRS-168 | Complete |
| VRS-169 | Complete |

### Scope from VRS-169 calibration

| Capability       | VRS-169                  | This ticket                                             |
| ---------------- | ------------------------ | ------------------------------------------------------- |
| Suggestions only | AVAILABLE (uncalibrated) | Remains enabled because every cue is operator-confirmed |
| Auto-select      | BLOCKED                  | Encode deny; settings copy; no Preview mutation         |
| Auto-display     | BLOCKED                  | Encode deny; settings copy; no Live mutation            |

No Preview/Live auto-executor subscriber is wired while levels are BLOCKED. The pure policy + calibration record are the shippable gate so a future PASS only requires updating the record and enabling the executor.

### Blast radius

| Area                                     | Change                                              |
| ---------------------------------------- | --------------------------------------------------- |
| `src/shared/lyricTracking/automation/**` | Calibration record + pure policy + deny executor    |
| `liveSuggestions/automation.ts`          | Availability helpers; dual-gate higher capabilities |
| `AudioSection`                           | Blocked/unavailable copy from calibration           |
| Tests                                    | Policy table + availability                         |

### Edge cases

- Malformed / higher persisted `automationLevel` must not enable auto capabilities
- Policy version / tracker id mismatch → deny
- Non-TRACKING / degraded / OFF → deny (even if a future record says PASS)

### Fixes applied after review

- Policy requires explicit trackerId, policyVersion, health `ACTIVE`, confidence, dwell, and
  song match (no defaulting that would fail-open after a future PASS flip).
- Unit tests simulate PASS via spy and assert missing-input denies.

---

## Implementation review — iteration 1

**Date:** 2026-08-31

| Reviewer   | Verdict                                     |
| ---------- | ------------------------------------------- |
| Bugbot     | PASS (no bugs)                              |
| Dimensions | CHANGES_REQUIRED → fixed fail-open defaults |

## Implementation review — iteration 2

**Overall:** **PASS** (fail-closed ship; auto levels remain BLOCKED)

Quality gates: typecheck, lint, automation unit tests (9).

---

## Completion summary

**Merged:** 2026-08-31 as PR #104 (`c84da47`).

Shipped a versioned VRS-169 capability record, deny-first lyric automation policy/executor, and
settings availability copy. Suggestions Only remains the only enabled level because every cue is
operator-confirmed; its historical synthetic calibration was later invalidated. Auto-select and
auto-display stay BLOCKED until corrected replay and field calibration PASS.
