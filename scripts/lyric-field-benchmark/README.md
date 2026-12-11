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

In the packaged Linux development run, Balanced Zipformer received both _Abide
with Me_ excerpts with zero dropped frames. The solo emitted 24 partial-bearing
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

On the two _Abide with Me_ excerpts, Balanced, Low Power and Balanced with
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

## Split-slide field diagnostics

The current Electron runner binds the labelled split deck, records stabilized
snapshots with renderer receipt times, and collects the VAD audio-clock events.
It reports time with the correct current slide, time with either correct cue,
first-hit delay per slide (null for a miss), and false-cue duration on known
speech and instrumental labels. Prior occurrence-level reports use a different
denominator. All recordings, transcripts and reports stay in the local corpus.

For a matched boundary experiment, run the same packaged binary and inputs
twice. Set `VERSAI_LYRIC_VAD=off` for the continuous arm. This changes capture
settings only in the runner's temporary profile and retains the recognizer's
internal endpoint detection. It is not a shipping lyric routing setting.

```sh
node --import tsx scripts/lyric-field-benchmark/replayTranscripts.mjs "$corpus" "$report" "$capture"
node --test scripts/lyric-field-benchmark/replayMetrics.test.mjs
```

The first command compares the actual captured snapshots with a reference-text
replay through the same coordinator, deck and matcher weights. It omits VAD and
embedding callbacks. The current bootstrap labels support only interpolation
within draft line intervals. Reference timing, negative-control speech, and
operator actions require independent annotation before field acceptance.

The acoustic experiment accepts a local English CTC recognizer and vocabulary.
The tested files are `onnx/model_quantized.onnx` (save as `model.int8.onnx`)
and `vocab.json` from Xenova/wav2vec2-base-960h revision
`a19f851b3d42865797e410752b4c570c871e4825`. It scores distinctive phrases in
four seconds of past audio, every second, and repeats scoring against a wrong
active song. The packaged app has no dependency on these weights.

```sh
node scripts/lyric-field-benchmark/replayAcoustic.mjs "$corpus" "$model_dir" "$report" abide-with-me-choir.ogg abide-with-me-solo.ogg doxology-librivox.mp3 blessed-assurance-librivox.mp3 amazing-grace-hww-accompaniment.ogg
```

On this development run, the most permissive tested threshold produced no
correct choir cues, about 1.6 s of correct solo cues, about 3.3 s of cues during
the Doxology introduction, and about 12.4 s of wrong-song cues on Blessed
Assurance. An additional active-deck control over 158.5 s of accompaniment
reported no cue. This configuration stays in the benchmark.

The broadest tracker experiment replaced accumulated retrieval text with every
newly committed phrase. Draft decoder replay improved from 40 to 57 of 89
intended slides, yet packaged Doxology fell from 10.7 to 1.2 correct slide
seconds. Three-, six- and nine-second histories and title-only suppression also
showed tradeoffs. The narrower change uses a fresh commit only when the tracker
has an anchor and the complete phrase matches a known line of three or more
words. Delayed ASR finals also no longer cancel the sustained-silence timer.

Under identical production matcher weights without embeddings, reference-text
replay covered 490.6 of 1,188.3 labelled seconds before exact-line matching and
668.9 s afterwards (52 to 73 intended slides reached). Captured ASR snapshots
produced 50.4 of 254.5 correct seconds in both arms. These paths omit VAD and
interpolate reference word timing. The early-cue decoder replay reached 41 of
89 slides with the narrow change, up from 40, with zero wrong early cues.

A long previous song could leave the tracker ahead of the coordinator clock on
unbind. A subsequent reset and opening hypotheses could be ignored until the
new song caught up. The coordinator now keeps a monotonic origin across binds
and advances from factual service timestamps at wall speed. The regression
starts a short song after a three-minute song and checks both position and time.

A separate shadow experiment hides a visible cue while audio is classified as
speech and measures the time that would be suppressed. Run
`node scripts/lyric-field-benchmark/replayActivity.mjs "$corpus" "$yamnet_onnx" "$capture" "$report"`
with `yamnet.onnx` from zeropointnine/yamnet-onnx revision
`ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf`. At the 0.8 speech threshold
it removed all 20.8 seconds of false Doxology cues on a cold replay and preserved
all 13.0 correct slide seconds. Across 14 development recordings it would also
suppress 84.2 of 123.6 draft lyric seconds on Lead, Kindly Light and 15.1 of
38.2 on the Old Irish excerpt. These intervals need listening review. The
classifier remains a benchmark dependency.

For the independently timed arm, put a local `reviewed-words.json` beside the
labels. Each recording supplies its audio filename and chronological segments,
including spoken introductions. Each word supplies its verbatim text and end
time on the recording clock, for example
`{"recordings":[{"audio":"rehearsal.wav","segments":[{"words":[{"word":"Welcome","endMs":820}]}]}]}`.
Only segment ends commit text. The report identifies the timing source per
recording, and fails on reversed or out-of-range word timestamps.

Use the existing English Whisper Tiny speech experiment as an independent
continuous lyric decoder with two-second partials and a twelve-second cap.
Feed the saved hypotheses into the same split-slide scorer. This is a local
diagnostic with simulated timing, separate from the operator transcript.

