# VRS-319 — Benchmark musical-section evidence providers

**Ticket:** VRS-319
**Epic:** 50 — Live Intelligence Recovery & Calibration
**Status:** In progress
**Updated:** 2026-09-03

---

## Design Review

**Date:** 2026-09-03
**Verdict:** **Proceed** (fail-closed measured REJECT / gate freeze without SELECT)

### Blocker status

| Ticket  | Status   | Relevance                                                                                                                                                                            |
| ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| VRS-318 | Complete | Prerequisite; shipped fail-closed field freeze with `heldOut.minCaseCount: 0`, `packagedProfiles: []`, empty approved capabilities — **no consented worship audio corpus available** |
| VRS-170 | Complete | Absence-based REJECT + `MusicalSectionEvidenceProvider` contract already shipped                                                                                                     |

### Scope decision

VRS-318 deferred the packaged/held-out worship corpus that this ticket’s SELECT path requires. Installing candidate MIR runtimes, processing empty local media, or claiming SELECT would invent PASS from absence — the same failure mode VRS-318 / VRS-216 avoided.

**Recommended ship:** fail-closed gate freeze + **measured REJECT** (gates unmet / corpus unavailable), retaining VAD-only / no-op. Do **not** SELECT, do not add production MIR dependencies, do not wire a live provider.

Full candidate adapters, audio runs, contention injection, and SELECT remain deferred until rights-clean VRS-318 audio and non-empty packaged profiles exist (follow-up or later commits on this ticket after corpus lands).

### 1. Blast radius

| Area                    | Files / modules                                                 | Callers                                                                                                 |
| ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Strategy record         | `src/shared/lyricTracking/evidence/musicalSectionEvidence.ts`   | `adaptiveLyricTracker.ts` (`pollMusicalEvidence`, soft-poll); `evidence/index.ts` re-export; unit tests |
| Tracker                 | `src/shared/lyricTracking/tracker/adaptiveLyricTracker.ts`      | Lyric tracking / replay consumers; no Preview/Live mutation today under REJECT                          |
| Benchmark harness (new) | `scripts/musical-section-benchmark/` — today README only        | None yet; mirror `scripts/lyric-field-benchmark/`                                                       |
| Gates / policy (new)    | `provider-gates.v1.json`, optional strategy/capability fixture  | Unit tests + validate-only CLI                                                                          |
| Eval helpers (new)      | shared evaluate/validate modules under lyricTracking or scripts | CLI + tests                                                                                             |
| Automation / UI         | No direct change if REJECT retained                             | VRS-320/321 stay independent; musical SELECT is not their gate                                          |
| Package deps            | **Must stay clean** under fail-closed                           | No Essentia/Meyda/aubio/etc. in app `package.json`                                                      |

Not in blast radius for fail-closed slice: IPC, preload, output rendering, ASR workers, Auto-select/display policy.

### 2. Duplication check

| Existing                                                        | Reuse vs new                                                                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `MusicalSectionEvidenceProvider`, sanitize, safe wrapper, no-op | **Keep**; do not invent a second evidence contract                                                                                             |
| `MUSICAL_SECTION_STRATEGY` REJECT (VRS-170)                     | **Upgrade** rationale/sourceTicket to VRS-319 measured REJECT; do not add a parallel strategy constant                                         |
| `scripts/lyric-field-benchmark/` fail-closed pattern            | **Mirror** structure (gates JSON, validate-only CLI, empty approved list, local/ gitignore) — do not fold musical gates into lyric field-gates |
| `capabilityRecord` / lyric automation                           | **Do not** overload lyric Auto-select PASS for musical SELECT; musical strategy stays its own record                                           |
| README candidate survey                                         | Methodology only; no second survey doc                                                                                                         |

### 3. Interface proposal

Explicit types/modules for the fail-closed slice:

1. **`scripts/musical-section-benchmark/provider-gates.v1.json`**
   - Freeze before any SELECT claim: cohort minimums, held-out improvement floors, latency/RTF/memory/package/contention budgets, platform matrix.
   - Mirror VRS-318: `heldOut.minCaseCount: 0`, `packagedProfiles: []`, `capabilityPassAllowed` / SELECT disallowed while empty.
   - `evidenceDesignation`: e.g. `musical-section-gate-freeze` or `corpus-unavailable-reject`.

2. **`MusicalSectionProviderDecisionRecord`** (extend or version `MUSICAL_SECTION_STRATEGY`)
   - `decision: 'reject'`
   - `retainedPath: 'vad_only'`
   - `sourceTicket: 'VRS-319'`
   - `evidenceDesignation`, `gatesRef`, `approvedProviders: []`, exact provider/runtime/artifact/profile fields (null/empty under REJECT)
   - Rationale citing unmet frozen gates / absent VRS-318 packaged audio (not “runtimes unsuitable”)

3. **`evaluateMusicalSectionProviderGates(...)`** (shared pure helper)
   - Inputs: development/held-out counts, packaged profile results, contention flags.
   - Output: never SELECT when held-out/packaged empty or floors unmet; always fail-closed.

4. **CLI** `npm run benchmark:musical-section -- --validate-only`
   - Validates gates schema / empty approved list; does not download audio or install candidates.

