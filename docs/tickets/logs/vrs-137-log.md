# VRS-137 — Implement the transcription engine abstraction and first backend

**Ticket:** VRS-137
**Epic:** 28 — Live Audio & Transcription
**Status:** Complete
**Opened:** 2026-08-19

## Design Review

**Date:** 2026-08-19
**Tree:** `vrs-137` from `origin/main` at `d932a71` (VRS-136 merged)
**Verdict:** **Proceed as scoped.** Moonshine tiny in a dedicated utility process; two-tier display/retrieval consumers stay VRS-138; panel UI stays VRS-139; whisper.cpp stays VRS-149.

### Blast radius

| Module                                                          | Why                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------ |
| **New** `src/shared/transcription.ts`                           | Engine iface, config, hypotheses, status                     |
| `src/shared/audioPcm.ts`                                        | PCM16 → Float32 for ASR                                      |
| `src/shared/ipc/versaiApi.ts`                                   | `VersaiTranscriptionApi`                                     |
| `src/shared/diagnostics.ts`                                     | `LogArea: 'transcription'`                                   |
| **New** `src/main/transcription/moonshineTransformersEngine.ts` | Window decoder via Transformers.js ASR pipeline              |
| **New** `src/main/transcription/decodeScheduler.ts`             | Windowed 500 ms / VAD-gated decode-once                      |
| **New** `src/main/transcription/mlSerialize.ts`                 | Serialize ASR decode vs embedding                            |
| **New** `src/main/transcription/transcriptionHost.ts`           | Subscribe VAD PCM/events; fork utility; broadcast hypotheses |
| **New** `src/main/transcription/utilityEntry.ts`                | Utility-process entry                                        |
| **New** `src/main/transcription/backends.ts`                    | Registry so VRS-149 can add whisper.cpp without IPC rewrite  |
| `src/main/ipc/handlers/transcription.ts`                        | start/stop/status; hypothesis event                          |
| `src/main/retrieval/modelManager.ts`                            | `embedWithActive` uses serialize lock                        |
| `src/preload/index.ts`                                          | Bridge                                                       |
| `src/renderer/src/hooks/useLiveTranscription.ts`                | Operator-only start/stop with capture; no panel              |
| Tests under `tests/unit/transcription/`                         | Real adapter + scheduler + IPC; live HF test opt-in          |

**Must not touch:** spike imports; live transcript panel; whisper.cpp; output compositor.

### Duplication check

- Spike Transformers ASR adapter: **reimplement**, do not import `scripts/transcribe-spike`.
- VRS-127 ModelManager is retrieval/vector artifacts — **do not fold ASR into it**. Share HF optional dep + `env.cacheDir` under `userData/models/transformers` + serialize mutex.
- Worklet RMS stays metering; VAD stays timing; decode policy lives in the scheduler, not `TranscriptionEngine`.

### Interface proposal

```text
Renderer PCM → queue → VadPipeline
  → TranscriptionHost (scheduler)
  → utility process Moonshine tiny
  → TranscriptionHypothesis (partial | final)
```

- `TranscriptionEngine`: `start(config)`, `pushAudio(pcm)`, `onHypothesis(cb)`, `stop()`.
- Scheduler owns `windowed` vs `vad-gated-decode-once`; VAD events are inputs, not `shouldDecode` on the engine.
- Default live wiring: **500 ms windowed**. Config knobs exist; dual consumer streams deferred to VRS-138.
- Backend registry: default `moonshine-tiny-transformers`.

### Edge cases

- Missing Transformers optional dep → typed error, no silent fake ASR in production.
- Rapid start/stop: no leaked utility process.
- Capture pause / VAD session reset: flush or discard buffer.
- Empty windows skipped (`minWindowMs`).
- Concurrent embeddings serialized behind ASR display SLO.
- Utility crash → error status; restart without app relaunch.

### Test plan

- **Always:** production `MoonshineTransformersEngine` with injected pipeline (not a copy-paste fake path); scheduler policies; start/stop cleanup; IPC operator gate; registry can register a second backend.
- **Opt-in:** `VERSAI_ASR_INTEGRATION=1` live Moonshine + fixture; skip when weights/runtime absent.

