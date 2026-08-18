# VRS-134 transcription spike (throwaway)

Isolated harness for comparing local ASR backends against VersAI’s live-latency targets. **Do not import this folder from `src/main`, `src/renderer`, or `src/shared`.** `electron-builder.yml` already excludes `scripts/transcribe-spike/**` from the shipped app.

The product decision this spike exists to inform is recorded in `docs/tickets/logs/vrs-134-log.md`:
**Moonshine tiny is v1 live ASR (VRS-137). whisper.cpp is the Epic 30 fallback (VRS-149) when default
spoken language is not English.** This README is how to **re-run**, **extend**, and **read** those
measurements.

## What the harness actually does

Given a JSON `SpikeConfig`, it:

1. Loads **one persistent engine** (never a CLI subprocess per utterance).
2. Streams a WAV through a **bounded drop-oldest PCM queue**.
3. Applies a decode policy (LocalAgreement-2, VAD-gated, Moonshine-style window, Qwen rolling-window, or AlignAtt / prefix-rollback probes).
4. Writes metrics JSON under `results/` (gitignored) plus a `platform-table-*.json`.

Identical audio in → comparable RTF / latency / WER. Live microphone capture is VRS-135, not this ticket.

### Commands

All of these are from the **repo root**.

```bash
# Synthetic 12 s tone for VAD/queue (gitignored WAV). JFK speech is already committed.
npx tsx scripts/transcribe-spike/src/generateFixture.ts

# Covering matrix. Clocked producer is the default (audio is fed in wall-clock time).
npm run spike:transcribe -- --burst     # CI-speed; still computes RTF as sum(decodeMs)/audioMs
npm run spike:transcribe -- --clocked   # audio-to-update latency vs §61 ~1 s

# One config (or a file with { "configs": [ ... ] })
npm run spike:transcribe -- --config scripts/transcribe-spike/configs/qwen-addendum.json
npm run spike:transcribe -- --config scripts/transcribe-spike/configs/whispercpp-2000-ctx-default.json
npm run spike:transcribe -- --burst --config scripts/transcribe-spike/configs/whispercpp-sizes.json

# Approximated mid/low: CLI respawns the child under taskset (verified via Cpus_allowed_list)
npm run spike:transcribe -- --config scripts/transcribe-spike/configs/approx-low-moonshine.json
npm run spike:transcribe -- --config scripts/transcribe-spike/configs/approx-low-whisper.json

# Frame timing with comparable CPU load in each placement (not production windowManager)
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts main
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts renderer-worker
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts utility-process
```

Hardware on the machine that produced the log: **Intel Core Ultra 7 155H**, 22 logical CPUs, ~14 GiB RAM, recorded as **high**. Approximate **mid** with `taskset -c 0-5` and **low** with `taskset -c 0-1`. An approximated tier that is only labelled, not applied, is a failed measurement.

Jest covers the fake backend, queue, policies, WER tags, Qwen gaps, and schema. **Real ASR is not part of `npm test`.** Optional ML deps stay in this folder, never the app root `package.json`.

## How to read a metrics JSON

Each row is one config. Status is `ok`, `fail-rtf`, `fail-gate` (Qwen live feasibility), `skipped-missing-model`, or `capability-gap`.

