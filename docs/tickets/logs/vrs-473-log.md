# VRS-473 Log

## Design Review (2026-12-26)

### Blast radius

- **New modules:**
  - `src/media/ocrService.ts` — bundled `tesseract.js` (WASM) + `eng.traineddata(.gz)` worker wrapper returning TSV for existing `readLyricFrame(tsv)` parsing, plus `probeBundledOcr()`.
  - `src/main/tools/ytDlpManager.ts` — managed `yt-dlp` installer/updater/remover under `<userData>/tools/` with SHA-256 verification against official `SHA2-256SUMS`, atomic temp-file replace, and `resolveYtDlpPath()` preferring managed over system `PATH`.
- **Modified media / IPC / packaging:**
  - `src/media/recordingLyrics.ts` — use `resolveYtDlpPath()` instead of hardcoded `'yt-dlp'`, and use `ocrService.recognizeFrameTsv()` when bundled OCR is ready (keeping `readLyricFrame()` unchanged).
  - `src/media/recordingMethods.ts` — probe bundled WASM OCR first and probe `resolveYtDlpPath()` for YouTube availability + source/version/bytes.
  - `src/main/ipc/handlers/recordingLyrics.ts` — register `songs:installYtDlp`, `songs:removeYtDlp`, and `songs:ytDlpStatus` (guarded by `mainFrame` check matching `songs:recordingTools`).
  - `src/preload/index.ts` & `src/shared/ipc/versaiApi.ts` — expose `installYtDlp`, `removeYtDlp`, `ytDlpStatus` on `window.api.songs`.
  - `src/shared/recordingLink.ts` — extend `RecordingTools` with optional `youtubeSource`, `youtubeVersion`, `youtubeBytes`.
  - `electron-builder.yml` — add `tesseract.js`, `tesseract.js-core`, `@tesseract.js-data/eng` to `asarUnpack` (and `resources/models/ocr` if copied).
- **Modified renderer UI:**
  - `src/renderer/src/components/workspace/PrepareLyricsDialog.tsx` — show inline **Install yt-dlp** button with busy/error feedback when YouTube link is pasted and `tools.youtube === false`, immediately unlocking without restart.
  - `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx` — add **Optional Tools** section showing `yt-dlp` (Install / Update / Remove) and **Tesseract OCR (English)** (`Built-in · Ready`).
- **Tests:**
  - `tests/unit/tools/ytDlpManager.test.ts` (new) — checksum parsing, SHA-256 mismatch rejection preserving existing binary, atomic install/replace, managed-over-`PATH` resolution, removal of managed binary only.
  - `tests/unit/media/ocrService.test.ts` (new) — bundled OCR probe and TSV passthrough into `readLyricFrame`.
  - Update existing `recordingLyrics` / `PrepareLyricsDialog` tests if needed.

### Duplication check

- Reuses `readLyricFrame(tsv)` in `src/media/recordingLyrics.ts` unmodified.
- Reuses existing `songs:recordingTools` IPC sender/frame guard pattern.
- Reuses `ModelsHubPanel` (`SettingsGroup`, `Button`, `Badge`, `useToast`) and `PrepareLyricsDialog` probe state.

### Edge cases & failure modes

- **Failed / corrupted `yt-dlp` download:** Downloaded to `<dest>.tmp` first; SHA-256 verified against `SHA2-256SUMS`; temp file deleted on mismatch/network error, leaving any prior working binary untouched.
- **No OS `PATH` mutation:** VersAI never edits Windows Registry or shell rc files; managed `yt-dlp` works immediately inside VersAI without restarting.
- **System `yt-dlp` present:** Reported as `source: 'system'`; Remove is disabled for system installs.
- **OCR unavailable in test env:** `probeBundledOcr()` checks filesystem existence cleanly; `recordingMethods` falls back gracefully if missing.

### Test plan

- `npm run typecheck`, `eslint` on all touched files, targeted Jest suites (`ytDlpManager.test.ts`, `ocrService.test.ts`, `recordingLyrics` / `PrepareLyricsDialog` / `ModelsHubPanel` tests).
- Fresh independent read-only implementation review before committing/pushing PR.

## Implementation Review

### Pass 1 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `aaf35189-a3c6-419b-9126-37c67e22e117`):

