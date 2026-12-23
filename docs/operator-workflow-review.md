# Operator workflow review, 23 December 2026

Review from Linux on the desktop branch following VRS-440. Evidence distinguishes running a local build from testing an installer on a clean machine.

## Can I leave safely?

The unsaved agenda exit failure was reproduced and fixed in [VRS-440](tickets/vrs-440.md). The operator can save and close, cancel or discard. Keeping the show running until the operator decides matters as much as data protection. A related repeated deck save problem is tracked in [VRS-441](tickets/vrs-441.md). A normal exit test cannot establish that an abrupt shutdown preserves the latest draft. The recovery writer reads the loaded document from its adapter. Test actual draft edits after a forced restart in VRS-442.

## Can I put something on screen without a surprise?

The Edit menu combines two tasks with different lifetimes. An operator preparing a notice should never have to think about starting or stopping a camera. A camera operator should be able to check the source and destination without disturbing a timed announcement.

1. Protect delivery first. The current IPC handler looks up Audience or Stream on every frame. A reopened window can inherit a send. Bind each send to a specific output instance. Stop on replacement, reload, blackout, freeze or loss of the destination. Require a deliberate new send. Preserve emergency controls while the panel has focus.
2. Give Camera and Notices separate entry points beside output controls. Keep the active destination visible when minimized. Keep one shared delivery mechanism and explicit independent clear actions. Do not equate opening an editor with going on air.
3. For Camera, allow device selection, label inset and full-frame choices explicitly, and show a private preview before sending. A disconnected source must never silently switch cameras. Display an honest status for output availability. The existing monitor omits public layers.
4. For Notices, show the current message, destination and countdown separately from the next editable draft. Provide placement, size and contrast options with an accurate preview. Editing or closing the draft should leave the on-air message alone. Treat saved templates as a follow-up to safe one-off sends.

Evidence from Production.tsx 6–205, outputs.ts 54–79, PublicLayers.tsx 3–39 and LiveRenderer.tsx 306. The Linux fake-camera test in tests/e2e/production.test.ts covers private preview, sending and clearing. It does not test a USB camera, actual OS permission prompts or a replacement output.

## Can I import a song without installing anything else?

| Operator task | Observed behavior | Acceptance test still needed |
| --- | --- | --- |
| Paste lyrics or use captions | Local SRT and a generated MP4 with embedded captions produced the same two lines and timings. FFmpeg 7.0.2 and FFprobe 4.0.2 ran from the dependencies. | Repeat in installed apps with system tools absent. Check section markers and undo in the song editor. |
| Find lyrics | LRCLIB returned 12 candidates for each of Amazing Grace and Abide with Me. Wikisource returned one and two respectively. | Check correct words and version, misspellings, less common songs, rate limits and partial outages. Candidate counts do not measure correctness. |
| Read a YouTube link | Tool probe reported yt-dlp unavailable. | Show the reason before submission and offer an immediate fallback. Verify with a captioned link and a link without captions. |
| Read words burned into video | Tool probe reported OCR unavailable. | Check the executable and English data before decoding frames. Exercise a short real lyric video. |
| Recognize sung audio | Requires an available recognition model. | Compare the reviewed lyrics with a reference, including repeated choruses and instrumental gaps. |

Find lyrics searches the library and two catalogues. Optional embeddings rank candidates. The Google action opens a manual search. This is not a general web agent. One successful provider can mask a failed provider. Show sources, partial failures and a review step, and keep typed or pasted input available. See [VRS-429](tickets/vrs-429.md), discoverLyrics.ts 40–70, onlineLyrics.ts 4–35 and recordingMethods.ts 6–24.

## Can I rely on another operating system?

No blanket parity claim is supported. CI and full desktop tests currently use Ubuntu. The shipping configuration unpacks FFmpeg and FFprobe, but only stages the included NDI runtime on Linux x64. PowerPoint conversion has a Windows-specific automation path. Local AI acceleration also varies by runtime. These are separate capabilities to qualify.

For each release candidate, record OS, CPU architecture, installer, optional tools and device models. Install in a clean account without a developer PATH. Run the same tasks on Windows, macOS and Linux. Record pass, blocked with reason, or unavailable for each task. A packaged smoke test must launch the installed application, exercise an actual save and reopen, and check bundled binaries. Follow with real hardware tests for camera and microphone permission denial and retry, display disconnect, streaming, NDI reception and audio routing.

## Wider regression pass

Use a disposable library and plan. Exercise preparation, live operation and recovery with a mouse and keyboard at compact and default sizes. Include import, library search, ordering, themes, output setup, presentation, emergency actions, remote control, recording, archive review and restore. Measure first-click success, clicks and time, clipped labels, unnecessary scroll areas, focus loss and unexpected public changes. Treat any unsolicited live change or lost work as release blocking. Record remaining manual checks separately from automated coverage.
