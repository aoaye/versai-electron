# VRS-321 — Gate lyric Auto-display on audience-safe evidence

**Ticket:** VRS-321
**Epic:** 50 — Live Intelligence Recovery & Calibration
**Status:** In progress
**Updated:** 2026-09-03

---

## Design Review

**Date:** 2026-09-03
**Verdict:** **Proceed** (fail-closed Auto-display gates freeze; keep BLOCKED; no Live canary)

### Blocker status

| Ticket  | Status   | Relevance                                                                                                                                                       |
| ------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-171 | Complete | Graduated policy/executor scaffold already ships deny-first; Auto-display BLOCKED; Take subscriber deferred until PASS                                          |
| VRS-313 | Complete | Valid replay/metric harness exists; still synthetic-regression, not field/Live-shadow evidence                                                                  |
| VRS-318 | Complete | Fail-closed field freeze: empty held-out/packaged, empty `listApprovedLyricAutomationCapabilities()`, `evidenceDesignation: synthetic-regression-only`          |
| VRS-320 | Complete | Fail-closed Auto-select freeze: `canaryAllowed=false`, empty shadow floors, Auto-select still BLOCKED — **no canary, no Preview mutation, no Auto-select PASS** |

### Scope decision

There is **no consented worship corpus**, **no Auto-select PASS**, **no packaged-profile field evidence**, and **no Live-shadow / Take-outcome comparison set**. VRS-320 deliberately left Auto-select BLOCKED. Running Live-shadow services, enabling a rehearsal Auto-display canary, or flipping Auto-display toward PASS would invent **audience-visible** graduation from absence — a stricter failure mode than the VRS-318 / VRS-319 / VRS-320 freezes already avoided for Preview-only paths.

**Recommended ship:** fail-closed **`auto-display-gates.v1.json` freeze** + evaluate helper that never PASS/canary-enable on empty Live-shadow coverage (and never while Auto-select remains unmet) + keep Auto-display **BLOCKED** (capability record + empty `vrs321.approvedCapabilities`). Do **not** wire a Live-shadow subscriber that could Take, do **not** enable opt-in Live canary UI, do **not** invent Auto-select PASS as a side effect.

Full Live-shadow tracing, consented rehearsal runs, and canary enablement remain deferred until VRS-318 rights-clean audio + non-empty packaged profiles + Auto-select PASS (VRS-320 follow-up) + operator Take-outcome corpora exist.

### 1. Blast radius

| Area                      | Files / modules                                                            | Callers / notes                                                                                     |
| ------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Capability / calibration  | `src/shared/lyricTracking/automation/capabilityRecord.ts`                  | `lyricAutomationPolicy`, `evaluateFieldCalibration`, `liveSuggestions/automation.ts`, settings copy |
| Policy / executor         | `lyricAutomationPolicy.ts`, `lyricAutomationExecutor.ts`                   | Unit tests; **no live Take subscriber today** while BLOCKED (VRS-171); `takeLive` only on allow     |
| Field / Auto-select eval  | `evaluateFieldCalibration.ts`, `evaluateLyricAutoSelectGates.ts`           | Consume; do not reopen VRS-318/320 floors                                                           |
| Gates (new)               | `scripts/lyric-field-benchmark/auto-display-gates.v1.json`                 | Mirror `auto-select-gates.v1.json` with stricter audience floors                                    |
| Capability fixture        | `scripts/lyric-field-benchmark/capability-policy.v1.json` (`vrs321` block) | Already `approvedCapabilities: []`; extend with freeze flags; keep empty                            |
| Field / Auto-select gates | `field-gates.v1.json`, `auto-select-gates.v1.json`                         | Consume / tighten for Live; do not reopen Auto-select canary                                        |
| Benchmark CLI / README    | `scripts/lyric-field-benchmark/`                                           | Extend validate-only for auto-display gates; no media download                                      |
| Eval helper (new)         | shared pure `evaluateLyricAutoDisplayGates` under automation/              | CLI + unit tests; never canary-enable on empty; never invent Live mutation                          |
| UI / settings             | AudioSection / automation availability                                     | Copy stays calibration-blocked; **no Live canary opt-in control** in this slice                     |
| Presentation / live path  | Take / audience output                                                     | **Out of blast radius for fail-closed slice** — executor Take hooks must not be subscribed          |
| Auto-select / VRS-320     | Independent                                                                | Remains BLOCKED; Auto-display freeze must not flip Auto-select                                      |