| Field                                                                                         | Meaning                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rtfSustained`                                                                                | `sum(window decode ms) / audio ms`. **≥ 1 fails live use**: the backlog grows without bound. A fast one-shot of a finished file can still have RTF &lt; 1 while 500 ms rolling re-decode fails. |
| `latencyMs.p50/p95`                                                                           | Audio time → committed update. Meaningful when `--clocked`. Under `--burst` this is mostly decode time, not audio-to-glass. Compare to plan §61 ~1 s.                                           |
| `wer.all`                                                                                     | Word error rate on the tagged reference.                                                                                                                                                        |
| `wer.scripture` / `properNouns` / `sungLyrics` / `singingWithBgm` / `adLibs` / `spokenToSung` | Span miss-rate. **Empty spans score 0** — that is “not scored”, not perfect accuracy. JFK has no scripture/sung spans.                                                                          |
| `dropped.audioMs`                                                                             | Rolling-queue overflow (capacity vs audio pushed). **Not** by itself a load failure. Use RTF for load.                                                                                          |
| `cpuPct`                                                                                      | Process CPU time / wall. **Not a core count.** ~1800% does not mean 18 cores, even under `taskset -c 0-1`.                                                                                      |
| `peakRssBytes`                                                                                | Node process RSS. A Python sidecar’s working set is **not** included.                                                                                                                           |
| `readiness`                                                                                   | `coldLoadMs`, `warmupMs`, `firstHypothesisMs`, `coldStartToFirstHypothesisMs`. A fast steady state does not excuse a slow load.                                                                 |
| `packagedRuntimeBytes`                                                                        | Runtime bits we can see on disk (vendor dir, ONNX node_modules, Qwen `.venv`). Model hub cache is `modelDownloadBytes`.                                                                         |
| `accelerator`                                                                                 | `cpu`, `cuda:…`, or MLX notes. This Linux host has no NVIDIA GPU and is not Apple Silicon.                                                                                                      |
| `contextAb`                                                                                   | Filled by the CLI when two configs share `contextPairId`: `recovered` vs `falseInsertions`. Context is not free accuracy.                                                                       |
| `consumers`                                                                                   | Two-tier only: display latency vs retrieval WER.                                                                                                                                                |

**Two-tier** is sequential in the spike (display then retrieval) to bound RAM. Live VRS-137 would run two persistent instances if Decision 6 allows.

## Optional runtimes (this folder only)

```bash
cd scripts/transcribe-spike

# Whisper + Moonshine ONNX (Transformers.js). Do not also npm-install nodejs-whisper here;
# those packages fight over node_modules.
npm install @huggingface/transformers

# whisper.cpp: official release tarball + ggml weights (both gitignored)
#   vendor/whisper-bin-ubuntu-x64/  from https://github.com/ggml-org/whisper.cpp/releases
#   models/ggml-tiny.en.bin         from https://huggingface.co/ggerganov/whisper.cpp
# The spike talks to persistent whisper-server (model loaded once, windowed WAV POST).
# It does not use nodejs-whisper.

# Qwen3-ASR 0.6B official non-Apple lane (gitignored .venv). Default `pip install torch`
# on Linux pulls CUDA (~1 GiB extra). Use the CPU wheel:
python3 -m venv .venv
.venv/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch
.venv/bin/pip install 'transformers>=5.13.0' accelerate soundfile
# MLX is Apple Silicon only; on this host the harness records a capability-gap.
```

### Config files

| File                                            | Purpose                                                                                                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `configs/covering-matrix.json`                  | Full comparison (Whisper JS, Moonshine, whisper.cpp, Qwen gate + rolling, context A/B, worship tags, two-tier).                                                                 |
| `configs/approx-*-{moonshine,whisper,la2}.json` | Restricted-core approximations.                                                                                                                                                 |
| `configs/whispercpp-2000-ctx-default.json`      | whisper.cpp 2000 ms window, default `audio_ctx`.                                                                                                                                |
| `configs/whispercpp-sizes.json`                 | **Multilingual** `ggml-base.bin` and quantized `ggml-small-q5_1.bin` at 500 ms and 2000 ms + `audio_ctx` 768. Models are gitignored; missing files skip rather than invent RTF. |
| `configs/qwen-addendum.json`                    | MLX gap, PyTorch one-shot gate, prefix-rollback gap, fake context/worship.                                                                                                      |
| `configs/qwen-rolling-500.json`                 | Qwen live rolling-window (the gate that actually failed).                                                                                                                       |

To try a **different ggml size**, copy a whisper.cpp config, set `"modelId": "ggml-small.en.bin"` (or `ggml-base.en.bin`, `ggml-small.bin`, …), put the file in `models/`, and run `--config` on that file. The harness will skip with `skipped-missing-model` if the file is absent rather than inventing numbers.

```bash
# Multilingual base (~142 MiB) + quantized small (~181 MiB). Both gitignored.
curl -L -o scripts/transcribe-spike/models/ggml-base.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin
curl -L -o scripts/transcribe-spike/models/ggml-small-q5_1.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin

