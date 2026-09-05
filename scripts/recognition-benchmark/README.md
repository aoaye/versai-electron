# VRS-279 post-service speaker recognition benchmark

Isolated covering-matrix CLI for **post-service** closed-set speaker
suggestion profile selection. **Selected profile constants live under**
`src/shared/speakerRecognition/recognitionProfile.ts`. This folder holds the
offline harness, procedural corpus, policy/thresholds, and gitignored
reports. `electron-builder.yml` excludes `scripts/recognition-benchmark/**`
from the shipped app. Do not import this folder from `src/main/index.ts`, the
renderer, or preload.

## Decision (read this first)

| Profile               | Verdict     | Why                                                                                            |
| --------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `manual_baseline`     | PASS        | Shipped default — no biometric recognition; reviewer assigns turns in Service Review (VRS-278) |
| `hash_embedding_stub` | DEFER       | Stub — no real speaker representation; demonstrates the adapter shape                          |
| `enrollment_agg_stub` | DEFER       | Same limitation as the hash stub with centroid aggregation                                     |
| `real_model_shipped`  | UNAVAILABLE | No recognition model in the app; packaging + licence + soak is a new ticket                    |

**Selected profile:** `manual_baseline`. **Recognition capability:** BLOCKED.
**Fallback:** `manual_baseline` for every UNAVAILABLE/BLOCKED/DEFER outcome.
**Live recognition:** disabled. **VRS-280 remains blocked** until a real
profile PASSes in an independent ticket.

## Commands (repo root)

```bash
npm run benchmark:recognition -- --validate-only
npm run benchmark:recognition:gates
npm run benchmark:recognition -- --evaluate-gates --out /tmp/recognition
```

Install the nested package once:

```bash
cd scripts/recognition-benchmark && npm install
```

## Corpus

- 8 enrolled speakers × 3 enrolment samples + 4 unknown speakers.
- 24 trials per enrolled speaker + 8 trials per unknown speaker, drawn from a
  procedural condition matrix: mic (`lav | floor | phone | lapel`), room
  (`dry | reverb`), noise (`quiet | noisy`), sessionAge (`sameSession |
nextDay | nextMonth`), language (`english | nonEnglish | codeSwitch`).
- Deterministic generation — no copyrighted speech, no audio files, no
  network. Vectors are 32-D pseudo-embeddings intended only to exercise the
  enrol/score/deleteTemplate contract. Fingerprints are checked in for byte
  parity.

## Adapter contract

Every adapter implements `enroll(speakerId, samples)` /
`score(trial, options)` / `deleteTemplate(speakerId)` /
`deleteAllTemplates()`. Templates never leave harness memory: at the end of
every run the harness calls `deleteAllTemplates()` and asserts
`templatesEmpty()`. The report JSON is scanned for large numeric arrays and
flips `templateVectorLeakedInReport: true` if any is found, which the gate
evaluator treats as a hard privacy failure.

## Privacy

- `privacy/leakGuard.ts` wraps `fetch` and `node:http(s).request` so any
  outbound network attempt during a run flips `leakGuardTripped` in the
  report and exits the CLI non-zero.
- Templates, embeddings, and audio never enter the report / telemetry /
  export path. Deletion is exercised via `deleteAllTemplates()` after every
  adapter.

## Tests

`npm test` covers profile invariants + adapter honesty + gates + privacy +
scoring fixtures via `tests/unit/speakerRecognition/*.test.ts`. CI never
downloads models and never claims packaged OS PASS.
