# VRS-450

## Design Review

design450 recommended a host-specific optional dependency, shared native FFprobe module path and strict qualification before either tool runs. Preserve existing non-ARM packages and keep the diagnostics and import contracts stable. The pinned @ffprobe-installer/darwin-arm64 5.0.1 package contains an ARM64 Mach-O with 19 system dependencies under /System/Library and /usr/lib. The current ffprobe-static package contains Intel executables in both Mac folders. The ffmpeg-static b6.1.1 Apple Silicon asset is ARM64. Use absolute lipo from the macOS CI image, only in qualification. Test both tools, missing packages, wrong slices, ASAR, native smoke and app import. Two independent reviews including filesystem security apply.

## Implementation evidence

Native Mac qualification uses lipo before both direct tool invocations. Non-Mac paths are unchanged. During packaging a platform-specific exclusion alone replaced the main file list and broadened inclusion to the workspace. The build failed reading a transient lint cache. Retained the explicit file allowlist on each platform with YAML aliases and used target OS exclusions instead of host platform variables. The Linux builder debug manifest and unpacked directory confirm the allowlist and only linux/x64/ffprobe. All 13 local directory smoke phases passed, including the WAV and app import, with empty PATH. CI remains responsible for native Mac execution and installed Windows and Linux paths.

## Implementation review 1 — PASS

review450 and security450 passed all seven dimensions including filesystem security on 4110373f. Both verified native architecture and dependencies. review450 additionally simulated a missing package through probeFile and verified zero process launches, preserved fingerprint, absent duration and topology, and reinstall guidance. This was an in-memory check. Typecheck and lint exited zero with three existing warnings. Full Jest passed 3,802 tests with one skip. All 67 focused tests, Electron build and the 13 Linux directory qualification steps passed.

## Completion summary

Ship the target probe only, verify native Mac architecture in qualification and preserve the existing one-second WAV, import and empty PATH checks. Native installed CI is mandatory before merge. The previous timeout is not conclusively attributed to Intel translation.