npm run spike:transcribe -- --burst --config scripts/transcribe-spike/configs/whispercpp-sizes.json
```

These two files are **multilingual** (no `.en`). The spike still passes `-l en` to `whisper-server` because the JFK clip is English; that is a decode hint, not English-only weights. A Spanish sermon would use `-l es` or auto-detect against the **same** ggml file. That is the product argument for this pair versus `tiny.en`.

## Results on this host (2026-08-18, JFK ~11 s)

Numbers below are from `docs/tickets/logs/vrs-134-log.md`. JFK WER 0.23 on tiny-class models; scripture tags N/A on this clip.

| Config                                                                    | RTF                | Latency p50/p95         | Read as                                                      |
| ------------------------------------------------------------------------- | ------------------ | ----------------------- | ------------------------------------------------------------ |
| Transformers.js Whisper tiny.en, LA-2 500 ms                              | **1.13**           | 1159 / 1892 ms          | Live fail (`fail-rtf`)                                       |
| Transformers.js Moonshine tiny, 500 ms                                    | **0.38**           | 198 / 346 ms            | Fastest measured English live path                           |
| Moonshine + embedding-contend worker                                      | 0.57               | 235 / **949** ms        | Serialize vs VRS-127                                         |
| **whisper-server tiny.en, LA-2 500 ms, `audio_ctx` default**              | **0.82**           | 413 / 435 ms            | Live-viable on high; slower than Moonshine at 500 ms         |
| **whisper-server tiny.en, LA-2 2000 ms, default**                         | **0.23**           | 402 / 444 ms            | Comfortable RTF; latency still ~400 ms                       |
| **whisper-server tiny.en, LA-2 2000 ms, `audio_ctx` 768**                 | **0.11**           | 199 / 221 ms            | Trim is a whisper.cpp-only lever (~2× vs default at 2000 ms) |
| **whisper-server multilingual base, LA-2 500 ms**                         | **1.96 fail-rtf**  | 922 / 1691 ms (burst)   | Too slow for 500 ms live on this CPU                         |
| **whisper-server multilingual base, LA-2 2000 ms, `audio_ctx` 768**       | **0.34**           | 570 / 782 ms (burst)    | Live-viable multilingual if the window is 2 s                |
| **whisper-server multilingual small-q5_1, LA-2 500 ms**                   | **10.07 fail-rtf** | 4491 / 10228 ms (burst) | Not live. Quantizing small does not make it tiny-fast.       |
| **whisper-server multilingual small-q5_1, LA-2 2000 ms, `audio_ctx` 768** | **1.16 fail-rtf**  | 2138 / 2249 ms (burst)  | Still over RTF 1 on this CPU                                 |
| Qwen 0.6B one-shot 11 s window                                            | 0.28               | 3084 ms                 | Offline quality (WER 0), not a live loop                     |
| Qwen 0.6B rolling 500 ms                                                  | **3.10**           | 1409 / 2921 ms          | `fail-gate`; matrix not expanded                             |
| Qwen MLX                                                                  | —                  | —                       | `capability-gap` on linux/x64                                |

Transformers.js ONNX Whisper **cannot** apply `audio_ctx` (fixed 30 s mel). AlignAtt is a capability-gap on every runtime we have (no during-decode cross-attention). Official Qwen “streaming” is vLLM/CUDA prefix-rollback re-decode, also a capability-gap here.

Moonshine on approximated 2-core (`taskset -c 0-1`) stayed RTF ~0.35. Whisper Transformers stayed fail-rtf. whisper.cpp tiny.en was **not** re-run under taskset on this pass; do not assume 0.82 at 500 ms still holds on 2 cores.

---

## Product decision (locked)

**VRS-137** ships Moonshine tiny via Transformers.js on Windows, macOS, and Linux. **VRS-149** (Epic 30)
adds a whisper.cpp `whisper-server` sidecar when default spoken language is not English. UI locale
alone does not switch the engine. That split is product, not a harness leftover: Moonshine is the
fastest English loop we measured; whisper.cpp is the MIT multilingual path that stayed live at
2000 ms + `audio_ctx` 768 on multilingual base.

## Leaning toward whisper.cpp (superseded)

The Whisper-family numbers still justify keeping whisper.cpp for Epic 30: the same tiny.en weights that fail live in Transformers.js (RTF 1.13) stay under RTF 1 as a persistent `whisper-server`, and `audio_ctx=768` is a real ~2× encoder win that ONNX does not expose. They do **not** justify replacing Moonshine as the v1 English engine.

What this spike did **not** do: it did not ship whisper.cpp inside Electron. Larger ggml sizes are now in `configs/whispercpp-sizes.json`. On this CPU, **multilingual base is live-viable only at 2000 ms + `audio_ctx` 768** (RTF 0.34). Quantized small is **not** live (RTF 10 at 500 ms, 1.16 at 2000 ms + trim). Core ML / Vulkan / CUDA builds and Windows/macOS binaries remain unmeasured.

### ggml versions and sizes

whisper.cpp does not invent a new architecture. It runs OpenAI Whisper checkpoints converted to **ggml**. Names and disk sizes from the [official model table](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md) and [Hugging Face mirror](https://huggingface.co/ggerganov/whisper.cpp):

**English-only (`.en`) vs multilingual.** Filename with `.en` = English tokenizer and English training. Filename without `.en` = multilingual (99 languages). VersAI v1 can ship `.en` if VRS-125 also chooses an English retrieval pivot; Epic 30 needs a non-`.en` (or a second model). Disk size is essentially the same for `.en` vs multilingual at a given tier.

**Unquantized (ggml f16-style) disk / typical RAM** ([whisper.cpp README](https://github.com/ggml-org/whisper.cpp)):

| Model               | Disk    | RAM (vendor)           | This spike                                                                                                   |
| ------------------- | ------- | ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| tiny / tiny.en      | 75 MiB  | ~273 MB                | **Measured** tiny.en (`models/ggml-tiny.en.bin`, 75 MiB on disk)                                             |
| base / base.en      | 142 MiB | ~388 MB                | **Measured** multilingual `ggml-base.bin`: fail-rtf 1.96 at 500 ms; **ok 0.34** at 2000 ms + `audio_ctx` 768 |
| small / small.en    | 466 MiB | ~852 MB                | Unquantized small unmeasured. Quantized `ggml-small-q5_1.bin` **fail-rtf** 10.07 / 1.16                      |
| medium / medium.en  | 1.5 GiB | ~2.1 GB                | Unmeasured                                                                                                   |
| large-v2 / large-v3 | 2.9 GiB | ~3.9 GB                | Unmeasured; too big for the §61 low-end story                                                                |
| large-v3-turbo      | 1.5 GiB | (decoder-shrunk large) | Unmeasured; interesting later “accurate” tier                                                                |

**Integer quantization** (same repo, extra files like `tiny.en-q5_1`, `tiny.en-q8_0`, `small-q5_1`, `large-v3-q5_0`):

| Example             | Disk    | Notes                             |
| ------------------- | ------- | --------------------------------- |
| tiny.en-q5_1        | 31 MiB  | Smallest common desktop candidate |
| tiny.en-q8_0        | 42 MiB  | Higher-quality quant than q5      |
| base.en-q5_1        | 57 MiB  |                                   |
| small.en-q5_1       | 181 MiB |                                   |
| medium.en-q5_0      | 514 MiB |                                   |
| large-v3-q5_0       | 1.1 GiB |                                   |
| large-v3-turbo-q5_0 | 547 MiB |                                   |

Quantization cuts disk and RAM; speed-up is hardware-dependent and **WER on tiny/base can drop**. Vendor guidance: larger models tolerate quant better; q4 on tiny/base is often poor. **Measured:** multilingual `ggml-small-q5_1.bin` (181 MiB) is **not** live on this CPU (RTF 10.07 at 500 ms, 1.16 at 2000 ms + `audio_ctx` 768). Quantizing small does not buy tiny’s speed. `tiny.en-q5_1` / `tiny.en-q8_0` are still unmeasured and are the next size-vs-speed experiment if the live model stays tiny-class.

**Other ggml variants** (not in the covering matrix): `small.en-tdrz` (tinydiarize speaker turns), distil-whisper conversions, community fine-tunes. Distil chunking is documented as incomplete in whisper.cpp — do not assume it is a drop-in.

**Runtime binaries** are a second axis, independent of ggml size: CPU (what we measured, `--no-gpu`), CUDA, Vulkan, Metal/Core ML on Apple. A Metal build on an M-series Mac can look nothing like this Ultra 7 CPU number. Decision 7 still applies: a Mac-only win must not silently become the product.

Download:

```bash
# Example: English small, unquantized
curl -L -o scripts/transcribe-spike/models/ggml-small.en.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin
```

Or use whisper.cpp’s `models/download-ggml-model.sh small.en`.

### `audio_ctx` (whisper.cpp only)

Default encoder context is 1500 positions ≈ 30 s. Setting **768** (~15 s) about halved encoder time on tiny.en at 2000 ms chunks (RTF 0.23 → 0.11). Values below ~768 can destabilise decoding (repeated first words); multiples of 64 work best. The spike passes this as `whisper-server --audio-ctx`. Transformers.js cannot trim.

---

## Sidecar vs Electron native addon

These are two different ways to _run_ whisper.cpp inside VersAI. **Both can ship in the Windows / macOS / Linux installers.** The sidecar is not a spike-only hack.

This repo already uses one of each:

- **Sidecar (ffmpeg):** a standalone program next to the app. `electron-builder.yml` lists `ffmpeg-static` / `ffprobe-static` under `asarUnpack`. Electron `spawn()`s it. The church never compiles C++.
- **Native addon (better-sqlite3):** a `.node` library loaded _inside_ the Electron process. It must match Electron’s ABI. `npmRebuild: false` plus `scripts/ensure-better-sqlite3-for-node.mjs` exist because Jest’s system Node and the app’s Electron are two different ABIs.

whisper.cpp can be either. The spike measured a **sidecar**: official `whisper-server` + a ggml file, one long-lived child, windowed WAV POST. That is the ffmpeg pattern, not the sqlite pattern.

```
Sidecar (recommended, what we measured)

  VersAI.exe
    └─ utility process
         spawn("resources/whisper-server")  ← separate OS process
              reads ggml-base.bin from extraResources