Not in blast radius for fail-closed slice: IPC/preload, ASR workers, musical-section SELECT (VRS-319), scripture automation (VRS-216/217), output rendering, Preview cue path (except proving it stays untouched).

### 2. Duplication check

| Existing                                                                | Reuse vs new                                                                                                                                       |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-171 `evaluateLyricAutomationDecision` / `tryExecuteLyricAutomation` | **Keep**; do not invent a second Auto-display decision policy. Future Live-shadow must call the same pure function with `action: 'auto_display'`.  |
| VRS-320 `auto-select-gates.v1.json` + `evaluateLyricAutoSelectGates`    | **Mirror pattern**; add sibling `auto-display-gates.v1.json` + `evaluateLyricAutoDisplayGates` — do not overload Auto-select gates with Live rules |
| VRS-318 `field-gates.v1.json` + `capability-policy.v1.json`             | **Consume**; field PASS authority unchanged; extend `vrs321` block only                                                                            |
| Capability `vrs321.approvedCapabilities: []`                            | **Retain**; do not invent a parallel approved-list source                                                                                          |
| VRS-216/217 scripture fail-closed scaffolding                           | Analogous: empty approved list + policy/executor deny without live enablement                                                                      |

### 3. Interface proposal

Explicit types/modules for the fail-closed slice:

1. **`scripts/lyric-field-benchmark/auto-display-gates.v1.json`**
   - Freeze **before** any Live-shadow claim: stricter action-cost ceilings (wrong-song / early-late / unauthorized take / instrumental / stale), future floors (`minEligibleActionOpportunities: 300` as declared target, service/platform cohorts, one-sided 95% audience-error UCB), rollback/kill-switch/incident rules, packaged-platform matrix.
   - Mirror VRS-320: Live-shadow/held-out mins = 0, `packagedProfiles: []`, `canaryAllowed: false`, `liveShadowSubscriberAllowed: false`, `liveMutationAllowed: false`, `capabilityPassAllowed: false`.
   - `evidenceDesignation`: e.g. `auto-display-gate-freeze` / `live-shadow-corpus-unavailable`.
   - `sourceTicket: VRS-321`; consume field gates + Auto-select gates + capability policy refs.
   - Explicit independence: Auto-select PASS is a prerequisite for future canary, not granted by this freeze.

2. **`evaluateLyricAutoDisplayGates(...)`** (shared pure helper)
   - Inputs: Live-shadow service/action counts, Take-outcome correlation coverage, packaged profile results, action-cost tallies, `canaryAllowedByGates`, optional Auto-select gate status.
   - Output: never PASS / never `canaryEnabled` when Live-shadow/held-out/packaged empty, floors unmet, or Auto-select still blocked/empty.
   - Must not mutate Preview/Live.

3. **Capability record touch (minimal)**
   - Keep `auto_display_lyrics.status: 'blocked'`; keep `listApprovedLyricAutomationCapabilities()` empty under `synthetic-regression-only`.
   - Add `consumes.autoDisplayGates` → `auto-display-gates.v1.json`; update Auto-display rationale to note VRS-321 gate freeze (still BLOCKED).
   - Do **not** flip status to `pass` or `available_unvalidated` for Auto-display; do **not** change Auto-select status.

4. **`capability-policy.v1.json` `vrs321` block**
   - Extend like `vrs320`: `canaryAllowed: false`, `liveShadowSubscriberAllowed: false`, `liveMutationAllowed: false`, `autoDisplayGates` pointer, `status: 'blocked'`, `evidenceDesignation` matching gates file; `approvedCapabilities: []`.

