# VersAI desktop review · 18 December 2026

**Decision — ready for supervised rehearsal once CI passes.** Keep the previous installation and a separate copy of the library, plans and linked files. A database export alone does not include all media. This is a risk-based review of the desktop workflows, not a security certification or verification of every combination of hardware, file and preference.

## Operator tasks and evidence

| Area | Finding or change | Evidence and remaining checks |
| --- | --- | --- |
| Startup, panels and appearance | Editor Focus and Output Preview now replace each other. Leaving focus restores the prior layout. Restore windows inside the available display. | Electron viewport, resize, missing-monitor, relaunch, theme and focus tests. Recheck mixed-DPI displays and unplugging an active projector. |
| Songs, slides, media and scripture | Guard malformed songs, parse USX 3 verse markers, use consistent Add to Agenda wording, preserve relinked originals on removal. An imported deck opens read-only. PDF workers were served as binary data and failed to load. Serve JavaScript modules correctly and bound page raster size. | Import, cancellation, replacement, backup and editing tests. The PDF regression prints a document in Electron then imports it via Media → Slides. Try long image-heavy PDFs, PowerPoint on Windows and unusual fonts. |
| Search, preview and live | A fast Shift+Enter could present the previous song. Wait for the requested result. Scope searches to the requested category. | Electron regression on the actual live state and unit tests for category filtering. Check rapid consecutive requests with a real library. |
| Plans and recovery | Prevent save collisions, preserve later edits during async saves, serialize recovery writes, replace exports atomically and protect live restores. | Unit tests and desktop backup/restore. Rehearse disk-full, abrupt power loss and a restore with linked media on another volume. |
| Outputs, transport and recording | Keep staged media silent. Resume the matching live clip. Protect seeking, freeze and recording transitions. NDI is video-only. Route audio separately. | Component and service tests, output window and service restart tests. Verify physical audio routing, drift, network receivers, capture devices and long sessions. |
| Stage, clocks, schedule, templates, archive and production controls | Reviewed existing tests and corrected stale automation approvals, status feedback and shortcut handling. LAN access needs review and pairing revocation takes effect. | Automated coverage varies by feature. Test real MIDI, lighting and timecode hardware, reconnects and simultaneous clients on an isolated rehearsal network. |
| Help, preferences and updates | Help opens the operator guide. Startup checks respect the preference. Removed the placeholder update URL. A build without a feed says so. | Offline manual, settings and updater tests. Release publishing, signing, rollback and identity migration remain open. |
| Security and packaging | Sandbox renderer windows, limit output preload access to each feed, restrict navigation and use single-use save grants. Upgrade Electron 39 to 45 and use one SQLite Node-API binding. | IPC and output tests, FTS probes under both runtimes and an unpacked Linux smoke test. Verify Windows and macOS installers, permissions and upgrades before distribution. |

## Performance and safety boundaries

The same synthetic search workload used 10,000 songs, 200 decks, 1,000 agenda items and 8,000 slides. With three warm-ups and 15 timed samples, median local search work fell from 15.27 to 6.83 ms for `worship`, 14.51 to 6.25 ms for `agenda:worship`, and 15.61 to 0.02 ms for `song:Song`. Database and media retrieval were stubbed. These measurements exclude rendering and hardware I/O. They cannot establish live frame rate or end-to-end search latency.

At 1440 px the scripted path from Help took seven clicks to create and save a song, five to import one and four to recover the Library. Preview, Add to Agenda and Go Live each took one click once the selection was ready. The script knows where to click. Observe new operators at 1024 and 1440 px before drawing conclusions about discoverability.

The production npm audit fell from 20 affected package entries (two critical) to one high entry, `tar`, used through ONNX installation and cmake-js. The development-inclusive audit also reports 32 moderate entries. A forced tar 8 override failed clean installation because node-gyp uses the streaming extraction API. Keep the compatible version pending upstream changes. Recheck with `npm audit --omit=dev` and `npm audit`. Counts change as advisories are published and do not establish exploitability. See [node-tar advisory](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) and [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security).

Retain the existing internal installer ID and profile path until upgrade testing is complete. Confirm the publisher identity and configure a trusted feed before enabling distribution. Renderer GPU acceleration remains disabled by the existing startup switch. Measure frame pacing, dropped frames, RAM and CPU with real projectors and transparent overlays before changing that default.

## Rehearsal gate

Use a disposable profile first. Start a service, stage audio and video, edit the plan, import a document, interrupt a control connection and recover a hidden panel. Confirm that only explicit live actions change the audience output. Record and replay the session. Repeat with the actual venue equipment. Treat accidental live changes, lost edits, audible staging, unavailable recovery and unauthorized control as release blockers.

## 19 December follow-up

The [second operator review](../tickets/logs/vrs-364-log.md#second-operator-review) records changes, timings and remaining checks. The screenshots show a fresh 1024 × 768 workspace with Midnight, Large text, Spacious spacing and navigation labels.

| [New Song](assets/compact-song.png) | [Slide deck actions](assets/compact-menu.png) |
| --- | --- |
| ![New Song shares the centre with the viewer. Save Song and Go Live are both visible.](assets/compact-song.png) | ![The deck menu opens above the selected card. The last action fits inside the window.](assets/compact-menu.png) |

A final scan of all 18 settings pages at this size found no horizontal overflow in the sampled labels and controls. The scan checked the visible state of each page. Conditional controls and every possible device name or translation were outside that sample. Long library titles still use ellipses with full names available on hover. Use Editor Focus for a larger design surface.

### After an unexpected shutdown

Choose **Restore** to reopen the last autosaved plan and available drafts. Recovered songs and native decks stay unsaved. **Save as copy** creates a new library entry even if the original still exists. Later saves update that copy. **Discard** in the recovery prompt drops the recovery session.

Recovery files stay in the local app profile, including when you open a shared plan. Recovery never sends a slide to Live. Autosave waits for 800 ms of idle time after ordinary edits. Changes still being typed or written can be lost. Up to eight sessions fit within a combined 512 KiB, including titles and formatting. Larger drafts may be skipped. Older backup slots can rescue the plan if the newest file is damaged, but omit drafts that may have been discarded. Save important work explicitly and keep separate backups of linked media.
