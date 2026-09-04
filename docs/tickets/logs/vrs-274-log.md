# VRS-274 Log — Verify archive relevance, privacy, scale, and recovery

## Design Review

**Date:** 2026-09-04  
**Verdict:** Proceed — ONE PASS (no slices)  
**Basis:** Explore design brief ([Explore VRS-274 gate scope](deea9a4c-ab42-49d4-a86f-566891f3f472))

### Blast radius

| Area              | Path                                                                                                      | Action                  |
| ----------------- | --------------------------------------------------------------------------------------------------------- | ----------------------- |
| Shared aggregator | `src/shared/serviceArchive/archiveEpic44Gates/{types,evaluateGates,capabilityRecord,failClosed,index}.ts` | Add                     |
| Barrel            | `src/shared/serviceArchive/index.ts`                                                                      | Touch exports           |
| Policy            | `scripts/archive-retrieval-benchmark/epic44-policy.v1.json`, `epic44-thresholds.v1.json`                  | Add                     |
| Platforms         | `scripts/archive-retrieval-benchmark/epic44-platforms/README.md` (+ `local/` gitignore)                   | Add                     |
| Harness           | `scripts/archive-retrieval-benchmark/src/cli.ts`, `src/epic44/aggregator.ts`                              | Touch / Add             |
| npm               | `package.json` — `benchmark:archive-epic44`, `:gates`, `:record-packaged`                                 | Touch                   |
| Tests             | `tests/unit/serviceArchive/archiveEpic44E2E.test.ts`, `archiveEpic44Gates.test.ts`                        | Add                     |
| Docs              | `scripts/archive-retrieval-benchmark/EVALUATION.md`                                                       | Touch Epic 44 checklist |

No new IPC, renderer, hosts, or migrations. Verification epic outside runtime except shared capability record for future hosts.

### Duplication check

- Reuse VRS-268 harness (`scripts/archive-retrieval-benchmark/`) — do not fork a second package.
- Reuse VRS-269–273 unit coverage; the e2e file **composes** ingest/search/maintenance/export primitives and asserts compositional invariants only.
- Mirror VRS-227 gate shape (`capabilityRecord` / `evaluateGates` / `failClosed` / honest packaged DEFER).
- Do not fabricate Win/macOS/Linux packaged PASS in CI; DEFER until `platformRecord.v1.json` is operator-recorded.

### Interface proposal

Capabilities: `ingest` | `retrieval` | `search` | `workspace` | `collections` | `maintenance` | `liveConcurrency` | `review`.

- `Epic44VerificationReport` (v1) — composes retrieval report + e2e booleans + lifecycle/resource metrics + packaged platform records; never embeds private chunk text.
- `evaluateArchiveEpic44Gates({ report, policy, thresholds })` → per-capability PASS/BLOCKED/DEFER + `exitNonZero`.
- `EPIC44_ARCHIVE_CAPABILITY_RECORD` — in-repo defaults mirroring policy.
- Fail-closed: canonical Service Review usable when archive search BLOCKED; lexical/structured fallback when semantic/retrieval BLOCKED.
- Platform recording: `--record-packaged <os>` writes checklist JSON; gate promotes DEFER→PASS only with valid record.

### Edge cases

- Empty corpus / missing large soak → DEFER, not silent PASS.
- Fabricated sqlite_vec / ANN PASS → reject (inherit VRS-268 hard fail).
- Delete race: assert privacy only after cascade + pending search settle.
- Graph inputs absent until VRS-283 — record `graphInputsPresent: false`, not a failure.
- Wall-clock live+search budgets: generous ceiling; do not flake CI.
- Packaged Linux must not auto-PASS from CI `process.platform`.

### Test plan

- Unit: gate evaluator fixtures (PASS / BLOCKED / packaged promote / fabricate reject / fail-closed / capability-record parity).
- E2E: ingest→search→correct; filter + evidence; privacy soak; rebuild after purge; upgrade recovery; low-disk; backup guard; live yield + search budget; emit report snapshot.
- CLI: `benchmark:archive-epic44:gates` exit 0 on synthetic with procedural DEFER.
- `npm run typecheck` / `lint` / `npm test`.

### Scope cuts (intentional)

- No cloud multi-OS CI.
- Large archive soak / ANN packaging remain DEFER (policy).
- Graph privacy assertion owned by VRS-283.
- Speaker / assistant gates → VRS-282 / VRS-289 / VRS-297.

## Progress — 2026-09-04

### Shipped

**Shared (`src/shared/serviceArchive/archiveEpic44Gates/`)**

- `types.ts` — `Epic44CapabilityId` = `ingest|retrieval|search|workspace|collections|maintenance|liveConcurrency|review`;
  `Epic44VerificationReport` v1 (composed from VRS-268 retrieval + e2e summaries + per-OS `Epic44PlatformRecord`);
  `Epic44CapabilityPolicy` + `Epic44Thresholds` shapes; `EPIC44_PACKAGED_OS_IDS`.
