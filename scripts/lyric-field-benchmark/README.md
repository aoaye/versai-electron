# Lyric field benchmark (VRS-318 / VRS-320)

Fail-closed calibration authority for lyric Auto-select / Auto-display after representative
worship-audio evidence. **Synthetic transcript replay is not release calibration.**

## What this package freezes

- `field-gates.v1.json` — worship-condition matrix, sample floors, uncertainty method, action-cost
  thresholds (`heldOut.minCaseCount = 0`, `packagedProfiles = []` until evidence exists)
- `auto-select-gates.v1.json` — VRS-320 Auto-select shadow/canary floors (`canaryAllowed = false`,
  shadow mins = 0, `packagedProfiles = []`); no Preview mutation while unmet
- `capability-policy.v1.json` — Suggestions `available_unvalidated`; Auto-select/Auto-display `blocked`
- `corpus-manifest.schema.json` — separate acquisition / audio / eval / lyric / annotation /
  performer-release **and** independent privacy-processing fields

## Local corpus rules

- Never download restricted media from this CLI.
- Never commit audio, raw transcripts, copyrighted lyrics, or identifying metadata.
- Keep local fixtures under `local/` (gitignored).
- `mediaPresent` must be `false` in any checked-in manifest.

## Commands

```bash
npm run benchmark:lyric-field -- --validate-only
npm run benchmark:lyric-field -- --manifest path/to/local-manifest.json
```

Replay scoring remains `npm run benchmark:lyric-following` (VRS-313 harness). This package does not
re-implement duration-v2 metrics.

## Deferred

Packaged capture→VAD→ASR→stabilize→lyric measurement on each hardware class, and first rights-clean
held-out corpus items, land as later VRS-318 commits after these gates exist.