- Flagged missing `<resourcesPath>/app.asar.unpacked/node_modules/@tesseract.js-data/eng/...` path in `resolveBundledOcrLocation()`.
- Flagged missing concurrency guard / unique temp filename / post-download `--version` probe in `ytDlpManager.ts`.
- Flagged hardcoded OCR badge in `ModelsHubPanel.tsx` and missing inline Update/Remove controls in `PrepareLyricsDialog.tsx`.
- Flagged duplicated `YtDlpStatus` type across `ytDlpManager.ts`, `versaiApi.ts`, and `ModelsHubPanel.tsx`.
- Flagged missing `disposeOcrWorker()` call, per-frame OCR timeout/abort handling, and tautological `ocrService.test.ts`.

### Pass 2 (2026-12-26) — `CHANGES_REQUIRED`

Fresh independent read-only review (`research` subagent `09d4d88e-e0f4-40fe-bc58-91d7ec48e862`):

- Flagged `onAbort` listener leak across multi-frame videos in `src/media/ocrService.ts`.
- Flagged vacuous `${dest}.tmp` assertion in `tests/unit/tools/ytDlpManager.test.ts`.
- Minor polish: Prettier warning and Update vs Install toast wording in `ModelsHubPanel.tsx`.

Fixes applied after Pass 2:

- Stored `onAbort` in `src/media/ocrService.ts` and removed it in `finally`.
- Tightened `tests/unit/tools/ytDlpManager.test.ts` to assert `(await fs.readdir(toolsDir)).filter((name) => name.endsWith('.tmp'))` equals `[]`.
- Fixed Prettier warning and distinguished `"yt-dlp updated and verified."` vs `"yt-dlp installed and verified."` in `ModelsHubPanel.tsx`.

### Pass 3 (2026-12-26) — `PASS`

Fresh independent read-only review (`research` subagent `f36754e7-0299-43b0-93c2-71c5d6ed2cae`):

- **UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency:** ALL `PASS`.
- **Security / IPC Audit:** `PASS` (`mainFrame` sender checks on all 3 new IPC handlers, zero-arg preload wrappers, `execFile` with no shell interpolation, HTTPS official GitHub release + strict SHA-256 verification before atomic rename, zero OS `PATH` mutation).

Non-blocking minor notes recorded:

1. Deliberate packaging divergence: implemented via `@tesseract.js-data/eng` + `asarUnpack` in `electron-builder.yml` (resolved from `app.asar.unpacked` by `resolveBundledOcrLocation()`) instead of duplicating `eng.traineddata` into `resources/models/ocr/` via `extraResources`.
2. Component tests for `PrepareLyricsDialog` inline Install/Update/Remove and `ModelsHubPanel` Lyric Import Tools rows can be added in a future test pass; `ytDlpManager` and `ocrService` core paths are unit tested.

## Completion Summary

Delivered bundled cross-platform WASM OCR and managed one-click `yt-dlp` install/update/remove:

- Added `tesseract.js@7.0.0` + `@tesseract.js-data/eng` (`asarUnpack` in `electron-builder.yml`) and `src/media/ocrService.ts` (`resolveBundledOcrLocation`, `probeBundledOcr`, `recognizeFrameTsv`, `disposeOcrWorker` with 10s per-frame timeout and proper abort listener cleanup).
- Added `src/main/tools/ytDlpManager.ts` (managed `<userData>/tools/` install/update/remove, official `SHA2-256SUMS` verification, UUID temp file + atomic rename, in-flight mutex, `resolveYtDlpPath()` preferring managed over system `PATH`).
- Shared `YtDlpSource` and `YtDlpStatus` in `src/shared/recordingLink.ts`.
- Wired `songs:ytDlpStatus`, `songs:installYtDlp`, and `songs:removeYtDlp` (all `mainFrame`-guarded) in `src/main/ipc/handlers/recordingLyrics.ts`, `src/preload/index.ts`, and `src/shared/ipc/versaiApi.ts`.
- Updated `src/media/recordingLyrics.ts` and `src/media/recordingMethods.ts` to use bundled OCR and `resolveYtDlpPath()`.
- Updated `src/renderer/src/components/workspace/PrepareLyricsDialog.tsx` (inline Install/Update/Remove `yt-dlp` without restart) and `src/renderer/src/components/settings/sections/ModelsHubPanel.tsx` (**Lyric Import Tools** section with live OCR badge and `yt-dlp` management).
- Verified with `eslint` (0 errors, 0 warnings on touched files), `npm run typecheck` (exit 0), and Jest (`3/3` suites, `10/10` tests passed).
