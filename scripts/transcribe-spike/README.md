# VRS-134 transcription spike (throwaway)

Isolated harness. **Do not import from `src/main`, `src/renderer`, or `src/shared`.**

```bash
# Synthetic WAV for VAD/queue; JFK sample is committed under fixtures/speech/
npx tsx scripts/transcribe-spike/src/generateFixture.ts

# Covering matrix (clocked producer by default; use --burst for CI-speed fake runs)
npm run spike:transcribe -- --burst
npm run spike:transcribe -- --clocked   # default

# Approximated mid/low: configs include taskset -c 0-5 / 0-1; the CLI respawns under taskset
npm run spike:transcribe -- --config scripts/transcribe-spike/configs/approx-low-moonshine.json

# Frame timing with comparable CPU load in main / renderer Worker / utilityProcess
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts main
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts renderer-worker
ELECTRON_DISABLE_SANDBOX=1 npx electron scripts/transcribe-spike/src/placement/electron-main.ts utility-process
```

Hardware tiers: this machine is recorded as **high**. Approximate **mid** with `taskset -c 0-5` and **low** with `taskset -c 0-1` (applied by the CLI, not labels-only).

Optional real runtimes (install / download only under this folder, not the app root):

```bash
cd scripts/transcribe-spike
npm install @huggingface/transformers   # Whisper + Moonshine ONNX
# Native whisper.cpp: official Ubuntu x64 tarball + ggml-tiny.en.bin (gitignored)
#   vendor/whisper-bin-ubuntu-x64/ from https://github.com/ggml-org/whisper.cpp/releases
#   models/ggml-tiny.en.bin from https://huggingface.co/ggerganov/whisper.cpp
# Do not npm-install nodejs-whisper next to Transformers.js; they fight over node_modules.
```
