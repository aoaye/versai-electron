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

To replay an installed production pack through the same desktop gateway and VAD, add
`--skip-baselines --asr-pack nemotron-en --asr-pack-dir /path/to/verified-revision`.
The other pack IDs are `nemotron-multi`, `qwen-mixed`, and `parakeet-tdt-en`. To benchmark
`Nemotron → Parakeet` dual-pass, combine `--asr-pack nemotron-en` with
`--second-pass-parakeet-dir /path/to/parakeet-tdt-en`. Each lane selects compatible
manifest languages. Use `--paced` for wall-clock replay and keep each manifest batch
small enough to fit in memory.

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

## Whisper-only live comparison

Add `--whisper-only` to compare the bundled Tiny English model at 1-second and
2-second hops against Low Power and Balanced. Each decode uses the current speech
span from the same Silero front end. Partials can change at each hop. A silence
boundary or 12-second cap commits the span and starts a fresh window.

Add `--whisper-small-en /path/to/model-directory` to compare the 2-second lane with
the [pinned Small English export](https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small.en/tree/ddd2203158b42ff5752cb9aef1729b5a4126ea47).
Use its `small.en-encoder.int8.onnx`, `small.en-decoder.int8.onnx`, and
`small.en-tokens.txt` files. This export requires a fixed 3,000-frame encoder input.
`--whisper-small-final-only` skips interim decodes and runs Small once at each
utterance boundary. All lanes are benchmark-only.

The replay reports mean per-clip WER and corpus WER (weighted by reference word
count). It estimates time from file start to the first correct two-word prefix
and the first exact annotated scripture span in committed or provisional text.
These estimates add measured synchronous processing and simulated backlog to the
capture clock. They exclude IPC, renderer paint and the suggestion engine.
A missing prefix or reference is counted separately from latency percentiles.
Use real-time rehearsal playback and packaged-app measurements before selecting a backend.

## whisper.cpp sidecar comparison

Build `whisper-server` from a pinned [whisper.cpp release](https://github.com/ggml-org/whisper.cpp/releases)
and use the matching English GGML weights. Pass its path and the model path to the
same corpus run to compare the sidecar with the desktop profiles.

```sh
scripts/transcribe-spike/node_modules/.bin/tsx scripts/live-transcription-benchmark/corpus.ts \
  --manifest /path/to/manifest.jsonl --out /path/to/report.json --gate \
  --whisper-only --whisper-cpp-server /path/to/whisper-server \
  --whisper-cpp-model /path/to/ggml-tiny.en.bin \
  --whisper-cpp-context default --whisper-cpp-context 768 \
  --whisper-cpp-threads 4 --whisper-cpp-hop 2000
```

The benchmark starts one CPU-only child per configuration and sends WAV windows
over loopback. It includes HTTP, audio encoding and decode time in replay timing.
Linux reports peak resident memory for the sidecar process and model size.
The benchmark waits for each decode to estimate backlog under serial processing.
Run the same manifest with a 12000 ms hop to measure boundary-only decoding.
A production sidecar would need per-platform builds and lifecycle tests. Local
HTTP is the benchmark transport. A production helper can accept PCM via pipes
without exposing a listener or needing the Electron native addon ABI.

## Deadline and native streaming comparisons

Use repeatable `--hybrid-deadline 400 --hybrid-deadline 800` flags with the
whisper.cpp server and model. The replay runs Zipformer for partials and sends
each complete utterance to the sidecar. A deadline of zero waits for the sidecar
and provides an accuracy comparison. A timed-out job falls back to the Zipformer
text. A still-busy sidecar skips new work. The report counts accepted refinements,
deadlines, busy skips and helper errors.

Use `--paced` to feed PCM on the capture clock and let asynchronous refinements
overlap with capture. Paced compute counts synchronous frame work. Hybrid inference
elapsed times are reported separately. Use `--skip-baselines` to rerun one
candidate without loading the other models. Run one native model per invocation
on memory-constrained machines.

Use repeatable `--streaming-model /path/to/560ms-export` flags for the Sherpa NeMo
exports with `encoder.int8.onnx`, `decoder.int8.onnx`, `joiner.int8.onnx` and
`tokens.txt`. A Vulkan build can use `--whisper-cpp-gpu`. Confirm device
selection separately on the test machine.

Reference scoring includes complete normalized scripture spans and canonical
verse IDs produced by the English embedded reference parser. The parser figures
cover annotated verse-level references. They measure transcript evidence
available to the suggestion engine. Renderer paint and accepted suggestion
cards require an Electron replay.

## Streaming capture and decoding comparisons

Use `--skip-baselines --streaming-model <model-directory>` to replay the same
manifest under one streaming configuration at a time. The default uses the Silero
gate and greedy decoding.

- `--streaming-continuous` feeds the complete clip through the PCM gateway and
  finalizes at the known clip boundary. Use it to diagnose clipping and lost context.
  Compare live endpoint behavior with the gated variants.
- `--streaming-preroll-ms 500` and `--streaming-silence-ms 450` change the onset
  buffer and silence threshold independently.
- `--streaming-beam 4` uses modified beam search. Add `--streaming-hotwords <file>`
  with one phrase per line, expressed as space-separated model tokens. Include
  distractor terms when evaluating how often contextual bias inserts unheard words.

Compare matched clip IDs and report first and last committed word accuracy alongside
WER. Continuous and gated variants use different endpoint information, so inspect
boundary errors and false text on silence before comparing latency. Run the fixed and
automatic offline multilingual lanes without English profiles using
`--skip-baselines --whisper-base <model-directory>`.
