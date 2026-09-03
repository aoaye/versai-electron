# Service-understanding replay benchmark (VRS-219)

Deterministic offline harness for service phase (and later topic/extraction/note) evaluation.
It does not run live IPC, ASR, Preview/Live mutation, or production recognizer algorithms
(VRS-220+). Synthetic results are regression evidence only.

## Commands

```bash
# Validate canonical fixture byte parity and schema
npm --prefix scripts/service-understanding-benchmark run benchmark:validate

# Run heuristic baseline (default)
npm run benchmark:service-understanding -- --measurement disabled

# Custom fixture / output
npm run benchmark:service-understanding -- --fixture /path/to/corpus.json --out /tmp/su-reports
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

## Privacy

Do not commit private service audio or raw transcripts. Local consented corpora stay outside Git;
reports redact transcript text by default (Slice B polish). Checked-in corpus is synthetic CC0-style
text only.