5. **CLI**
   - Extend `npm run benchmark:lyric-field -- --validate-only` to validate auto-display gates schema + empty approved/canary/live-mutation flags + evaluate helper BLOCKED.
   - Local Live-shadow logs never committed if they contain restricted media/lyrics/identifying data.

6. **Deferred (not this slice)**
   - Live-shadow tracer correlating production Auto-display policy decisions to operator Takes without mutation.
   - Consented rehearsal Live-shadow runs and reports (wrong-song, early/late, unauthorized take, instrumental, stale, disconnect, override, kill switch).
   - Opt-in Live rehearsal canary, Take subscriber, rate limits, kill switch UI, session-scoped rollback wiring.
   - Any audience-visible Live change from automation in production settings.

### 4. Edge cases / failure modes

| Mode                                                     | Required behaviour                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| Empty / missing VRS-318 corpus                           | Gate eval → BLOCKED; no canary                                     |
| Auto-select still BLOCKED (VRS-320 freeze)               | Auto-display must remain BLOCKED; no Live canary                   |
| Synthetic-only transcript fixtures                       | Insufficient for Auto-display PASS                                 |
| Claiming Live-shadow PASS without frozen gates file      | Forbidden                                                          |
| Viewing held-out Live-shadow results before gate freeze  | Forbidden by ticket discipline; freeze first                       |
| Canary without Live-shadow floors met                    | Forbidden (`canaryAllowed: false` while empty)                     |
| Auto-display enabled via Auto-select path                | Forbidden; capabilities independently gated                        |
| Executor Take subscribed while BLOCKED                   | Must not happen; fail-closed slice adds no subscriber              |
| Manual override / kill switch absent                     | Acceptable only while BLOCKED; required before any future canary   |
| Output disconnect / degraded tracker                     | Deferred rehearsal; freeze must require incident/rollback criteria |
| Policy version / tracker id mismatch                     | Existing deny reasons retained (simulated PASS tests)              |
| Packaged resource/failure evidence missing               | Record as unmet gate; do not invent PASS                           |
| Suggestions / Auto-select behaviour on Auto-display fail | Must remain independently usable / independently BLOCKED           |

### 5. Test plan

| Layer                   | Coverage                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                    | `auto-display-gates.v1.json` mins empty / canaryAllowed false / liveMutationAllowed false; evaluate helper never PASS/canary on empty coverage             |
| Unit (existing extend)  | Auto-display still `calibration_not_approved`; executor never calls `takeLive`; approved list empty; Auto-select independently blocked; Suggestions usable |
| Capability fixture      | `capability-policy.v1.json` `vrs321.approvedCapabilities` remains `[]` under freeze designation; freeze flags false                                        |
| Harness                 | `--validate-only` exits 0; rejects invalid gates / non-empty approved Live-canary list under freeze                                                        |
| Not required this slice | Live-shadow e2e, rehearsal canary, Take-outcome corpus runs, packaged contention under auto-display                                                        |

Quality gates: `npm run typecheck`, `npm run lint`, `npm test`.

### 6. Size / split

Ticket as originally written (Live-shadow infrastructure + consented service runs + rehearsal canary + disconnect/override matrix + ≥300 opportunity evidence) is **too large and currently unblockable** without corpus, Auto-select PASS, and Take-outcome evidence. **Do not split into a second ticket yet** if scope is narrowed to the VRS-320-style fail-closed gates freeze (one concern: freeze Auto-display graduation gates and keep BLOCKED). File a follow-up only when consented audio + packaged profiles + Auto-select PASS + Live-shadow/Take corpora exist and Live canary is reopened.

### 7. Recommended approach vs VRS-318 / VRS-320

**Yes — ship fail-closed Auto-display gates freeze and keep Auto-display BLOCKED (no Live canary)**, mirroring VRS-320:

