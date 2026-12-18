# VRS-364 implementation notes

The branch starts from main at 2cf03d24. It keeps existing plan files, dock identities and output behaviour. The workspace uses the same navigation handlers for the rail, empty editor and help destinations. The compact rail uses icons with titles and accessible names. The rail costs 68 pixels on wider screens and 48 on compact screens.

## Design references

- [Vimeo](https://mobbin.com/screens/c9b0dc44-329b-498a-92b5-b38b53c65c6c?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) places material shortcuts beside the central canvas. The VersAI rail also restores panels hidden by layout changes.
- [Riverside](https://mobbin.com/screens/b3a4e88d-7906-40d4-b9f2-e95b95b33747?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) keeps production controls in predictable locations. VersAI keeps the output actions in the footer even when a monitor closes.
- [Hilos](https://mobbin.com/screens/8e63ee85-e9f0-4802-8261-a7ad36ba449b?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) and [WhatsApp](https://mobbin.com/screens/1256548f-05fd-4cf6-ba73-d69b8329ba31?utm_source=chatgpt&utm_medium=ai-assistant&utm_source_platform=mcp) informed the settings categories and search.

## Reviewing the result

Run the Electron build and Playwright suite with a single worker. Inspect the screenshots and task records from operator-workflows and operator-help at 1024 and 1440 pixels. Check the loaded plan immediately after opening it. A stack of old plan confirmations used to cover the media browser. Plan success notices now share one replacement key.

The automated tasks exercise known routes. They cannot establish whether a first-time operator will discover them. For a rehearsal, ask someone unfamiliar with the app to create a song, find a verse, recover a closed library and blank the audience output. Record their first clicks and any unintended output changes. Use a disconnected test display.

## Settings, appearance and recovery

New profiles open in Planning & Editing. Existing saved layouts take precedence. The layout reader now accepts all four built-in presets and rejects unsupported versions. Media opens tall enough for the first deck title at the minimum supported window size.

Settings groups the 18 pages into Preferences, Content, Production and System. Search can reveal an advanced control and Help can open its settings page. Appearance offers seven palettes, four accents, text size, density, navigation labels and motion preferences. The controls affect the operator workspace only.

For regression testing, run the following files from tests/e2e against a fresh Electron build with one Playwright worker.

- operator-appearance checks each palette, Live text, restart persistence, compact library targets and reset.
- settings-navigation checks each destination, search, overflow and contextual links.
- imports checks song intake, review, retry and cancellation. Matching titles start unchecked because two different songs can share a title.
- library-recovery installs a Zefania file, exports a snapshot, cancels and then confirms replacement, restores the snapshot and verifies the original verse after reload.
- operator-workflows checks real click targets, preview, presentation and recovery at both widths. The rehearsal records timings for comparison on the same machine.

Native file dialogs are simulated in automated import tests. Actual file parsing and database writes use temporary profiles. The backup format still holds the database in memory and excludes linked media. Rehearse with a representative large library before rolling out to memory-constrained machines.

## Startup dimensions

On a simulated 1366×720 display, the old 1024×768 window put the footer 48 pixels off-screen. A separate Playwright viewport override produced a 1440×800 renderer inside a 1024×720 window. The application now fits normal bounds to the usable display area. The regression tests resize the native host and compare both dimensions with the renderer. The virtual desktop leaves room around the 1920×1080 test window so Electron can size it without a desktop-sized window adjustment.

The short-display replay checked fresh launch, reopening and restoring an oversized window from an unavailable monitor. Physical display hot-plug during a service and mixed-DPI systems still need hardware testing.
