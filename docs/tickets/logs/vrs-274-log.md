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
