# Post-service diarization evaluation procedure (VRS-275)

This document is the **procedural** gate checklist. CI automates the synthetic
regression for `manual_baseline` only. Do **not** invent packaged OS PASS numbers,
real-model PASS numbers, or live-diarization PASS numbers.

## Pins (synthetic regression)

| Pin                  | Value                                                            |
| -------------------- | ---------------------------------------------------------------- |
| Corpus               | `fixtures/synthetic-corpus.v1.json` (12 procedural sessions)     |
| Policy               | `capability-policy.v1.json` (`policyVersion: v1`)                |
| Thresholds           | `thresholds.v1.json` (`thresholdsVersion: v1`)                   |
| Selected profile     | `src/shared/speakerDiarization/diarizationProfile.ts` (`v1.0.0`) |
| Model (CI)           | `none-shipped`                                                   |
| Runtime              | `nodejs-tsx-offline`                                             |
| Evidence designation | `synthetic-regression-only`                                      |

## Selected profile decision (frozen)

| Profile                    | Decision        | Notes                                                           |
| -------------------------- | --------------- | --------------------------------------------------------------- |
| `manual_baseline`          | **PASS**        | Reviewer assigns turns; zero fabricated attribution             |
| `energy_vad_heuristic`     | **DEFER**       | Segments speech/non-speech only; cannot cluster speakers        |
| `agglomerative_local_stub` | **DEFER**       | Local clustering stub without real speaker embeddings           |
| `real_model_shipped`       | **UNAVAILABLE** | No model in the app; packaging + licence + soak is a new ticket |

**Selected profile:** `manual_baseline`
**Fallback for UNAVAILABLE/BLOCKED/DEFER:** `manual_baseline`
**Live diarization:** disabled (`liveDiarization.allowed: false`)
**Privacy:** audio + embeddings never leave the device; retained-recording
opt-in (VRS-141) required; leakGuard trips on any outbound network attempt.

## Metrics reported

- **DER** — Diarization Error Rate (miss + confusion + false-alarm) / gold speech
- **Confusion** — fraction of correctly-detected speech attributed to the wrong speaker
- **Overlap miss rate** — fraction of gold overlap frames the profile fails to flag
- **Unknown / abstention rate** — fraction of frames emitted as unknown / non-speech
- **Alignment error (ms)** — mean absolute turn boundary error against gold
- **Latency (ms per audio second, p95)** — processing time normalized by audio duration
- **RSS bytes / disk bytes / package delta bytes** — resource footprint estimates
- **Per-condition breakdowns** — room, noise, music, language, channel

## Commands

```bash
# Fixture byte parity
npm run benchmark:diarization -- --validate-only

# Synthetic harness + capability gate evaluation
npm run benchmark:diarization:gates

# Or explicitly:
npm run benchmark:diarization -- --evaluate-gates
```

## Procedural gates (DEFER / BLOCKED until run)

| Gate                     | Decision | How to complete                                                                                       |
| ------------------------ | -------- | ----------------------------------------------------------------------------------------------------- |
| `packagedWindows`        | DEFER    | Packaged app: exercise diarization task on retained recordings; record in ticket log                  |
| `packagedMacOS`          | DEFER    | Same checklist on macOS                                                                               |
| `packagedLinux`          | DEFER    | Same checklist on Linux                                                                               |
| `consentedCorpusSoak`    | DEFER    | Consented retained-recording soak; local only, not a CI gate                                          |
| `realModelPackagingSoak` | BLOCKED  | Requires an independent ticket to select a model, verify licence, and prove packaging + accuracy soak |
| `liveDiarization`        | BLOCKED  | Live diarization is not shipped in v1                                                                 |

## Fail-closed / honesty rules

- Unsupported native/runtime combinations report **UNAVAILABLE** / **BLOCKED**
  and the app falls back to manual assignment — never live-tracks speakers.
- No-pass on any automatic profile keeps `manual_baseline` as the safe default;
  thresholds are never lowered to "make a profile PASS".
- Synthetic PASS ≠ packaged PASS.
- The harness never claims a packaged OS PASS or a real-model PASS.
- Any adapter attempting a `fetch` / `http.request` / `https.request` trips the
  leak guard, sets `leakGuardTripped: true`, and exits non-zero.

## Out of scope

- Production integration (task registration, IPC surface) → VRS-276
- Speaker names / recognition → VRS-277+ / VRS-279 / VRS-280
- Live diarization → separate ticket not yet scoped
