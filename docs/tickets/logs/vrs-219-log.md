# VRS-219 — Build the Service Understanding replay and evaluation harness

**Ticket:** VRS-219
**Epic:** 38 — Service Understanding & Reviewed Notes
**Status:** In progress
**Opened:** 2026-09-03

## Design Review

**Date:** 2026-09-03
**Tree:** workspace `versai-electron` on branch `vrs-219` (design review before implementation)
**Blockers:** VRS-138 Complete · VRS-161 Complete · VRS-218 Complete (PR #169)
**Verdict:** **Proceed** (one ticket; scoped first-ship slices — do not invent a new Epic 38 ticket number)

### Blast radius

| Module / area                                        | Why                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New** `src/shared/serviceUnderstanding/replay/**`  | Versioned fixture/label/prediction/metric schemas, virtual-clock runner, adapters, reporters, synthetic corpus builder (mirror `src/shared/lyricTracking/replay/**`)            |
| **New** `scripts/service-understanding-benchmark/**` | CLI, checked-in licence-safe fixtures, README, smoke thresholds, report output paths                                                                                            |
| `package.json`                                       | `benchmark:service-understanding` (+ validate) scripts                                                                                                                          |
| **Adapters only** over existing contracts            | Import — do not fork — `src/shared/serviceEvents.ts`, `src/shared/serviceTranscript.ts`, `src/shared/serviceClockMapping.ts` / `serviceClockAdapters.ts` (esp. `TRANSCRIPT_MS`) |
| Optional plan snapshot shape                         | Thin fixture-local or shared plan-freeze DTO aligned with `services` / `service_items` + run `planId` — no DB writes in this ticket                                             |
| Tests                                                | `tests/unit/serviceUnderstanding/**` — validation, determinism, interval/boundary metrics, provenance gates, adapter parity                                                     |
| Docs                                                 | This log + ticket plan updates if slices diverge; scripts README for consent/local corpora                                                                                      |

**Must not touch in this ticket:**

- Phase/topic recognizer algorithms or thresholds → VRS-220 / VRS-223
- Live IPC, Preview/Live mutation, ASR priority, lyric automation
- New SQLite tables for phases/topics/notes (interpreted persistence stays in later tickets)
- Uploading fixtures or private corpora to the network
- Inventing a second event/transcript type system parallel to VRS-161/218

**Callers / downstream of the harness interface:**

- VRS-220 phase recognizer — must plug into `ServiceUnderstandingRecognizer` (name TBD) without a test-only algorithm
- VRS-223 topic detector — same adapter surface for topic predictions
- VRS-224 / VRS-225 — extraction and note-citation scorers consume harness prediction contracts
- VRS-227 epic gate — reads harness reports for PASS/BLOCKED
- VRS-268 / VRS-275 / VRS-307 — reuse conventions (virtual clock, provenance envelope, stable JSON), not necessarily this corpus

### Duplication check

| Existing                                         | Reuse vs avoid                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VRS-164 `lyricTracking/replay/*`                 | **Reuse pattern**: versioned fixture bundle, virtual clock (no sleeps), production-facing tracker interface + baseline stub, `stableStringify` reports, CI synthetic corpus, local consented path outside Git. **Do not** import lyric scenario classes or interval semantics into service-understanding metrics. |
| `scripts/lyric-following-benchmark`              | **Mirror layout** (`cli`, `fixtures`, `reports`, validate byte-parity). Separate package/script prefix.                                                                                                                                                                                                           |
| `serviceEvents` / `serviceTranscript`            | **Consume as production contracts** in fixtures and adapters. Replay events must validate via existing Zod/`parseServiceEventPayload`; transcript segments use VRS-218 fields (`startServiceUs`/`endServiceUs`, supersession, confidence/language).                                                               |
| Live `serviceClock` (`src/db/serviceClock.ts`)   | **Do not drive CI from wall/`performance.now()`**. Harness owns a virtual service timeline in µs (or ms with explicit conversion helpers). May reuse mapping types/`transcriptMsAdapter` for fixture timing fidelity.                                                                                             |
| `StructuredGenerationProvenanceStore` / lyric SG | **Irrelevant** — harness provenance is fixture metadata + report config versions, not in-memory SG.                                                                                                                                                                                                               |
| VRS-218 `analysis_runs`                          | **Do not require SQLite** for offline replay. Report should _pin_ analysis/config versions as strings the same way live runs will later; optional fixture field for expected analysis-run envelope shape only.                                                                                                    |

**No second copy of event/transcript parsing.** If a fixture field cannot round-trip the production type, the fixture is wrong — fix the fixture, do not simplify the contract.

### Interface proposal

```text
Fixture bundle (JSON / builder)
  → validateFixture (Zod, strict unknown-key rejection)
  → virtualClockRunner merges factual events + transcript segments
       + corrections + optional plan snapshot + operator phase anchors
       ordered by serviceUs (ties: plan/operator before transcript before interpreted)
  → ServiceUnderstandingRecognizer.reset(context) → receipt
  → ingest(event | segment | correction | planCue) → predictions[]
  → reporters score vs versioned labels → stable JSON + Markdown
```

**Named types / modules (proposed):**

| Name                                                                                              | Role                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SERVICE_UNDERSTANDING_FIXTURE_VERSION`                                                           | Schema version constant (start at `1`)                                                                                                             |
| `ServiceUnderstandingFixtureBundle`                                                               | Provenance + cases                                                                                                                                 |
| `ServiceUnderstandingFixtureCase`                                                                 | One replayable service scenario                                                                                                                    |
| `ServiceUnderstandingProvenance`                                                                  | `source`, licence/consent, language, retention/export policy, createdAt                                                                            |
| `ServiceUnderstandingScenarioClass`                                                               | Closed set covering AC: e.g. `phase_coverage`, `short_transition`, `uncertain`, `corrections`, `gaps`, `ad_hoc`, `plan_deviation`, `interleave`, … |
| `ReplayServiceEvent`                                                                              | `{ serviceUs, event: ServiceEvent-shaped payload }` — factual VRS-161 types only in input stream                                                   |
| `ReplayTranscriptSegment`                                                                         | VRS-218 segment fields + optional supersession chain                                                                                               |
| `ReplayPlanSnapshot`                                                                              | Ordered agenda items (id/type/title) optional; null = ad-hoc                                                                                       |
| `ServicePhaseLabel`                                                                               | Closed set matching VRS-220: `PRE_SERVICE`…`MINISTRY`/`OTHER`/`UNCERTAIN` (labels only; no recognizer)                                             |
| `GroundTruthPhaseInterval` / `GroundTruthTopicInterval`                                           | Half-open `[startServiceUs, endServiceUs)` labels                                                                                                  |
| `GroundTruthFactEvidence` / `GroundTruthNoteCitation`                                             | Expected extractable facts and citation spans for later scorers                                                                                    |
| `ServiceUnderstandingRecognizer`                                                                  | Production-facing adapter: `reset`, ingest timeline, emit predictions                                                                              |
| `HeuristicBaselineRecognizer` (or similar)                                                        | Deliberately weak stub for this ticket — proves harness, not quality                                                                               |
| `ServiceUnderstandingPrediction`                                                                  | Phase/topic/extraction/note stubs + confidence + processingLatencyMs + evidence IDs                                                                |
| `replayFixtureCase` / `runServiceUnderstandingHarness`                                            | Runner + aggregate                                                                                                                                 |
| `phaseMetrics` / `topicMetrics` / `extractionMetrics` / `noteEvidenceMetrics` / `resourceMetrics` | Separate reporters; abstention ≠ error                                                                                                             |
| `scripts/service-understanding-benchmark`                                                         | CLI: validate, smoke CI, full corpus, `--fixture` local path, redact-by-default                                                                    |

**Decisions (do not relitigate mid-implementation):**

1. **Measurement gate before algorithms** — same as VRS-164 before VRS-165; VRS-220 must not invent thresholds from live rehearsals alone.
2. **Service µs timeline** — align with VRS-174/218; convert display ms only at edges.
3. **Abstention measured separately** — `UNCERTAIN` / no-topic / no-cite are not folded into accuracy alone.
4. **Stub predictors for unimplemented domains** — harness defines prediction + metric contracts for extraction/notes now; baseline may emit empty/abstain so reporters and fixtures exist before VRS-224/225.
5. **CI only commits licence-safe synthetic fixtures**; local corpora gitignored; reports redact transcript text by default unless `--include-private-text`.

### Edge cases / failure modes

| Case                                        | Required behaviour                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Identical fixture + config                  | Byte-stable interpreted output + metrics JSON (`stableStringify`)                                       |
| Invalid / unknown fixture fields            | Fail validation; CLI exit non-zero                                                                      |
| Tied timestamps                             | Deterministic tie-break (document order: operator/plan → factual event → transcript → correction)       |
| Transcript gaps / null `endServiceUs`       | No fabricated continuity; gap intervals unscored or labelled `GAP`                                      |
| Corrections / superseding segments          | Replay tip resolution matches VRS-218 supersession semantics                                            |
| Retention OFF in a “live” capture envelope  | Fixture may still include segments (offline corpus); do not imply production would have persisted       |
| Ad-hoc service (`planId` null / empty plan) | Case still runs; plan-deviation metrics N/A or explicitly skipped                                       |
| Plan deviation (skip/reorder/add)           | Labels mark expected phase/topic despite plan cues                                                      |
| Short transitions / dwell                   | Boundary error and churn metrics expose flapping vs delayed switch                                      |
| Empty transcript                            | Recognizer may abstain; fixtures cover this                                                             |
| Mixed language / null confidence            | Fixtures include nullable fields; metrics do not assume English-only                                    |
| Private local corpus path                   | Ignored by default CI glob; require consent envelope or refuse to score                                 |
| Resource / latency measurement              | Separate `runtime` vs `disabled` mode like VRS-313 lyric harness — deterministic CI uses disabled       |
| Recognizer factory identity reuse           | Fail the run (VRS-164 pattern)                                                                          |
| Interpreted events in _input_ stream        | Reject or ignore — fixtures feed FACTUAL (+ transcript/plan); predictions are harness output, not input |

### Test plan

- **Unit / schema:** parse valid bundle; reject unknown keys, overlapping labels, negative times, missing provenance fields.
- **Unit / clock:** ordered merge; tie-break; no `setTimeout`/wall sleeps in runner.
- **Unit / adapters:** sample `ServiceEvent` + `TranscriptSegment` round-trip; correction supersession tip; plan snapshot optional.
- **Unit / metrics:** phase macro/micro F1 on tiny labelled windows; boundary error; churn/dwell; abstention vs error split; topic boundary; extraction P/R; note citation coverage + unsupported-claim rate; empty predictions.
- **Unit / determinism:** two harness runs → identical JSON bytes.
- **Unit / corpus coverage:** every required scenario class present in synthetic corpus (map to AC checklist).
- **Unit / privacy:** CI path refuses private source class; redacted report omits raw transcript by default.
- **Integration / CLI smoke:** `npm run benchmark:service-understanding` (or validate) on checked-in corpus exits 0.
- **Quality gates:** `npm run typecheck`, `npm run lint`, `npm test`.

### Size / split advice

Full acceptance (phase + topic + extraction + note + latency + resources + consent tooling + rich corpus) is large but **one concern**: a deterministic evaluation harness over production contracts so Epic 38 can choose algorithms later.

**Do not split into a new ticket number** — VRS-220, VRS-223, VRS-227, VRS-268, VRS-275, and VRS-307 already sequence on VRS-219.

Ship in reviewable slices inside this ticket:

1. **Slice A (first ship):** fixture/provenance schemas; virtual clock + event/transcript/plan adapters; `ServiceUnderstandingRecognizer` + heuristic baseline; phase (+ minimal topic) labels/metrics; synthetic corpus covering AC scenario classes; CI smoke + determinism tests; package script.
2. **Slice B:** extraction + note-evidence reporters and labels; resource metrics; consent/provenance tooling for local datasets; Markdown/JSON report polish; redaction defaults; manual full-corpus command.
3. **Slice C (if needed before Complete):** expand corpus edge cases; pin report versions; document baseline numbers in this log (like VRS-164 lexical baseline).

If Slice A alone fills a PR, open the PR after Slice A with remaining AC tracked here — still one ticket.

### First-ship implementation steps (concrete)

1. Status already → In progress; implement from this log (no feature work in the design-review commit beyond docs).
2. Add `src/shared/serviceUnderstanding/replay/` types + Zod validate + `stableStringify` report helpers.
3. Implement `virtualClockRunner` + `HeuristicBaselineRecognizer` (abstain-heavy is fine).
4. Implement phase metric reporters (F1, boundary, churn, dwell, abstention/calibration) and stub topic metrics.
5. Build licence-safe synthetic corpus covering every AC scenario class; wire `scripts/service-understanding-benchmark`.
6. Add unit tests for validation, determinism, coverage, and adapter contract use.
7. Record baseline report snippet in this log when Slice A runs.
8. Slice B/C → full AC → implementation review (fresh agents per `agentic-review.mdc`).

**Overall verdict:** Proceed — keep one ticket; start with Slice A.

## Slice A progress

**Date:** 2026-09-03

Implemented Slice A modules under `src/shared/serviceUnderstanding/replay/`:

- Versioned fixture/provenance/prediction schemas (v1) with closed scenario classes and VRS-220 phase labels
- `validateFixture` (strict Zod, non-overlapping phase GT, monotonic `serviceUs`, CI refusal of `local_consented`)
- `virtualClockRunner` (operator → plan → factual → transcript → correction; no sleeps)
- `HeuristicBaselineRecognizer` (keyword/plan/event stub; abstain-heavy)
- `phaseMetrics` (macro/micro F1, boundary error, churn, dwell, abstention P/R; topic/extraction/note/resource stubs null)
- Synthetic corpus covering all 8 scenario classes + `scripts/service-understanding-benchmark`
- Unit tests: validation, determinism, scenario coverage, tiny-window metrics, privacy redaction

**Not done (Slice B):** extraction/note-evidence reporters, resource metrics, consent tooling polish, report redaction flags beyond default omission.

Ticket remains **In progress** until Slice B lands — PR opens after Slice A for reviewability.

## PR / Slice A ship

**Date:** 2026-09-03  
**Status:** In review (Slice A). Remaining AC: extraction/note/resource reporters, consent tooling polish.

## Implementation Review — Iteration 1

**Date:** 2026-09-03  
**Overall:** CHANGES_REQUIRED (abstention FP/FN inverted; missing VRS-218 transcript adapter)

### Fixes

1. Swapped abstention FP/FN in `phaseMetrics.scoreSegment` to match VRS-164 lyric semantics; unit tests cover false abstention (FP) and failed abstention (FN).
2. Renamed replay transcript cue to `startServiceUs` and added `toReplayTranscriptSegment` adapter from VRS-218 `TranscriptSegment`.

## Implementation Review — Iteration 2 (Bugbot)

**Date:** 2026-09-03  
**Findings addressed:**

1. Null/sparse predictions now count as phase FN (named truth) or abstention FN (`UNCERTAIN` truth), not uncovered-only.
2. Correction validation requires `supersedesSegmentId` to resolve to a known segment and `startServiceUs >=` superseded start.

## Slice A merged

**Date:** 2026-09-03  
**PR:** https://github.com/aoaye/versai-electron/pull/170

Slice A on `main`. Continuing Slice B on ticket branch `vrs-219`.

## Slice B progress

**Date:** 2026-09-03  
**Status:** In review (Slice B)

Implemented Slice B on branch `vrs-219`:

- `GroundTruthFactEvidence` / `GroundTruthNoteCitation` (+ Zod) on fixture cases; optional
  `predictedFacts` / `predictedNotes` on predictions for future recognizers
- Topic reporters: boundary F1 + label accuracy when `groundTruthTopics` present (else null)
- Extraction reporters: evidence-ID precision/recall via stream-overlap heuristic (or predictedFacts)
- Note-evidence reporters: citation coverage + unsupported claim rate
- Resource metrics: `disabled` → nulls (byte-stable); `runtime` samples RSS/CPU (nondeterministic)
- Consent tooling: `loadLocalConsentedFixture` / `validateLocalConsentedFixture`; refuses CI fixture path;
  `local_consented` still requires consent; CLI `--allow-local-consented`
- Redaction: markdown omits transcript text by default; `--include-private-text` / `includePrivateText`
  appends a private-text appendix
- Synthetic corpus: `phase-coverage-sunday` carries topics + facts + notes
- CLI/README: full-corpus default, new flags documented
- Unit tests for topic/extraction/note/resource/redaction/local consent

**Gates:** `npm run typecheck` pass; `npm run lint` pass (0 warnings); serviceUnderstanding unit
tests 22/22; full `npm test` 2033+ passed (one unrelated lyric p95 latency flake on first full run,
passed on re-run); `benchmark:validate` pass; full-corpus `--measurement disabled` pass.

**Baseline (disabled measurement, heuristic-baseline-v1):** microF1 ≈ 0.998, macroF1 ≈ 0.997,
extraction P/R = 1/1 on labelled case, note citationCoverage/unsupportedClaimRate = 0.5/0.5,
topic labelAccuracy = 0 (baseline emits null topicId), resources null.

## Implementation Review — Iteration 3 (Slice B)

**Date:** 2026-09-03  
**Overall:** CHANGES_REQUIRED → fixed

1. Regenerated `synthetic-corpus.v1.json` via `stableStringify`; prettierignore that fixture so lint-staged cannot rewrite byte parity.
2. Added `scripts/service-understanding-benchmark/local/` to `.gitignore`; README points private corpora there.
3. Re-verified: serviceUnderstanding 22/22, `benchmark --validate-only`, typecheck, lint.

## Implementation Review — Iteration 4 (Bugbot)

**Date:** 2026-09-03

Topic boundary F1: when ground-truth boundaries exist but the recognizer emits none, score **0** (complete miss) instead of null/N/A.

## Completion Summary

**Date:** 2026-09-03  
**PRs:** [#170](https://github.com/aoaye/versai-electron/pull/170) (Slice A), [#171](https://github.com/aoaye/versai-electron/pull/171) (Slice B)

Shipped the Epic 38 evaluation harness:

- Virtual µs clock replay over VRS-161 events + VRS-218 transcripts; `ServiceUnderstandingRecognizer` plug-in surface + heuristic baseline stub
- Phase metrics (F1, boundary, churn, dwell, abstention); topic/extraction/note/resource reporters; synthetic 8-class CI corpus
- Local consented corpus tooling + default transcript redaction; `benchmark:service-understanding`

**Review fixes:** abstention FP/FN, VRS-218 adapter, null-prediction misses, correction supersede validation, fixture byte parity / prettierignore, topic boundary miss → 0 F1.

Unblocks VRS-220 phase recognizer calibration via the harness.
