# Desktop release qualification

A passing run applies to the tested OS, architecture, build and workflow. An installer that opens can still fail when an operator connects a second screen or denies a permission.

## Automated checks

The [native workflow](../.github/workflows/packaged.yml) runs on pull requests, main and manual dispatch. Download the matching packaged JSON artifact from the Actions run. Record the run link and revision with each result. A failed phase identifies the first incomplete check. Later steps are skipped. The artifact excludes paths, log text, images, user data and recordings.

| Platform | Production files under test | Scope |
| --- | --- | --- |
| Ubuntu 24.04 x64 | Debian package installed on an ephemeral runner | X11 with Xvfb and Chromium sandbox enabled |
| Windows Server 2022 x64 | NSIS silent installation in a disposable runner directory | Windows desktop with no Office dependency |
| macOS 15 Intel and macOS 26 Apple Silicon | Unsigned app bundle copied to a fresh directory | Native runner architecture recorded in the report |

On macOS, the media check uses the builder’s `/usr/bin/lipo` to verify a native slice in both packaged media tools before running them. Build each target on its native runner with optional dependencies installed. The Apple Silicon package uses `@ffprobe-installer/darwin-arm64` because the binary in the ARM folder of `ffprobe-static` 3.1.0 is Intel-only. Operators do not need lipo or Rosetta for these tools.

Each run uses a temporary profile outside the checkout and an empty tool search path. It checks packaged status, native architecture and profile identity. It creates a one-second WAV, checks its duration with bundled FFprobe and imports it through the media library. It reads embedded MP4 subtitles, verifies missing OCR and YouTube guidance, imports a separate SRT via New Song and saves the result. It creates and saves a plan through the desktop API, quits, relaunches and verifies both the exact plan and library lyrics. Only the native file chooser is substituted. Remote websites, installer prompts, signed distribution, updates, OS trust dialogs and physical equipment require separate testing.

For local diagnosis use Node 24, run `npm ci`, `npm run build:unpack` and `npm run test:packaged-desktop` from the repository root. Read `dist/qualification.json`. This default tests directory builds. On Linux, local Playwright defaults to disabling the Chromium sandbox during automation. CI requires the sandbox. Never launch a production session with those automation flags. To exercise a locally extracted Debian payload, use `dpkg-deb -x dist/<package>.deb dist/deb-install` and `VERSAI_TEST_ARTIFACT=deb-extracted npm run test:packaged-desktop`. This skips installation scripts.

## Release checklist

Use a clean account with a disposable plan and a private test display. Record the build, OS version, architecture, package type, hardware model, expected and actual outcome, and a reason for each failed, unsupported or skipped check. Record a pass only after observing the result. Redact personal filenames and device identifiers. Keep any failed live safety or data persistence test as a release blocker.

| Check | Operator task and pass condition |
| --- | --- |
| Distribution | Install the signed release, start from the OS launcher, upgrade over a prior build, reopen a plan and uninstall. Verify prompts, trust and retained library data. Repeat for each shipped format. |
| Recovery | Edit an existing deck and new song twice. Interrupt the app after autosave. Recover both in Preview, save copies, and confirm the original and audience have not changed. |
| Camera and microphone | Deny, retry and grant access. Choose a second input, check private preview, unplug and reconnect. Verify that only intended sources go on air. |
| Displays | Use mixed resolutions and scaling. Verify camera and notice placement on the selected output. Freeze and blank, then disconnect and reassign a screen. Verify no stale output. |
| Control and networking | Use a paired phone on the venue LAN, check authorization and revocation, then test reconnect and emergency controls. |
| NDI | The current sender package targets Linux x64 and requires staged runtime files. Check a second receiver for audio, picture, latency and shutdown. Mark other packaged targets unsupported until shipped. |
| Presentations | On Windows test PowerPoint automation with Office installed. Test the fallback path without Office and on the other platforms. Check fonts, order, errors and exported images. |
| Local AI | In a clean offline profile, verify bundled transcription, search and CPU fallback. Record the actual inference provider and resource use. Test compatible GPU hardware separately. |
| Song import | Check direct HTTPS media and captions, offline failure, online lyric results, OCR with Tesseract English data and YouTube with yt-dlp. Confirm review before saving. Neither optional utility ships in the base package. |