- `evaluateGates.ts` — `evaluateArchiveEpic44Gates({ report, policy, thresholds })` produces per-capability
  PASS/BLOCKED/DEFER, per-procedural-gate decisions (`packaged.*`, `largeArchiveSoak`, `annPackagingSoak`,
  `sqliteVecPackaging`, `graphPrivacyGate`), fail-closed summary, and `exitNonZero` with reasons.
- `capabilityRecord.ts` — `EPIC44_ARCHIVE_CAPABILITY_RECORD` mirrors the on-disk policy; parity asserted in unit tests.
- `failClosed.ts` — `evaluateEpic44FailClosed`: canonical Service Review stays usable, lexical/structured fallback
  when `retrieval`/`search` BLOCKED; helper predicates `isReviewUsable` + `isLexicalOrStructuredFallbackAvailable`.
- `index.ts` — barrel; re-exported from `src/shared/serviceArchive/index.ts` (chunker still excluded per VRS-271
  renderer-safety note).

**Policy + platform seam (`scripts/archive-retrieval-benchmark/`)**

- `epic44-policy.v1.json` — v1 freeze; every archive capability PASS; packaged OS DEFER (operator recordable);
  `sqliteVecPackaging=BLOCKED`; `graphPrivacyGate=DEFER` (delegated to VRS-283).
- `epic44-thresholds.v1.json` — v1 synthetic floors (search `recallAt1≥0.8`, filter/evidence 1.0,
  workspace clean rebuild ratio 1.0, `maxSearchLatencyMsWhileAsrBusy=5000`, private text leaks 0).
- `epic44-platforms/README.md` + `.gitignore` for `local/`.
- `src/epic44/aggregator.ts` — `buildEpic44VerificationReport({ retrieval, retrievalEvaluation, platformsDir,
fixturePath })` + `readPackagedRecords` + `emptyPlatformRecordShape` for the `--record-packaged` template.
- `src/cli.ts` — extended with `--epic44`, `--evaluate-epic44-gates`, `--e2e-snapshot`, `--record-packaged <os>`,
  `--operator`, `--build`, `--runtime`, `--epic44-policy`, `--epic44-thresholds`, `--platforms-dir`.
- Root `package.json` — `benchmark:archive-epic44`, `benchmark:archive-epic44:gates`,
  `benchmark:archive-epic44:record-packaged`.
- `EVALUATION.md` — Epic 44 checklist + procedural gate table + operator recording flow (never CI-fabricated).

**Tests**

- `tests/unit/serviceArchive/archiveEpic44Gates.test.ts` (13 tests) — PASS on clean composed report;
  packaged OS DEFER→PASS only with `checklistPass=true`; BLOCK on failing checklist; refuse fabricated
  `sqlite_vector` / `sidecar_ann` PASS in retrieval report; e2e recall / privacy / snippet / live-yield /
  collections leak BLOCKs; policy version drift → exit non-zero; capability record ↔ policy parity.
- `tests/unit/serviceArchive/archiveEpic44E2E.test.ts` — composes real ingest → activate → search →
  filter+evidence → live-yield → future_version audit → atomic rebuild → low-disk fail-closed → backup
  guard refuse → cascade delete privacy soak → rebuild-after-purge no-revive → collections/exports/saved-query
  invariants → emits `epic44-e2e.snapshot.v1.json` (verified to not contain PRIVATE_TEXT or RECON_TEXT_A).

### Findings during implementation

- Fixture drift: the checked-in `fixtures/synthetic-corpus.v1.json` no longer matched
  `stableStringify(buildAllSyntheticCorpora())` (pre-existing on `main`). Regenerated via `--write-fixture`
  so the byte-parity gate passes before the harness runs; the generator itself is unchanged.
- `activateArchiveGeneration` is single-active (across the whole DB), and `buildArchiveGeneration` copies
  unaffected chunks. The e2e "upgrade" step therefore uses a `scoped_rebuild` for the kept run only so it
  does not clear the delete-run's chunks before the privacy soak measures them.
- E2E audit test asserts `future_version` on the **currently active** generation (not an earlier one that
  has been superseded), because `buildArchiveIntegrityReport` iterates chunks in the active generation only.

## Gates

### Implementation review — Iteration 1 (self-composed evidence)

Verdicts recorded per the seven dimensions in `.cursor/rules/agentic-review.mdc`.

