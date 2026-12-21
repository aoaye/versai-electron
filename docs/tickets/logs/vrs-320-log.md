# VRS-320 — Graduate lyric Auto-select through shadow and canary

**Ticket:** VRS-320
**Epic:** 50 — Live Intelligence Recovery & Calibration
**Status:** In progress
**Updated:** 2026-09-03

---

## Design Review

**Date:** 2026-09-03
**Verdict:** **Proceed** (fail-closed Auto-select gates freeze; keep BLOCKED; no canary)

### Blocker status

| Ticket  | Status   | Relevance                                                                                                                                                                        |
| ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-171 | Complete | Graduated policy/executor scaffold already ships deny-first; Auto-select BLOCKED; suppression/live subscriber deferred until PASS                                                |
| VRS-313 | Complete | Valid replay/metric harness exists; still synthetic-regression, not field shadow evidence                                                                                        |
| VRS-318 | Complete | Fail-closed field freeze: `heldOut.minCaseCount: 0`, `packagedProfiles: []`, empty `listApprovedLyricAutomationCapabilities()`, `evidenceDesignation: synthetic-regression-only` |
| VRS-319 | Complete | Measured REJECT / gate freeze without SELECT while corpus empty — pattern to mirror for Auto-select                                                                              |

### Scope decision

There is **no consented worship corpus**, **no packaged-profile field evidence**, and **no timestamped operator/shadow comparison set**. Running shadow services, enabling a rehearsal canary, or flipping Auto-select toward PASS would invent graduation from absence — the same failure mode VRS-318 / VRS-319 / VRS-216 avoided.

**Recommended ship:** fail-closed **`auto-select-gates.v1.json` freeze** + evaluate helper that never PASS/canary-enable on empty shadow coverage + keep Auto-select **BLOCKED** (capability record + empty approved list). Do **not** wire a live shadow subscriber that could cue Preview, do **not** enable opt-in canary UI, do **not** change Auto-display.

Full shadow tracing, consented rehearsal runs, and canary enablement remain deferred until VRS-318 rights-clean audio + non-empty packaged profiles + operator-action corpora exist (follow-up or later commits after corpus lands).

### 1. Blast radius

| Area                       | Files / modules                                                            | Callers / notes                                                                                     |
| -------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Capability / calibration   | `src/shared/lyricTracking/automation/capabilityRecord.ts`                  | `lyricAutomationPolicy`, `evaluateFieldCalibration`, `liveSuggestions/automation.ts`, settings copy |
| Policy / executor          | `lyricAutomationPolicy.ts`, `lyricAutomationExecutor.ts`                   | Unit tests; **no live subscriber today** while BLOCKED (VRS-171)                                    |
| Field calibration eval     | `evaluateFieldCalibration.ts`                                              | Synthetic/empty → never auto PASS                                                                   |
| Gates (new)                | `scripts/lyric-field-benchmark/auto-select-gates.v1.json`                  | Mirror `field-gates.v1.json` / VRS-319 `provider-gates.v1.json`                                     |
| Capability fixture         | `scripts/lyric-field-benchmark/capability-policy.v1.json` (`vrs320` block) | Already `approvedCapabilities: []`; keep empty under freeze                                         |
| Field gates (consume only) | `field-gates.v1.json` actionCost.autoSelect                                | Thresholds already frozen by VRS-318; Auto-select gates may reference / tighten, not reopen         |
| Benchmark CLI / README     | `scripts/lyric-field-benchmark/`                                           | Extend validate-only to include auto-select gates; no media download                                |
| Eval helper (new/extend)   | shared pure `evaluateAutoSelectGates` (or sibling under automation/)       | CLI + unit tests; never canary-enable on empty                                                      |
| UI / settings              | `AudioSection` / automation availability                                   | Copy stays calibration-blocked; **no canary opt-in control** in this slice                          |
| Presentation / live path   | Preview cue / Take                                                         | **Out of blast radius for fail-closed slice** — executor hooks must not be subscribed               |
| Auto-display / VRS-321     | Independent                                                                | Must remain BLOCKED regardless of Auto-select gate freeze                                           |

Not in blast radius for fail-closed slice: IPC/preload, ASR workers, musical-section SELECT (VRS-319), scripture automation (VRS-216/217), output rendering.

### 2. Duplication check

