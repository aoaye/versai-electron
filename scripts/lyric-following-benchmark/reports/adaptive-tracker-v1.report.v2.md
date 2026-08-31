# Lyric-following benchmark report

Generated: 1970-01-01T00:00:00.000Z
Fixture: fixtures/synthetic-corpus.v2.json
Tracker: adaptive-tracker-v1
Evidence: synthetic-regression
Semantics: lyric-following-duration-v2

## Aggregate

- Cases: 10
- Labelled duration: 14100 ms
- Line accuracy: 44.0%
- Tracking coverage: 100.0%
- Abstention precision: 100.0%
- Abstention recall: 96.6%
- Transition success: 25.0%
- Recovery success: 50.0%
- Recovery latency: 0.000 ms
- Processing latency p95 (nondeterministic observation): N/A
- Brier score: 0.5205
- ECE: 0.5590
- Calibration coverage: 100.0%

## Per-case

### ad-lib (ad_lib)

- Line accuracy: 0.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: 100.0% / 80.0%
- Recovery success: N/A

### asr-substitutions (asr_noise)

- Line accuracy: 100.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: N/A

### clean-progression (clean_vocals)

- Line accuracy: 60.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: N/A

### global-reacquire (reacquisition)

- Line accuracy: 0.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: 100.0% / 100.0%
- Recovery success: 0.0%

### instrumental (instrumental)

- Line accuracy: N/A
- Tracking coverage: N/A
- Abstention precision/recall: 100.0% / 100.0%
- Recovery success: N/A

### manual-jump (manual_jump)

- Line accuracy: 100.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: 100.0%

### punctuation-case (normalization)

- Line accuracy: 100.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: N/A

### repeated-chorus (repeat)

- Line accuracy: 4.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: N/A

### skipped-verse (skip)

- Line accuracy: 0.0%
- Tracking coverage: 100.0%
- Abstention precision/recall: N/A / N/A
- Recovery success: N/A

### wrong-song (wrong_song)

- Line accuracy: N/A
- Tracking coverage: N/A
- Abstention precision/recall: 100.0% / 100.0%
- Recovery success: N/A

## Provenance

- Source: synthetic
- Licence-safe synthetic worship-style lyrics authored for VersAI benchmark fixtures. No private recordings or transcripts.