### Too large?

No split if fences hold. Two-tier productization is VRS-138.

**Verdict:** Proceed with implementation.

## Implementation Review

### Iteration 1 — 2026-08-19 — **CHANGES_REQUIRED**

Independent reviewers: [Bugbot](d7d61a29-c132-4c57-a778-31ad35da4db7), [Security Review](939a7c8d-c577-48ad-bc7d-55a140bb1612) (no medium+ IPC findings), [implementation dimensions](775ee14d-b5cf-434d-b025-2d852452ba58).

Required: cross-process ML lock, windowed `final` on leftover audio, reject utility start errors immediately, production adapter + scheduler tests, start-failure logging, discard buffer on VAD reset/pause.

### Iteration 2 — 2026-08-19 — **CHANGES_REQUIRED**

Lock handshake was notify-then-decode (no ack). `start`/`stop` could leave `running` with no child. Utility crash after `ready` but before `running` did not detach.

### Iteration 3 — 2026-08-19 — **CHANGES_REQUIRED**

`startGeneration` fixed delayed-ready+stop but not overlapping restart: stale `detach()` and old child `exit` could tear down the new session.

### Iteration 4 — 2026-08-19 — **CHANGES_REQUIRED** (Edge cases)

Identity check on `exit` was not applied to `message`; a late `error` from a killed child could `detach()` the new utility.

### Iteration 5 — 2026-08-19 — **PASS**

[Implementation dimensions](3b6152a3-b924-492a-8373-d69d5b46850a): all seven dimensions PASS. Security reviews remained no medium+. Follow-up from [Bugbot](f7ea34c1-a915-4652-a746-84deda0a3b46): unpack `transcriptionUtility.js` from asar and keep scheduler `audioTimeMs` across `resetBuffer`.

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 785 passed / 1 skipped (`VERSAI_ASR_INTEGRATION=1` live weights).

## Implementation summary

Shipped `TranscriptionEngine` and Moonshine tiny (`onnx-community/moonshine-tiny-ONNX`) via `@huggingface/transformers` in an Electron utility process. The decode scheduler owns 500 ms windowed policy (default) and VAD-gated decode-once; VAD is an input, not `shouldDecode`. Main holds `withMlLock` until the utility receives `ml-lock-ack` so embeddings wait during ASR. Operator IPC `transcription:start|stop|get-status` broadcasts hypotheses to the main window only. Capture enables ASR through `useLiveTranscription` with no panel (VRS-139). A backend registry is the VRS-149 seam. CI uses the production adapter with an injected pipeline; live HF download is opt-in.

## Follow-up — 2026-08-22 — ASR never produced text

**Symptom:** Live Audio meter moved; Live Transcript panel stayed on “Waiting for speech…”.

**Evidence:** `~/.config/versai-electron/logs/versai-2026-08-22.log` recorded
`Transcription runtime unavailable: @huggingface/transformers is not installed` even though the
optional package is present. Requiring the Vite-bundled
`out/main/chunks/transformers.node-*.js` throws
`Could not dynamically require "../bin/napi-v3/linux/x64/onnxruntime_binding.node"`. The catch
in `createTransformersMoonshineAsr` mapped every load failure to “not installed”, so the
operator UI never showed the real failure.

**Fix:** keep `@huggingface/transformers` / `onnxruntime-node` / `onnxruntime-web` / `sharp`
external in `electron.vite.config.ts`; unpack those packages (and utility chunks) in
`electron-builder.yml`; surface the underlying error in the transcript panel.

**Follow-up 2 — 2026-08-22 — `npm run start` blocked the PCM worklet**

`electron-vite preview` inlined `pcmCaptureProcessor.js` as a `data:text/javascript` URL
(`assetsInlineLimit`). Chromium then blocked `audioWorklet.addModule` under
`script-src 'self'` (terminal 31, production preview). Capture, ASR, and live suggestions
therefore received no PCM even after Transformers was externalized. Semantic search uses the
same Transformers load path; import failures now keep the underlying message instead of
“not installed”.

### Iteration 6 — 2026-08-22 (follow-up `0424c4a`) — **CHANGES_REQUIRED**