| Dimension    | Verdict | Evidence                                                                                                                                                                                                            |
| ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS    | Renderer/live surfaces still fall back to lexical; no new UI. Operator recording path documented in `EVALUATION.md` + `epic44-platforms/README.md`.                                                                 |
| Correctness  | PASS    | Each AC in `vrs-274.md` cites the file that implements it. `benchmark:archive-epic44:gates` exits 0 with capabilities PASS + procedural DEFER.                                                                      |
| Edge cases   | PASS    | Fabricated PASS refused (unit); missing retrieval report BLOCKs; empty e2e summary BLOCKs; low-disk fail-closed; backup guard refuse; future_version drift audit; live yield; policy version drift → exit non-zero. |
| Performance  | PASS    | No renderer/main hot-path changes. Aggregator is offline. `maxSearchLatencyMsWhileAsrBusy` bounded at 5s; e2e measured 250ms budget under `asrBusy=true`.                                                           |
| Testing      | PASS    | Every new behaviour has a Jest test importing production modules; failure paths covered (fabrication, leak, low-disk, backup guard, drift). No copied snippets.                                                     |
| Architecture | PASS    | Shared aggregator lives under `src/shared/serviceArchive/archiveEpic44Gates/`; policy in-repo mirror pattern matches VRS-227; aggregator helper under existing harness (no second package).                         |
| Consistency  | PASS    | Mirrors VRS-227 gate shape (`capabilityRecord` / `evaluateGates` / `failClosed`) and VRS-268 CLI conventions (`--evaluate-gates`, procedural-gate DEFER, honest packaged OS).                                       |

### Quality gate output (2026-09-04, local)

```text
$ npm run typecheck
> tsc --noEmit -p tsconfig.node.json --composite false
> tsc --noEmit -p tsconfig.web.json --composite false
(no output — 0 errors)

$ npm run lint
> eslint --cache .
(no output — 0 errors, 0 warnings)

$ npm test
Test Suites: 1 skipped, 362 passed, 362 of 363 total
Tests:       1 skipped, 2366 passed, 2367 total

$ npm run benchmark:archive-epic44:gates
Fixture valid: fixtures/synthetic-corpus.v1.json (small=48 docs, medium=400 docs)
Wrote reports/archive-retrieval.report.v1.json
Wrote reports/archive-retrieval.report.v1.md
Wrote reports/capability-gates.v1.json
Wrote reports/archive-epic44.report.v1.json
Wrote reports/archive-epic44.gates.v1.json
{
  "exitNonZero": false,
  "capabilities": [
    { "capability": "ingest", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "retrieval", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "search", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "workspace", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "collections", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "maintenance", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "liveConcurrency", "decision": "PASS", "policyDecision": "PASS" },
    { "capability": "review", "decision": "PASS", "policyDecision": "PASS" }
  ],
  "proceduralGates": [
    { "id": "annPackagingSoak", "decision": "DEFER" },
    { "id": "graphPrivacyGate", "decision": "DEFER" },
    { "id": "largeArchiveSoak", "decision": "DEFER" },
    { "id": "packaged.linux", "decision": "DEFER" },
    { "id": "packaged.macos", "decision": "DEFER" },
    { "id": "packaged.windows", "decision": "DEFER" },
    { "id": "sqliteVecPackaging", "decision": "BLOCKED" }
  ],
  "failClosed": { "reviewUsable": true, "lexicalOrStructuredFallbackAvailable": true }
}
EXIT=0
```

### Remaining DEFERs (honest)

- `packaged.windows`, `packaged.macos`, `packaged.linux` — DEFER until an operator writes
  `epic44-platforms/local/<os>.record.v1.json` with every checklist item `true`. The CLI recorder + gate
  promotion path are verified by unit tests; the field walkthrough remains procedural.
- `largeArchiveSoak` — DEFER; run `benchmark:archive-retrieval -- --include-large` on a local box or
  consented corpus and paste RSS / latency / rebuild into the ticket log before promoting.
- `annPackagingSoak` — DEFER (no ANN dependency justified; VRS-268 stub).
- `sqliteVecPackaging` — BLOCKED (independent packaging ticket required; no sqlite-vec in the app).
- `graphPrivacyGate` — DEFER; graph privacy assertion owned by VRS-283.

## Implementation review — iteration 1

**Bugbot:** PASS (no findings).

**Security review:** CHANGES_REQUIRED (1 medium)

- Packaged-OS checklist used JS truthiness (`&&`), so string values like `"false"` could
  promote DEFER→PASS. Fixed: `platformRecordFromShape(raw, expectedOs)` requires
  `schemaVersion === 1`, `os` match, and `typeof checklist[key] === 'boolean'`; invalid
  records are rejected (null). Unit tests cover truthy-string rejection and os mismatch.

### Gates (post-fix)

- Targeted `archiveEpic44Gates` tests including platformRecordFromShape cases.
- Full typecheck / lint / test / `benchmark:archive-epic44:gates` before PR.

## Completion summary

Shipped one-pass PR #191 (`2a5aa6b` merge). Epic 44 verification gate
(`archiveEpic44Gates`) composes VRS-268 retrieval with a Jest e2e soak over
ingest/search/collections/maintenance; fail-closed leaves Service Review usable.
Capabilities ingest/retrieval/search/workspace/collections/maintenance/liveConcurrency/review
PASS on synthetic evidence. Packaged Win/macOS/Linux, large soak, ANN, and graph privacy
remain honest procedural DEFER/BLOCKED (operator record + VRS-283). Security fix:
strict boolean checklist parsing so truthy strings cannot fabricate packaged PASS.

**Epic 44 core path (VRS-267 → VRS-274) is complete.** No further tickets are listed
under Epic 44 in `vrs-master`. Downstream consumers: VRS-283 / VRS-290 / VRS-298.