| Existing                                                                | Reuse vs new                                                                                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-171 `evaluateLyricAutomationDecision` / `tryExecuteLyricAutomation` | **Keep**; do not invent a second Auto-select decision policy. Shadow (when later) must call the same pure function.                               |
| VRS-318 `field-gates.v1.json` + `capability-policy.v1.json`             | **Consume**; add sibling `auto-select-gates.v1.json` for shadow/canary floors — do not overload field-gates with shadow protocol details          |
| VRS-318 `evaluateLyricFieldCalibration`                                 | **Keep** field PASS authority; add separate Auto-select gate evaluator for shadow/canary prerequisites (or extend carefully without mixing roles) |
| VRS-319 `provider-gates` + measured REJECT                              | **Mirror pattern** (empty mins, validate-only, never SELECT/PASS); musical strategy stays independent                                             |
| VRS-216/217 scripture fail-closed scaffolding                           | Analogous: empty approved list + policy/executor deny; scripture did **not** ship live shadow/canary without field PASS — same discipline here    |
| Capability `vrs320.approvedCapabilities: []`                            | **Retain**; do not invent a parallel approved-list source                                                                                         |

### 3. Interface proposal

Explicit types/modules for the fail-closed slice:

1. **`scripts/lyric-field-benchmark/auto-select-gates.v1.json`**
   - Freeze **before** any held-out shadow claim: action-cost ceilings (wrong-song / early-late / churn / stale), minimum services/transitions, confidence bounds, cohorts, dwell/override/reacquisition floors, rollback/kill-switch rules, packaged-platform matrix.
   - Mirror VRS-318/319: `heldOut.minCaseCount: 0` (or equivalent shadow mins = 0), `packagedProfiles: []`, `canaryAllowed: false`, `capabilityPassAllowed: false`.
   - `evidenceDesignation`: e.g. `auto-select-gate-freeze` / `shadow-corpus-unavailable`.
   - `sourceTicket: VRS-320`; consume VRS-318 field gates / capability policy refs.

2. **`evaluateLyricAutoSelectGates(...)`** (shared pure helper)
   - Inputs: shadow service/transition counts, operator correlation coverage, packaged profile results, action-cost tallies.
   - Output: never PASS / never `canaryAllowed` when shadow/held-out/packaged empty or floors unmet.
   - Must not mutate Preview/Live.

3. **Capability record touch (minimal)**
   - Keep `auto_select_slides.status: 'blocked'`; keep `listApprovedLyricAutomationCapabilities()` empty under `synthetic-regression-only` (or extend designation so synthetic/empty-shadow still force `[]`).
   - Update rationale / optional `consumes.autoSelectGates` pointer to `auto-select-gates.v1.json` and note VRS-320 gate freeze (still BLOCKED).
   - Do **not** flip status to `pass` or `available_unvalidated` for Auto-select.

4. **CLI**
   - Extend `npm run benchmark:lyric-field -- --validate-only` (or sibling flag) to validate auto-select gates schema + empty approved/canary flags.
   - Local shadow logs never committed if they contain restricted media/lyrics/identifying data.

5. **Deferred (not this slice)**
   - Shadow-mode tracer correlating production policy decisions to operator Preview actions without mutation.
   - Consented rehearsal shadow runs and reports (wrong-song, early/late, stale, churn, abstention, dwell, override, reacquisition).
   - Opt-in rehearsal canary, live subscriber, rate limits, kill switch UI, session-scoped rollback wiring.
   - Any Preview cue from automation in production settings.

### 4. Edge cases / failure modes

| Mode                                               | Required behaviour                                               |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Empty / missing VRS-318 corpus                     | Gate eval → BLOCKED; no canary                                   |
| Synthetic-only transcript fixtures                 | Insufficient for Auto-select PASS (same as VRS-318)              |
| Claiming shadow PASS without frozen gates file     | Forbidden                                                        |
| Viewing held-out shadow results before gate freeze | Forbidden by ticket discipline; freeze first                     |
| Canary without shadow floors met                   | Forbidden (`canaryAllowed: false` while empty)                   |
| Auto-display enabled via Auto-select path          | Forbidden; capabilities independently gated                      |
| Executor subscribed while BLOCKED                  | Must not happen; fail-closed slice adds no subscriber            |
| Manual suppression / kill switch absent            | Acceptable only while BLOCKED; required before any future canary |
| Policy version / tracker id mismatch               | Existing deny reasons retained (simulated PASS tests)            |
| Packaged resource/failure evidence missing         | Record as unmet gate; do not invent PASS                         |

### 5. Test plan

