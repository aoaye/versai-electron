# Live transcription corpus benchmark

From the repository root, install the existing spike runner and point it at the
development corpus manifest.

```sh
npm ci --prefix scripts/transcribe-spike
scripts/transcribe-spike/node_modules/.bin/tsx scripts/live-transcription-benchmark/corpus.ts \
  --manifest /path/to/manifest.jsonl --out /path/to/report.json --gate
```

The runner validates IDs, audio checksums and duration. It replays every English-only
clip in Low Power and Balanced mode through the PCM gateway, Silero, bundled Zipformer,
and transcript stabilizer. The input clock advances in 20 ms frames without sleeping.
Output captures audio position at first text, first text with two words, and the last
commit relative to the file's end. Compute timings use the real host clock. A commit
before the end of the file can reflect trailing silence. None of these timings include
Electron IPC, transport or rendering.

`--gate` exits unsuccessfully if the replay drops gateway frames or rewrites committed
text. The report retains individual clip results, paired second-pass wins and losses,
and cohort means and p95 timings. The small bundled English fixture remains the CI
smoke gate. The development corpus can contain material seen during upstream model
training. Use held-out service recordings to establish operator performance thresholds.

To compare a multilingual candidate, pass `--whisper-base /path/to/model-directory`.
Use the encoder, decoder and token files from the pinned
[sherpa-onnx export](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-base/tree/bb53ee204431c90d314c1cc08d28d23e5b7927cc).
The candidate decodes complete clips once, with automatic detection and with the
reference language supplied for monolingual clips. The report gives Han character
error and Latin-script word error for Mandarin–English clips, plus how often both
scripts appear. Both scripts appearing is a coverage measure. Verifying switch
position requires timed language spans in the reference. Offline decode throughput
measures feasibility for this machine. A live candidate still needs streaming
latency, display stability, and packaged-machine measurements.

## Stage-by-stage accuracy and Quality mode

Add `--stages` to the corpus command to replay Quality ASR and record each finalized
utterance before display polish. The report scores Zipformer, Whisper with first-pass
fallback when Whisper is unavailable or empty, the reconciled result, and committed
text after cleanup. The report records whether Whisper ran and how long it took.
`--stages --gate` also checks that Quality and Balanced commit identical ASR text
on this replay.

English manifest rows can supply `critical_spans`. Give each span a `kind`
(`scripture`, `name`, or `number`) and `alternatives` with equivalent forms.
For example, a scripture span can list both `John chapter three verse sixteen` and
`John 3:16`. Scoring looks for an exact, contiguous word sequence after normalization.
Annotate critical spans against the source before running the benchmark. Report
false references and meaning changes separately in human review.

Use the actual Qwen GGUF model and the app's display-polish prompt, validator and
time limit to test Quality's optional formatting pass:

```sh
scripts/transcribe-spike/node_modules/.bin/tsx scripts/live-transcription-benchmark/polish.ts \
  --model /path/to/Qwen3-1.7B-Q4_K_M.gguf --out /path/to/polish-report.json \
  --stages /path/to/stage-report.json
```

Omit `--stages` to run only the formatting and known-error fixtures. Use repeatable
`--clip-id` values to sample actual committed excerpts from a stage report.
The report includes proposed and displayed text, word preservation, exact matches
to fixture formatting where the reference has the same words, and warm per-request
timing. Exact formatting match is a diagnostic. More than one punctuation choice
can be acceptable. Actual committed deltas are available for side-by-side review.
Use the packaged app for paint timing, scheduling contention and display updates.