Native addon (not measured for product)

  VersAI.exe
    └─ utility process
         dlopen("whisper.node")             ← same process, Electron ABI
              reads ggml-base.bin from extraResources
```

The ggml file ships the same way in both cases (`extraResources`, **outside asar**). The difference is only the engine: a child binary vs an in-process `.node`.

### Yes — sidecar binaries go in the final platform builds

electron-builder would copy one prebuilt per OS/arch, the same way it already copies ffmpeg:

```text
extraResources:
  - from: resources/whisper/${platform}-${arch}/
    to: whisper
  - from: resources/whisper/models/ggml-base.bin
    to: whisper/models/ggml-base.bin
```

| Platform build    | What the installer contains                             |
| ----------------- | ------------------------------------------------------- |
| Windows x64       | `whisper-server.exe` + ggml + any required DLLs         |
| macOS arm64 / x64 | `whisper-server` (signed/notarized with the app) + ggml |
| Linux x64 / arm64 | `whisper-server` + `.so`s + ggml                        |

The church double-clicks Setup / dmg / AppImage. Transcription starts. **No compiler. No `npm install`. No first-run build.**

You can still choose to _download the ggml on first launch_ (smaller installer, needs network + a progress UI) or _bundle it_ (bigger installer, works offline). That is a download, not a compile. tiny.en is 75 MiB; multilingual base is ~142 MiB; quantized small is ~181 MiB.

### Then why mention first-run compile?

That failure mode belongs to **path 2 without prebuilds**: `npm install nodejs-whisper` (or a custom N-API module) triggers `node-gyp`, which needs Visual Studio Build Tools (~6 GB) on Windows, Xcode on macOS, or `build-essential` on Linux. On a locked-down church PC that is actually bad: no compiler, no admin rights, antivirus locking object files, 10–30 minutes if it works at all.

It is **not** inherent to shipping whisper.cpp.

|                                                      | Church PC compiles C++?           | Who feels the pain?                                                                    |
| ---------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------- |
| Sidecar, binaries in the installer                   | **Never**                         | Us: attach 3–6 whisper.cpp release tarballs in CI. whisper.cpp already publishes them. |
| Sidecar, binary in installer, model downloaded later | **Never**                         | Operator waits on a 75–181 MiB download once.                                          |
| Addon with **prebuilds** for this Electron version   | **Never**                         | Us: rebuild `.node` for every Electron upgrade, every OS/arch — the sqlite tax, twice. |
| Addon, compile on first run                          | **Yes — this is the non-starter** | The church. Do not do this.                                                            |

With prebuilds, an addon is also invisible to the operator. The remaining reasons to prefer the sidecar anyway:

1. whisper.cpp **already** ships per-platform release binaries. An Electron addon must be rebuilt whenever Electron’s Node ABI moves; this repo already pays that cost for sqlite and should not pay it again.
2. A crash in `whisper-server` kills the child. A crash in a `.node` can take down the process that loaded it.
3. The measured 2× from `audio_ctx` is a `whisper-server --audio-ctx` flag. Many Node wrappers never expose `whisper_full_params`.
4. `nodejs-whisper` fought `@huggingface/transformers` in one `node_modules` during this spike.

**Recommendation:** if VRS-137 picks whisper.cpp, ship the persistent `whisper-server` extraResource + utility process. That is what we timed. Do not compile on church hardware.

### Developer vs operator (sidecar)

|            | Developer                                                         | Operator                                                            |
| ---------- | ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| Day to day | Fetch the same tarball CI will ship. `npm test` never loads ggml. | Double-click installer.                                             |
| Wrong arch | Spawn fails; we can show “transcription unavailable”.             | Same, if we shipped the wrong build — a CI bug, not a user compile. |
| App update | Bump tarball URL / checksum.                                      | Update replaces `whisper-server`; ggml can stay cached.             |
| Disk       | This Ubuntu `whisper-server` is **1.3 MiB**. Models dominate.     | 75 MiB (tiny.en) to ~181 MiB (small-q5_1) extra on top of VersAI.   |

---

## Whisper.cpp vs Moonshine (pure pros and cons)

Numbers below are this host unless marked as vendor/ecosystem claims. [Resonant’s 2026 local-STT roundup](https://www.onresonant.com/resources/local-stt-models-2026) is useful context and is written for **Mac dictation**, not Electron live captions on Windows/Linux. They also sell Moonshine on Apple Silicon — treat their “streaming: Whisper = no” as product framing. We overlay LocalAgreement-2 on whisper.cpp windowed decode; that is streaming _policy_, not a streaming encoder.

Moonshine v2 English models are MIT. Non-English Moonshine weights use the [Moonshine Community License](https://huggingface.co/UsefulSensors/moonshine-tiny-ko/blob/main/LICENSE.txt) (commercial use capped around $1M revenue unless you register). Whisper (OpenAI) is MIT for every language. Moonshine covers **eight languages as separate monolingual models** (en, es, zh, ja, ko, vi, uk, ar). One multilingual ggml covers ~99.

### Moonshine — pros

- Fastest English live loop we measured: RTF **0.38**, p50/p95 **198 / 346 ms** at 500 ms (tiny ONNX).
- Architecture is built for streaming (sliding encoder, low revision of earlier tokens). Resonant’s “low hallucination” claim matches the known Whisper silence-loop problem.
- Transformers.js / ONNX: one JS codebase, no per-OS C++ binary, no Electron ABI rebuild.
- English MIT. Tiny is small enough for a constrained laptop.
- Vendor (and OpenASR-style) claims: larger Moonshine streaming models can match or beat Whisper Large v3 **on English** with far fewer parameters. **We only spiked tiny.**

### Moonshine — cons

- **English-only in the spike, and not a 99-language single file in the product sense.** Other languages are separate models + a community license that is a commercial risk if VersAI grows.
- Transformers.js ONNX Whisper (different family) cannot trim `audio_ctx`. Moonshine does not need that trim because it is not a 30 s encoder — but you also do not get whisper.cpp’s encoder-window knob.
- No measured Metal/CUDA path in this harness; we ran CPU ONNX.
- Live path still shares the machine with VRS-127 embeddings (contend p95 **949 ms** unless serialized).
- Shipping ONNX + Transformers.js is a large JS tree unless you trim hard (spike caches were ~776 MiB; a production ship would be smaller, not tiny).

### whisper.cpp — pros

- **Multilingual in one ggml.** Swap `tiny.en` for `ggml-base.bin` / `ggml-small-q5_1.bin` without a second engine. Epic 30 does not need a new family. License is MIT.
- Same tiny.en weights that **fail live in Transformers.js** (RTF 1.13) stay under RTF 1 as persistent `whisper-server` (0.82 at 500 ms).
- Unique lever: `audio_ctx=768` → RTF **0.11** at 2000 ms on tiny.en.
- Size ladder and quantization: 31 MiB q5 tiny.en up to 2.9 GiB large. Sidecar binary is 1.3 MiB; the model is the disk cost.
- Ships like ffmpeg: extraResources, no church-side compile, crash isolated to the child.
- Huge ecosystem (ggml, Core ML, CUDA, Vulkan) for later speed-ups. A Mac Metal win must still be re-measured on Windows/Linux (Decision 7).

### whisper.cpp — cons

- At **500 ms** on tiny.en it is slower than Moonshine tiny (0.82 vs 0.38). Live captions will feel a bit later unless you use a longer window + `audio_ctx`.
- Encoder is still Whisper: 30 s mel by default, **known hallucination / silence loops**. LA-2 and VAD reduce how much of that reaches the glass; they do not rewrite the model.
- “Streaming” is windowed batch, not Moonshine’s streaming encoder. Partial tokens revise more.
- Larger ggml: multilingual **base fails 500 ms** (RTF 1.96) and **passes 2000 ms + `audio_ctx` 768** (RTF 0.34). Quantized **small fails both** (10.07 / 1.16). JFK WER stayed ~0.23 — this clip does not show an accuracy win from stepping up.
- Per-platform binary in the installer (3–6 tarballs). Wrong arch = spawn failure. Same class as ffmpeg, which we already handle.
- English-only `.en` is a bit better on English at the same size; shipping one multilingual file is the right product default if language coverage matters, at a small English WER cost.

### How to choose (given multilingual matters)

| If this is the constraint                                                      | Prefer                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Lowest English caption latency on a laptop                                     | Moonshine tiny (measured)                                                            |
| One engine for English **and** Spanish/French/… sermons without a second stack | **whisper.cpp multilingual ggml**                                                    |
| Commercial license with no revenue cap on non-English                          | **whisper.cpp** (MIT)                                                                |
| Avoid native packaging work entirely                                           | Moonshine ONNX (JS only)                                                             |
| Avoid compiling on church PCs                                                  | Either, if whisper.cpp is the **sidecar**                                            |
| Match cloud-class English WER later                                            | Unmeasured: Moonshine small/medium streaming, or whisper.cpp small/medium — not tiny |

Qwen 0.6B is a third family (30 languages, prompt/hotwords) that failed the live gate here (rolling RTF 3.10) and packages as ~4 GiB Python. It is not a v1 alternative to these two.

**Chosen split:** Moonshine tiny for v1 English (VRS-137). whisper.cpp multilingual base sidecar for Epic 30 when default spoken language is not English (VRS-149), at 2000 ms + `audio_ctx` 768. Tiny.en remains the fastest whisper.cpp loop but is English-only; quantized small is not live on this CPU.

## Isolation checklist

- No imports from `src/`.
- Nested `package.json` (`tsx` only in committed deps).
- `.gitignore`: `results/`, `models/`, `vendor/`, `.venv/`, synthetic WAVs.
- ESLint ignores `results/`, `vendor/`, `.venv/`.
- Root script: `"spike:transcribe": "npm --prefix scripts/transcribe-spike run spike --"`.