| Layer                   | Coverage                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                    | `auto-select-gates.v1.json` mins empty / canaryAllowed false; evaluate helper never PASS/canary on empty coverage                                   |
| Unit (existing extend)  | Auto-select still `calibration_not_approved`; executor never calls `cuePreview`/`takeLive`; approved list empty; Auto-display independently blocked |
| Capability fixture      | `capability-policy.v1.json` `vrs320.approvedCapabilities` remains `[]` under freeze designation                                                     |
| Harness                 | `--validate-only` (or extended) exits 0; rejects invalid gates / non-empty approved canary list under freeze                                        |
| Not required this slice | Live shadow e2e, rehearsal canary, operator-action corpus runs, packaged contention under auto-select                                               |

Quality gates: `npm run typecheck`, `npm run lint`, `npm test`.

### 6. Size / split

Ticket as originally written (shadow infrastructure + consented service runs + canary enablement + rollback UI) is **too large and currently unblockable** without corpus/operator evidence. **Do not split into a second ticket yet** if scope is narrowed to the VRS-318-style fail-closed gates freeze (one concern: freeze Auto-select graduation gates and keep BLOCKED). File a follow-up only when consented audio + packaged profiles + operator-action traces exist and shadow/canary is reopened.

### 7. Recommended approach vs VRS-318 / VRS-319

**Yes — ship fail-closed Auto-select gates freeze and keep Auto-select BLOCKED (no canary enablement)**, mirroring VRS-318:

| VRS-318                                              | VRS-319 analogue                     | VRS-320 analogue                                      |
| ---------------------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| `field-gates.v1.json` heldOut=0, packagedProfiles=[] | `provider-gates.v1.json` same floors | `auto-select-gates.v1.json` shadow mins=0, no canary  |
| Empty `approvedCapabilities`                         | Empty `approvedProviders` / REJECT   | Empty Auto-select approval; status BLOCKED            |
| `evidenceDesignation: synthetic-regression-only`     | `corpus-unavailable-reject`          | `auto-select-gate-freeze` / shadow-corpus-unavailable |
| No automation PASS                                   | No musical SELECT                    | No Auto-select canary / no Preview auto cue           |
| Deferred packaged PCM                                | Deferred MIR adapters + audio runs   | Deferred shadow runs + canary wiring                  |

Scripture VRS-216/217 also shipped fail-closed scaffolding without inventing field PASS or live enablement — same discipline.

### Concrete implementation steps (fail-closed)

1. Move ticket to In progress (done at design review); keep this log.
2. Add `scripts/lyric-field-benchmark/auto-select-gates.v1.json` freezing action costs, min services/transitions, confidence bounds, cohorts, rollback/kill-switch rules, with empty shadow/held-out floors and `canaryAllowed: false`.
3. Add/extend validate-only CLI coverage for auto-select gates; update README deferred section.
4. Add `evaluateLyricAutoSelectGates` (or equivalent) that fail-closes on empty shadow/packaged coverage.
5. Minimally update capability record / `capability-policy.v1.json` to point at Auto-select gates and record VRS-320 BLOCKED freeze (approved list stays empty).
6. Extend unit tests; do **not** subscribe executor, do **not** add canary settings, do **not** mutate Preview.
7. Mark original ACs for live shadow runs / canary enablement as deferred until VRS-318 corpus + packaged profiles + operator traces land.
8. Implementation review before PR; Auto-display remains BLOCKED.

### Overall verdict

**Proceed** (fail-closed Auto-select gates freeze; keep BLOCKED; no canary)

## Implementation notes

**Date:** 2026-09-03

Fail-closed Auto-select graduation freeze shipped without canary or Preview mutation:

- Added `scripts/lyric-field-benchmark/auto-select-gates.v1.json` (`canaryAllowed: false`,
  shadow mins 0, empty `packagedProfiles` / `approvedCapabilities`).
- Added `evaluateLyricAutoSelectGates` that never PASS/canary-enable on empty shadow coverage.
- Pointed capability record + `capability-policy.v1.json` at Auto-select gates; VRS-320 block
  remains `blocked` with empty approved list; executor stays unsubscribed.
- Extended validate-only CLI and unit tests; Auto-display unchanged/BLOCKED.

Quality gates: typecheck, lint, lyricFieldCalibration + automation tests, validate-only CLI green.

## Completion Summary

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/166 (merged)

Shipped a fail-closed Auto-select graduation freeze: `auto-select-gates.v1.json` with empty
shadow floors, `canaryAllowed: false`, evaluate helper that never PASS/canary-enable without
shadow evidence, and empty approved capabilities. Auto-select remains BLOCKED; Auto-display
untouched. CI `build-and-test` passed.

## Implementation Review

Not recorded in original log.
