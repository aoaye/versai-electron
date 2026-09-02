## Design Review

**Date:** 2026-09-02  
**Verdict:** Proceed

### Blast radius

| Area             | Files                                                                            |
| ---------------- | -------------------------------------------------------------------------------- |
| Replay           | `src/shared/liveSuggestions/replay/*` (new)                                      |
| Gates / fixtures | `scripts/live-scripture-benchmark/end-to-end-gates.v1.json`, synthetic fixtures  |
| CLI              | `scripts/live-scripture-benchmark/` thin runner                                  |
| Tests            | `tests/unit/liveSuggestions/replay/*`                                            |
| Consumes         | Production `UtteranceAssembler`, `SuggestionTracker`, scripted retrieval results |

### Interface proposal

- Hypothesis/snapshot-entry fixtures with provenance + scenario classes
- Virtual-clock pipeline: stabilizer snapshots → assembler → retrieval stub/engine → tracker → operator/factual outcome
- `end-to-end-gates.v1.json` freezes minimums + stage/e2e tripwires; `automation.* = false`; VRS-216 is threshold authority
- Export `live-scripture-e2e-trace.v1` for VRS-216; never mutate Preview/Live

### Edge cases

Semantic unavailable/late, empty triggers, superseded search generation, operator accept with `liveRefId: null`, wrong-book abstention.

### Test plan

Schema validation, one explicit-ref smoke case through cards + operator, one degraded-semantic diagnosable abstention, gate automation flags false, CLI validate-only.

### Scope note

First slice: hypotheses/snapshot entry + scripted retrieval. PCM/DecodeScheduler arm, held-out corpus counts, and packaged hardware evidence land as follow-up commits on this ticket after gates are frozen.

## Implementation notes

- Shared replay under `src/shared/liveSuggestions/replay/` uses production `UtteranceAssembler` + `SuggestionTracker`.
- CLI: `npm run benchmark:live-scripture` (validate-only / report).
- Nine synthetic development scenario classes; held-out minimum remains 0 until consented fixtures.
- `automation.* = false`; `thresholdAuthority: vrs-216`.

## Implementation Review — final

**Date:** 2026-09-02  
**Verdict:** PASS (CI build-and-test green on PR #161)

## Completion summary

Shipped a virtual-clock live-scripture end-to-end replay harness that drives production
`UtteranceAssembler` and `SuggestionTracker` with scripted retrieval responses.

**Fixtures:** Nine synthetic development scenario classes (explicit, paraphrase, noisy, revised,
long session, wrong-book, semantic unavailable/late, manual override) with licence-safe provenance.

**Gates:** `end-to-end-gates.v1.json` freezes minimums and stage/e2e tripwires; automation remains
disabled; threshold authority stays VRS-216.

**CLI:** `npm run benchmark:live-scripture` validates fixtures and writes VRS-216-compatible traces.

**Deferred:** PCM/DecodeScheduler arm, held-out consented corpus, packaged hardware evidence
(`packagedProfiles` reserved empty).
