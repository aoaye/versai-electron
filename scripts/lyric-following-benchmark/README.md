# VRS-164 lyric-following benchmark

Offline replay harness for adaptive lyric following. Production types and scoring live under
`src/shared/lyricTracking/replay/`. This folder is the CLI runner and gitignored result files.
`electron-builder.yml` excludes `scripts/lyric-following-benchmark/**` from the shipped app.

## Run

```bash
npm run benchmark:lyric-following
```

Validate fixtures only (exits non-zero on invalid input):

```bash
npm --prefix scripts/lyric-following-benchmark run benchmark:validate
```

## Local consented recordings

Field recordings must not be committed. To evaluate a local fixture:

1. Author a JSON bundle matching `LyricFollowingFixtureBundle` (see `src/shared/lyricTracking/replay/types.ts`).
2. Run `npm run benchmark:lyric-following -- --fixture /path/to/local.json --out /tmp/lyric-report`.
3. Keep audio/transcripts outside Git; reference provenance metadata only.

The checked-in default corpus is synthetic (`fixtures/synthetic-corpus.json`).

## Trackers

| Id                    | Role                               |
| --------------------- | ---------------------------------- |
| `lexical-baseline-v1` | VRS-164 deliberate simple baseline |
| `evidence-matcher-v1` | VRS-165 matcher-only adapter       |
| `adaptive-tracker-v1` | VRS-166 FSM + matcher              |

```bash
npm run benchmark:lyric-following -- --tracker adaptive-tracker-v1
```
