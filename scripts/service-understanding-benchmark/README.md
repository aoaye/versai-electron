# Service-understanding replay benchmark (VRS-219 / VRS-227)

Deterministic offline harness for service phase, topic, extraction, and note-evidence
evaluation. It does not run live IPC, ASR, Preview/Live mutation, or production recognizer
algorithms (VRS-220+). Synthetic results are regression evidence only.

VRS-227 adds versioned capability gates (`capability-policy.v1.json`, `thresholds.v1.json`).
See [EVALUATION.md](./EVALUATION.md) for consented corpus, packaged OS, fault, and soak procedures.

## Commands

```bash
# Validate canonical fixture byte parity and schema
npm --prefix scripts/service-understanding-benchmark run benchmark:validate

# Full synthetic corpus (default) — deterministic latency/resources
npm run benchmark:service-understanding -- --measurement disabled

# Synthetic harness + capability gate evaluation (VRS-227)
npm run benchmark:service-understanding:gates

# Custom fixture / output
npm run benchmark:service-understanding -- --fixture /path/to/corpus.json --out /tmp/su-reports

# Local consented corpus (never the checked-in fixtures path).
# Prefer scripts/service-understanding-benchmark/local/ (gitignored) for private datasets.
npm run benchmark:service-understanding -- \
  --fixture scripts/service-understanding-benchmark/local/example.json \
  --allow-local-consented \
  --out /tmp/su-local

# Include transcript text in the markdown appendix (redacted by default)
npm run benchmark:service-understanding -- --include-private-text --out /tmp/su-private
```

## Lifecycle

- A factory creates a distinct recognizer for every case.
- Replay requires an accepted reset receipt at `serviceUs = 0` for the case id.
- Factory identity reuse and rejected resets fail the run.
- Events use virtual service µs. At equal times: operator → plan → factual → transcript →
  correction. No wall-clock sleeps.

## Fixture v1

`fixtures/synthetic-corpus.v1.json` must exactly equal
`stableStringify(buildSyntheticCorpus()) + '\n'`. Provenance must record source class, licence/
consent, language, and retention/export policy. CI refuses `local_consented` on the default path.

Scenario classes: `phase_coverage`, `short_transition`, `uncertain`, `corrections`, `gaps`,
`ad_hoc`, `plan_deviation`, `interleave`.

`phase-coverage-sunday` also carries `groundTruthTopics`, `groundTruthFacts`, and
`groundTruthNotes` so Slice B reporters are exercised in CI.

## Metrics

| Family              | Notes                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Phase               | Macro/micro F1, boundary error, churn, dwell, abstention (Slice A)                                                                         |
| Topic               | Boundary F1 + label accuracy when `groundTruthTopics` present; else null                                                                   |
| Extraction          | Evidence-ID precision/recall vs fact windows (stream-overlap heuristic baseline)                                                           |
| Note evidence       | Citation coverage + unsupported claim rate                                                                                                 |
| Latency / resources | `--measurement disabled` → nulls (byte-stable). `runtime` samples wall/CPU/RSS and is **nondeterministic** (same caveats as lyric latency) |

## Capability gates (VRS-227)

| Artifact                               | Role                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| `capability-policy.v1.json`            | Per-capability PASS/BLOCKED/DEFER + procedural DEFER gates + pins                            |
| `thresholds.v1.json`                   | Synthetic regression floors                                                                  |
| `evaluateServiceUnderstandingGates`    | Shared evaluator under `src/shared/serviceUnderstanding/gates/`                              |
| `--evaluate-gates` / `benchmark:gates` | CLI; non-zero when required synthetic regression fails or liveProvisional incorrectly PASSes |

`liveProvisional` is forced **BLOCKED**. Failed interpreted/synthesized gates leave factual Review usable.

## Privacy / consent

- Do not commit private service audio or raw transcripts.
- Local consented corpora stay outside Git and require `--allow-local-consented`.
- `local_consented` provenance must include a non-empty `consent` field.
- Reports redact transcript text by default; pass `--include-private-text` only for local review.
- Checked-in corpus is synthetic CC0-style text only.
- Programmatic helper: `loadLocalConsentedFixture(path, { allowLocalConsented: true })` refuses
  the CI fixtures directory.
