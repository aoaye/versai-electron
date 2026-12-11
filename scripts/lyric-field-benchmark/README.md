# Lyric field benchmark (VRS-318 / VRS-320 / VRS-321)

Fail-closed calibration authority for lyric Auto-select / Auto-display after representative
worship-audio evidence. **Synthetic transcript replay is not release calibration.**

## What this package freezes

- `field-gates.v1.json` — worship-condition matrix, sample floors, uncertainty method, action-cost
  thresholds (`heldOut.minCaseCount = 0`, `packagedProfiles = []` until evidence exists)
- `auto-select-gates.v1.json` — VRS-320 Auto-select shadow/canary floors (`canaryAllowed = false`,
  shadow mins = 0, `packagedProfiles = []`); no Preview mutation while unmet
- `auto-display-gates.v1.json` — VRS-321 Auto-display Live-shadow/canary floors (`canaryAllowed =
false`, Live-shadow mins = 0, future ≥300 eligible opportunities, `packagedProfiles = []`); no
  Take mutation while unmet; requires Auto-select PASS predecessor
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

## Exploratory lyric candidate comparison

`python3 src/compareShortlists.py local/bootstrap --out local/bootstrap/shortlist-experiment.draft.json`
compares an in-memory exact-token index with SQLite FTS5 using `unicode61` and
`porter unicode61`. It consumes `labels.draft.json` plus timestamped
`drafts/<recording-stem>.alignment.json` decoder output. On 159 draft English
lyric intervals, the correct occurrence line appeared in the first five candidates
136 times for the exact-token index, 136 for unstemmed FTS5, and 135 for Porter.
The exact index ranked the expected line first 93 times, compared with 91 and 92.
The decoder output also helped prepare the draft labels. These figures are for
exploration and do not measure independently annotated cue accuracy.

Run `npx tsx scripts/lyric-field-benchmark/src/replayDraftEarlyCues.ts <corpus-dir> <report.json>`
from the repository root to compare the current suggestion alone with the current
and early suggestions together. This feeds word-timed fragments from the offline
output into the production coordinator. On 11 draft recordings and 89 intended
slides, the current suggestion reached 33 intended slides during their label
intervals. Including early cues reached 40. Two of 20 early cues appeared outside
the target's draft interval. The replay simulates partials and commits at offline
segment boundaries, so its lead times are not live latency estimates.

## Real-time Electron audio replay

Build the app, then run `node scripts/lyric-field-benchmark/replayElectron.mjs <corpus-dir> <report.json> <recording>…`
from the repository root. Set `VERSAI_ELECTRON_BINARY` to an unpacked packaged
executable to use its bundled runtime. FFmpeg decodes the original recordings, and
Playwright uses a temporary app profile. It feeds 20 ms frames through the production
preload audio API at real speed and records renderer receipt of lyric suggestions,
transcript partials and dropped frames. Repeat occurrences are scored independently.
It uses one slide per occurrence, so this is not yet a multi-slide operator test.

Two repeat-handling alternatives reduced early-cue coverage in the draft transcript
replay. A narrower ambiguity check preserved coverage at 40 of 89 intended slides
and reduced early cues outside target intervals from 2 of 20 to 0 of 16. The
separate higher reacquisition threshold is now enforced after a break. These
comparisons use the same draft timelines and should be repeated on held-out audio.

In the packaged Linux development run, Balanced Zipformer received both *Abide
with Me* excerpts with zero dropped frames. The solo emitted 24 partial-bearing
snapshots and nine committed revisions. The choir emitted no partial-bearing
snapshots and one committed revision. Neither produced a correct suggestion.
The offline transcript replay reached both intended solo slides with early cues.
The two runs differ in decoder and transcript timing and do not isolate either
factor. Set `VERSAI_ASR_MODE=low-power` to compare the bundled alternative. The
report contains the committed transcript and belongs beside the local audio.

Set `VERSAI_LYRIC_CONTEXT=1` for the experimental song-context arm. It sends a
bounded list of known lyric lines using the existing ASR context API. Compare
this against the same clips without the setting and include a wrong-song or
instrumental control before promoting contextual bias into the app.

On the two *Abide with Me* excerpts, Balanced, Low Power and Balanced with
song context each produced zero correct cue duration over 58.04 seconds of
draft lyric labels. Each arm reported zero dropped frames. The retained
transcripts show that the solo's identifying words were often missing or
substituted, while the choir produced almost no text. Context bias changed
some words but yielded no cue improvement in this paired comparison.

A third packaged run on the LibriVox Doxology covered all 31 seconds of
labelled singing at occurrence granularity. It also suggested the song
through roughly 21 seconds of the spoken introduction after the title was
read. The replay now reports false-cue duration on spoken and instrumental
labels alongside coverage so that a persistent early guess cannot look like
an unqualified success.