| VRS-318                                              | VRS-320                                              | VRS-321 analogue                                                |
| ---------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- |
| `field-gates.v1.json` heldOut=0, packagedProfiles=[] | `auto-select-gates.v1.json` shadow mins=0, no canary | `auto-display-gates.v1.json` Live-shadow mins=0, no Live canary |
| Empty `approvedCapabilities`                         | Empty Auto-select approval; status BLOCKED           | Empty Auto-display approval; status BLOCKED                     |
| `evidenceDesignation: synthetic-regression-only`     | `shadow-corpus-unavailable`                          | `live-shadow-corpus-unavailable` / auto-display-gate-freeze     |
| No automation PASS                                   | No Auto-select canary / no Preview auto cue          | No Auto-display canary / no Take auto mutation                  |
| Deferred packaged PCM                                | Deferred shadow runs + canary wiring                 | Deferred Live-shadow + rehearsal canary (post Auto-select PASS) |

Scripture VRS-216/217 also shipped fail-closed scaffolding without inventing field PASS or live enablement — same discipline, with higher audience cost if violated here.

### Concrete implementation steps (fail-closed)

1. Move ticket to In progress (done at design review); keep this log.
2. Add `scripts/lyric-field-benchmark/auto-display-gates.v1.json` freezing stricter audience thresholds, future ≥300 opportunity / cohort / 95% UCB floors, rollback/kill-switch/incident rules, with empty Live-shadow/held-out floors and `canaryAllowed: false` / `liveMutationAllowed: false`.
3. Add/extend validate-only CLI coverage for auto-display gates; update README deferred section.
4. Add `evaluateLyricAutoDisplayGates` (mirror `evaluateLyricAutoSelectGates`) that fail-closes on empty Live-shadow/packaged coverage and never enables canary while Auto-select unmet.
5. Minimally update capability record / `capability-policy.v1.json` `vrs321` block to point at Auto-display gates and record VRS-321 BLOCKED freeze (approved list stays empty).
6. Export helper from `automation/index.ts`; extend unit tests; do **not** subscribe executor Take, do **not** add Live canary settings, do **not** mutate Live.
7. Mark original ACs for Live-shadow runs / rehearsal canary / held-out evidence as deferred until VRS-318 corpus + Auto-select PASS + Take corpora land.
8. Implementation review before PR; Suggestions remain available_unvalidated; Auto-select remains independently BLOCKED.

### Overall verdict

**Proceed** (fail-closed Auto-display gates freeze; keep BLOCKED; no Live canary)

## Implementation notes

**Date:** 2026-09-03

Fail-closed Auto-display graduation freeze shipped without Live canary or Take mutation:

- Added `scripts/lyric-field-benchmark/auto-display-gates.v1.json` (`canaryAllowed: false`,
  Live-shadow mins 0, future ≥300 eligible opportunities, empty `packagedProfiles` /
  `approvedCapabilities`, `requiresAutoSelectPass: true`).
- Added `evaluateLyricAutoDisplayGates` that never PASS/canary-enable without Live-shadow coverage
  and Auto-select PASS.
- Pointed capability record + `capability-policy.v1.json` at Auto-display gates; VRS-321 block
  remains `blocked` with empty approved list; executor stays unsubscribed for Take.
- Extended validate-only CLI and unit tests; Suggestions stay available_unvalidated; Auto-select
  remains independently BLOCKED.

Quality gates: typecheck, lint, lyricFieldCalibration + automation tests, validate-only CLI green.

## Completion Summary

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/167 (merged)

Shipped a fail-closed Auto-display graduation freeze: `auto-display-gates.v1.json` with empty
Live-shadow floors, `canaryAllowed: false`, future ≥300 eligible opportunities,
`requiresAutoSelectPass: true`, and evaluate helper that never PASS/canary-enable without
audience-safe evidence. Auto-display remains BLOCKED; Suggestions stay available_unvalidated;
Auto-select remains independently BLOCKED. CI `build-and-test` passed.

## Implementation Review

Not recorded in original log.
