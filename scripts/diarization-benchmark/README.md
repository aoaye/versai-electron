# VRS-275 post-service diarization benchmark

Isolated covering-matrix CLI for **post-service** speaker diarization profile
selection. **Selected profile constants live under**
`src/shared/speakerDiarization/diarizationProfile.ts`. This folder holds the
offline harness, procedural corpus, policy/thresholds, and gitignored reports.
`electron-builder.yml` excludes `scripts/diarization-benchmark/**` from the
shipped app. Do not import this folder from `src/main/index.ts`, the renderer,
or preload.

## Decision (read this first)

| Profile                    | Verdict     | Why                                                                         |
| -------------------------- | ----------- | --------------------------------------------------------------------------- |
| `manual_baseline`          | PASS        | Shipped default — reviewer assigns turns in Service Review (VRS-278)        |
| `energy_vad_heuristic`     | DEFER       | Reuses `EnergyVad` timing to segment; cannot cluster speakers               |
| `agglomerative_local_stub` | DEFER       | Local hash-embedding + agglomerative clustering; not a real speaker model   |
| `real_model_shipped`       | UNAVAILABLE | No diarization model in the app; packaging + licence + soak is a new ticket |

**Selected profile:** `manual_baseline`. **Fallback:** `manual_baseline` for
every UNAVAILABLE/BLOCKED/DEFER outcome. **Live diarization:** disabled.

## Commands (repo root)

```bash
npm run benchmark:diarization -- --validate-only
npm run benchmark:diarization:gates
npm run benchmark:diarization -- --evaluate-gates --out /tmp/diarization
```

Install the nested package once:

```bash
cd scripts/diarization-benchmark && npm install
```

## Corpus

- 12 synthetic sessions, 30–60 s each, 2–4 gold speakers.
- Deterministic procedural generation — no copyrighted speech, no audio files,
  no network. Fingerprints are checked in for byte parity.
- Condition dimensions per session: `room`, `noise`, `music`, `language`,
  `channel`. Breakdowns are reported by adapter.

## Privacy

- `privacy/leakGuard.ts` wraps `fetch` and `node:http(s).request` so any
  outbound network attempt during a run flips `leakGuardTripped` in the report
  and exits the CLI non-zero.
- The harness never handles audio bytes or embeddings that could leave the
  device. Only synthetic gold + adapter predictions are scored.

## Tests

`npm test` covers adapters + gate evaluation + profile invariants + privacy via
`tests/unit/speakerDiarization/*.test.ts`. CI never downloads models and never
claims packaged OS PASS.

## Local speaker pack check (VRS-459)

The selection table above records the original VRS-275 decision. The optional
post-service pack now runs Reverb v1 and CAMPPlus locally. To check the actual
pack, point VERSAI_SPEAKER_FIXTURE at a disposable directory containing the
installed models/speaker-detection folder and sherpa-onnx's
1-two-speakers-en.wav as 1.wav. The helper requires Python 3 and creates
panel.wav and solo.wav exclusively. No recordings are uploaded.

```bash
python3 scripts/diarization-benchmark/prepare-panel.py "$VERSAI_SPEAKER_FIXTURE"
VERSAI_SPEAKER_PANEL=1 npm run test:e2e -- tests/e2e/speaker-detection.test.ts --workers=1
```

The panel alternates two excerpts from that recording and the repository's
Concord speech clip, with six 1.2-second overlaps. The solo
control repeats the first excerpt four times. The desktop check verifies
counts, presence or absence of overlap, null attribution for simultaneous
speech and no archived centroids. These controlled inputs measure regressions.
A real panel with human turn labels is still needed for diarization error rate.