5. **Deferred (not this slice):** offline adapters implementing `MusicalSectionEvidenceProvider` for Essentia.js / Meyda / aubiojs / etc.; SELECT integration behind `isMusicalSectionStrategySelected()`.

### 4. Edge cases / failure modes

| Mode                                          | Required behaviour                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| Empty / missing VRS-318 corpus                | Gate eval → REJECT; no candidate install                                       |
| Synthetic-only transcript fixtures            | Insufficient for SELECT (same as VRS-318)                                      |
| Provider crash / throw / malformed rows       | Existing safe wrapper + sanitize; degrade to VAD; never Preview/Live           |
| Overflow / queue flood                        | Truncate to `MUSICAL_SECTION_MAX_EVIDENCE_PER_POLL`                            |
| AGPL (Essentia) / native packaging            | License + packaging review before any SELECT; fail-closed avoids the issue now |
| Claiming SELECT without held-out improvement  | Forbidden by frozen gates                                                      |
| Future SELECT without contention budgets      | Forbidden; budgets frozen in gates JSON first                                  |
| Wrong-reference / fingerprint false positives | Documented in README; only relevant post-corpus                                |

### 5. Test plan

| Layer                   | Coverage                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit                    | Strategy record = REJECT, `sourceTicket` VRS-319, `approvedProviders` / SELECT false; gates JSON heldOut=0, packagedProfiles=[]; evaluate helper never PASS/SELECT on empty coverage |
| Unit (existing extend)  | no-op, sanitize overflow, safe wrapper throws, tracker VAD path unchanged under REJECT                                                                                               |
| Harness                 | `--validate-only` exits 0; rejects invalid gates / non-empty approved list under freeze designation                                                                                  |
| Not required this slice | Real audio RTF, packaged contention e2e, candidate adapter integration tests                                                                                                         |

Quality gates: `npm run typecheck`, `npm run lint`, `npm test`.

### 6. Size / split

Ticket as originally written (adapters + audio matrix + contention + SELECT) is **too large and currently unblockable** without corpus. **Do not split into a second ticket yet** if scope is narrowed to the VRS-318-style fail-closed freeze (one concern: freeze gates and record measured REJECT). File a follow-up only when consented audio + non-empty packaged profiles exist and SELECT is reopened.

### 7. Recommended approach vs VRS-318

**Yes — ship measured REJECT / fail-closed gate freeze without SELECT**, mirroring VRS-318:

| VRS-318                                              | VRS-319 analogue                             |
| ---------------------------------------------------- | -------------------------------------------- |
| `field-gates.v1.json` heldOut=0, packagedProfiles=[] | `provider-gates.v1.json` same floors         |
| Empty `approvedCapabilities`                         | Empty `approvedProviders` / decision REJECT  |
| `evidenceDesignation: synthetic-regression-only`     | Corpus-unavailable / gate-freeze designation |
| No automation PASS                                   | No musical SELECT                            |
| Deferred packaged PCM                                | Deferred MIR adapters + audio runs           |

### Concrete implementation steps (fail-closed)

1. Move ticket to In progress (done at design review); keep log.
2. Add `scripts/musical-section-benchmark/provider-gates.v1.json` with frozen budgets and empty held-out/packaged SELECT prerequisites; update README status from research-only to gate-freeze.
3. Add validate-only CLI + package script; local media never committed.
4. Version/update `MUSICAL_SECTION_STRATEGY` for VRS-319 measured REJECT (empty approved providers, gates ref, rationale).
5. Add `evaluateMusicalSectionProviderGates` (or equivalent) that fail-closes on empty corpus.
6. Extend unit tests; do **not** add MIR runtime dependencies to the app.
7. Explicitly mark ticket ACs for live candidate runs / SELECT as deferred until VRS-318 corpus + packaged profiles land.
8. Implementation review before PR; no SELECT integration.

### Overall verdict

**Proceed** (fail-closed measured REJECT / gate freeze without SELECT)

## Implementation notes

**Date:** 2026-09-03

Fail-closed musical-section gate freeze shipped without SELECT or MIR deps:

- Added `scripts/musical-section-benchmark/provider-gates.v1.json` (`selectAllowed: false`,
  `heldOut.minCaseCount: 0`, `packagedProfiles: []`, `approvedProviders: []`).
- Added validate-only CLI via `npm run benchmark:musical-section -- --validate-only`.
- Upgraded `MUSICAL_SECTION_STRATEGY` to version 2 / `sourceTicket: VRS-319` measured REJECT with
  `evidenceDesignation: corpus-unavailable-reject` and empty `approvedProviders`.
- Added `evaluateMusicalSectionProviderGates` that never SELECT on empty corpus coverage.
- Extended unit tests; VAD-only / safe-wrapper behaviour retained.

Quality gates: typecheck, lint, musicalSectionEvidence tests, and validate-only CLI green.

## Completion Summary

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/165 (merged)

Shipped a fail-closed musical-section gate freeze: `provider-gates.v1.json` with empty
held-out/packaged SELECT prerequisites, VRS-319 measured REJECT strategy
(`corpus-unavailable-reject`, empty `approvedProviders`), evaluate helper that never SELECT on
empty coverage, and validate-only CLI. No MIR dependencies installed; VAD-only / no-op retained.
CI `build-and-test` passed.

## Implementation Review

Not recorded in original log.