```sh
node --import tsx scripts/lyric-field-benchmark/replayWhisper.mjs "$corpus" "$whisper_capture" abide-with-me-choir.ogg abide-with-me-solo.ogg doxology-librivox.mp3 blessed-assurance-librivox.mp3 amazing-grace-hww-accompaniment.ogg
node --import tsx scripts/lyric-field-benchmark/replayTranscripts.mjs "$corpus" "$report" "$whisper_capture"
```

On the two Abide excerpts, this produced more words but no correct cues across
58.04 seconds. Continuous Zipformer input also produced zero correct cue time
on both. Additional work on vocal evidence needs to improve those clips while
preserving speech and instrumental abstention.

### Acquisition and recovery on complete arrangements

Prepare four 40-second excerpts from the 440 Hz releases of *Praise the Lord All You Nations*
and *The Lord Is My Keeper*. Each cold start retains all the other slides as competitors.
The script also builds two 80-second tests that jump forward at 40 seconds without resetting
the tracker. Give the script a dedicated local output directory. It verifies source hashes and
requires Python 3, ffmpeg and ffprobe.

```sh
corpus=scripts/lyric-field-benchmark/local/publisher
python3 scripts/lyric-field-benchmark/preparePublisherClips.py "$corpus"
node scripts/lyric-field-benchmark/replayElectron.mjs "$corpus" "$corpus/field.json" \
  praise-the-lord-all-you-nations-0s.wav praise-the-lord-all-you-nations-115s.wav \
  the-lord-is-my-keeper-0s.wav the-lord-is-my-keeper-120s.wav
node scripts/lyric-field-benchmark/replayElectron.mjs "$corpus/skips" "$corpus/skips/field.json" \
  praise-the-lord-all-you-nations-skip.wav the-lord-is-my-keeper-skip.wav
```

The two tracks share an AI-assisted producer. The draft intervals follow the publisher's
line-scroll marks and vocal window. Score a two-line slide until the next marked slide.
Allow for sustained notes and gaps between lines when interpreting delays. The transcript
reference replay omits lines cut by the clip boundary. For the isolated-vocal comparison,
extract `0 Lead Vocals.flac` from each publisher stem pack at the same offsets and reuse the
full-mix labels. These four excerpts represent two recordings in one development cohort.
[Recordings, lyrics and stem packs](https://church.douglasyates.rocks/)

The recovery report scores only the audio after the jump. A missed acquisition has a null
latency. Wrong-current time includes an incorrect page even when an early suggestion is
correct. Same-words time identifies the subset where the current page shows identical
lyrics from a different position. The Electron harness rejects traces with out-of-order
events. Build both revisions under comparison and record the commit used for each.

### LoveWorld Singers

`prepareLoveworld.py` downloads the three Praise Night recordings from their catalogue links and
checks the SHA-256 of each original audio file and generated lyric deck. It requires Python 3.11+,
requests, beautifulsoup4 and ffmpeg. Each deck uses two or three lines per slide and retains repeated
passages. The complete deck competes on both a 45-second opening and a 45-second mid-song start.

```sh
corpus=scripts/lyric-field-benchmark/local/loveworld
python3 scripts/lyric-field-benchmark/prepareLoveworld.py "$corpus"
node scripts/lyric-field-benchmark/replayElectron.mjs "$corpus" "$corpus/live.json" \
  glorious-in-all-your-ways-0s.wav glorious-in-all-your-ways-202s.wav \
  god-of-love-0s.wav god-of-love-226s.wav freely-0s.wav freely-222s.wav
node scripts/lyric-field-benchmark/scoreLoveworld.mjs "$corpus/live.json"
```

The draft reference contains time intervals and sets of compatible page IDs. Two offline Whisper
decoders (large-v3-turbo and small.en) ran on staggered 12-second windows. Both had to identify the
same exact phrase of at least three distinct words from a page, with at least 250 ms of overlapping
estimated word time. All matching pages were eligible, including repeated choruses. The live
hypotheses and cue choices did not determine the reference. The intervals cover only 22.19 out
of 270 seconds. None uniquely identifies an occurrence. A zero denominator means unscored.
Independent listening is still needed for complete slide-onset and acquisition latency measurements.

### Correcting the six LoveWorld excerpts

After preparing the LoveWorld corpus, create the offline review page:

```sh
python3 scripts/lyric-field-benchmark/makeLoveworldReview.py "$corpus"
```

Open `Review LoveWorld.html` in a browser. The page embeds the six excerpts and complete
decks. The first pass covers every excerpt from 0 to 45 seconds. Its 34 intervals are
editorial proposals based on the published decks, staggered Whisper Small/Turbo windows
and selected full-recording estimates. Interval times are approximate. They include
spoken and instrumental openings, ad-libs, unresolved repeats, and transitions where
the decoders disagreed. All begin with `reviewed: false`; keep these drafts separate
from the scoring reference until listening review is complete. A proposed slide is
1-based. Several candidates without a selected slide signal unresolved position.

Play an interval, edit its bounds, choose a page or leave it unresolved, and mark it
reviewed. A changed boundary also updates the adjacent interval. The reviewer can split
at the playhead, merge neighboring rows and mark the first occurrence-distinguishing
word with its clip-relative time. Apply edits and use **Download corrected labels**.
The downloaded JSON can be imported to continue in another browser.