Independent reviewers: [Bugbot](fe0d5c6e-4788-4d37-8bc7-094dd3891e02), [implementation dimensions](32e83b56-c5a8-4fc8-b015-72a3ea36d596). Security review not re-run (no IPC surface change).

| Dimension    | Verdict           | Notes                                                                                                                                                                                                                                                                                                                |
| ------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS              | Real ASR errors replace misleading idle copy; transcript gets more space when suggestions empty (`OutputPreviewColumn.tsx:32–69`).                                                                                                                                                                                   |
| Correctness  | PASS (unverified) | Externalize + unpack matches root cause (`electron.vite.config.ts:28–40`, `electron-builder.yml:18–21`); error chain wired (`moonshineTransformersEngine.ts:35–39` → `useLiveTranscription.ts:17–30` → `LiveTranscriptPanel.tsx:51–58`). Packaged native-addon load **unverified** without a built AppImage/deb run. |
| Edge cases   | CHANGES_REQUIRED  | [Bugbot] `useLiveTranscription.ts:17–31` — in-flight `transcription.start()` `.then()` has no generation guard; rapid capture off/on can apply a stale error or clear a real one.                                                                                                                                    |
| Performance  | PASS              | No new live-path work; unpack is required for native addons.                                                                                                                                                                                                                                                         |
| Testing      | CHANGES_REQUIRED  | Panel error display tested (`LiveTranscriptPanel.test.tsx:162–175`); hook IPC→store propagation and `createTransformersMoonshineAsr` import-error detail untested.                                                                                                                                                   |
| Architecture | PASS              | Error state in hook/store; display in component; build config at correct layer.                                                                                                                                                                                                                                      |
| Consistency  | PASS              | Mirrors `ffmpeg-static` unpack and existing `pptx-glimpse` externalization.                                                                                                                                                                                                                                          |

**Required before PASS:**

1. Guard `useLiveTranscription` start callback with a generation/cancelled flag so stale `transcription.start()` responses cannot mutate `transcriptionError` after capture stops or a newer start begins.
2. Add `tests/unit/hooks/useLiveTranscription.test.tsx` covering start failure → store error and successful start → error cleared.
3. Add unit test in `moonshineTransformersEngine.test.ts` asserting a failed `@huggingface/transformers` import preserves the underlying message in the thrown error.

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 983 passed / 1 skipped.

### Iteration 7 — 2026-08-22 — **PASS**

Independent reviewers: [Bugbot](82df6cac-fbf4-45d0-9039-ccc3161e1442) (no bugs), [implementation dimensions](1dc92811-4343-47da-bfdf-653b71518560). Security review not re-run (no IPC / preload / path / SQL change; CSP is stricter by dropping the `data:` worklet).

| Dimension    | Verdict | Notes                                                                                                                                                                                                                 |
| ------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX           | PASS    | Stale start failures no longer paint after capture off; worklet load restores PCM to the meter and transcript.                                                                                                        |
| Correctness  | PASS    | `?url&no-inline` + `assetsInlineLimit` emit `pcmCaptureProcessor-*.js`; bundle is `new URL(..., import.meta.url)` not a `data:` URL. Iteration 6 items 1–3 implemented. Packaged AppImage ONNX load still unverified. |
| Edge cases   | PASS    | `cancelled` flag in `useLiveTranscription.ts:17–36` ignores in-flight `start()` after disable/restart.                                                                                                                |
| Performance  | PASS    | One extra same-origin worklet fetch at capture start.                                                                                                                                                                 |
| Testing      | PASS    | `useLiveTranscription.test.tsx` (failure / clear / stale); `moonshineTransformersEngine.test.ts` import-error detail; capture `addModule` is not `data:`.                                                             |
| Architecture | PASS    | Shared `src/main/ml/huggingfaceTransformers.ts` for ASR and embeddings.                                                                                                                                               |
| Consistency  | PASS    | Externalize + unpack still follow ffmpeg / pptx-glimpse; Jest `?url` mapper covers `no-inline`.                                                                                                                       |

Quality gates: `npm run typecheck` 0 errors; `npm run lint` 0 warnings; `npm test` 987 passed / 1 skipped.
