# VRS-466 Log

## Design Review (2026-12-26)

### Blast radius

- **Bundled assets & packaging:**
  - `resources/models/speaker-detection/reverb-campplus-v1/segmentation.onnx` (9,512,223 B, SHA-256 `8249e2e323f8fb0566a387d94b40a73d0b75d54ee60d02dcd729a56a5ba8ecea`) — verified copy from local cache.
  - `resources/models/speaker-detection/reverb-campplus-v1/embedding.onnx` (29,596,979 B, SHA-256 `98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5`) — verified copy from local cache.
  - `electron-builder.yml` — add `resources/models/speaker-detection` → `models/speaker-detection` to `extraResources`.
- **Main process resolution:**
  - `src/main/speakerDiarization/speakerPack.ts` — add `resolveBundledSpeakerPackDir()` mirroring `resolveBundledRetrievalDir()` (`VERSAI_BUNDLED_SPEAKER_PACK_DIR`, `process.resourcesPath/models/speaker-detection/reverb-campplus-v1`, `<appPath>/resources/models/speaker-detection/reverb-campplus-v1`, `<cwd>/resources/models/speaker-detection/reverb-campplus-v1`). Update `resolveVerifiedSpeakerPack(root, bundledDir?)` to check bundled dir first, then fall back to `userData/models/speaker-detection/reverb-campplus-v1`. Keep `installSpeakerPack` exported for backward compatibility / recovery if a stripped dev checkout lacks bundled files.
  - `src/main/speakerDiarization/speakerDiarizationHost.ts` — check line 307 (`speaker-pack-missing` messaging stays graceful if missing/corrupt).
- **Renderer UX simplification:**
  - `src/renderer/src/components/settings/sections/SpeakerDetectionControl.tsx` — retain the **Speaker detection** on/off toggle, show built-in ready status when installed, and remove the separate "Download speaker pack" prompt/button when bundled assets are present (still failing gracefully if missing/corrupt).
  - `src/renderer/src/components/serviceReview/SpeakerDetectionPrompt.tsx` — remove "Optional speaker pack" wording and report built-in readiness cleanly.
  - `src/renderer/src/components/archive/useDetectSpeakers.ts` — update `'speaker-pack-missing'` copy so it no longer tells operators to download a pack in Settings.
  - `src/renderer/src/components/settings/settingsSearch.ts` — update `speaker-detection` keywords to remove obsolete `download`.
- **Tests:**
  - `tests/unit/speakerDiarization/speakerPack.test.ts` — test bundled resolution precedence, fallback to `userData`, and graceful `null` / `installed: false` when missing or corrupt.
  - `tests/unit/components/SpeakerDetectionControl.test.tsx` — verify simplified built-in UX (toggle retained, no download button when installed, graceful error when unavailable).

### Duplication check

- Mirrors the existing `resolveBundledRetrievalDir()` pattern in `src/main/retrieval/bundledArtifacts.ts` and `extraResources` layout in `electron-builder.yml`.
- Reuses `packComplete(dir, files, true)` from `src/main/modelFileInstaller.ts` for checksum/size verification.

### Edge cases & failure modes

- Stripped dev checkout or corrupt bundled `.onnx` file → `packComplete` fails safely, returns `null` / `installed: false` without throwing or crashing startup or Service Review.
- Older install with valid `userData` pack and missing bundled dir → falls back seamlessly to `userData`.
- `VERSAI_BUNDLED_SPEAKER_PACK_DIR` env override allows deterministic tests and replay harnesses without mutating `process.resourcesPath` or `userData`.

### Test plan

- Run `npm run typecheck`, `eslint` on touched files, and all speaker diarization / component tests matching `speakerPack|SpeakerDetection|speakerDiarization`.
- Run fresh independent read-only implementation review before opening the PR.

## Implementation Review — Pass 1 (2026-12-26)

- **Overall verdict:** `PASS` across all 7 dimensions (UX, Correctness, Edge cases, Performance, Testing, Architecture, Consistency).
- **Non-blocking observations:**
  - `speakerDiarization:installPack` and `useSpeakerPackStore.install` remain intact for backward compatibility (unreferenced by UI).
  - No `NOTICE`/`LICENSE` file under `resources/models/speaker-detection/` (matches existing `resources/models/*` directories).
  - `getSpeakerPackStatus` re-hashes ~39.1 MB on each check (pre-existing async behavior off render path).

## Completion Summary

- **Bundled speaker diarization pack (~39.1 MB):** Copied verified `segmentation.onnx` (9,512,223 B, SHA-256 `8249e2e323f8fb0566a387d94b40a73d0b75d54ee60d02dcd729a56a5ba8ecea`) and `embedding.onnx` (29,596,979 B, SHA-256 `98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5`) from local cache into `resources/models/speaker-detection/reverb-campplus-v1/` (zero network download) and wired `resources/models/speaker-detection` → `models/speaker-detection` in `electron-builder.yml` `extraResources`.
- **Automatic bundled resolution:** Added `resolveBundledSpeakerPackDir()` in `src/main/speakerDiarization/speakerPack.ts` (matching `resolveBundledRetrievalDir()` candidate order) and updated `resolveVerifiedSpeakerPack` / `getSpeakerPackStatus` to prefer verified bundled files and fall back safely to `userData` (returning `null` / `installed: false` if missing or corrupt).
- **Simplified Settings & Service Review UX:** Kept the **Speaker detection** on/off toggle in `SpeakerDetectionControl.tsx`, removed the download button/prompt, showed `"Speaker detection · Built-in · Ready"`, updated `SpeakerDetectionPrompt.tsx`, `useDetectSpeakers.ts`, and `settingsSearch.ts` to remove obsolete download wording, and handled missing/damaged files gracefully with `"Retry check"`.
- **Verification:**
  - `npm run typecheck`: exit 0 (`typecheck:node` and `typecheck:web`)
  - `npx eslint` on all touched/added TS/TSX files: exit 0 (0 errors, 0 warnings)
  - `tests/unit/speakerDiarization/` (13 suites), `tests/unit/ipc/speakerDiarizationHandlers.test.ts`, `tests/unit/components/SpeakerDetectionControl.test.tsx`, `tests/unit/components/ArchiveWorkspace.test.tsx` (42/42): all passed.
