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
