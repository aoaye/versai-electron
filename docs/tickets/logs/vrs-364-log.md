# VRS-364 implementation notes

## Design Review

Not recorded in original log.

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

## Second operator review

I checked the compact desktop with default settings and with Large text, Spacious spacing and navigation labels. I reviewed the 18 settings sections, the blank workspace, song creation, scripture setup, media and slide editing. I also checked wider windows at 1366, 1440 and 1920 pixels across the review and scripted rehearsals. These are Linux Electron checks using a virtual desktop and isolated profiles.

- At 1024 × 768 the old split could leave New Song 143 pixels wide. Opening Media could push Output Preview beyond the window. New editors share the centre tab group by default. Deliberate splits and saved layouts remain available. Ctrl+S checks visibility before saving an editor. The multi-document test verifies plan and song persistence independently.
- Keep action labels readable. Reflow controls first, then use a shorter explicit label such as + Agenda or a view selector such as Slides, Design and Properties. Allow ellipses for variable titles with full text on hover. Keep file paths selectable and wrap them. Shortened labels retain accessible names.
- At compact sizes the deck editor had almost no canvas left between two sidebars. The new sections preserve room to work. Authored rich text uses the same reference width as the slide for the canvas and output rendering. Miniatures show proportions. Check existing decks on the target output before a service, especially text with explicit font sizes.
- Install a first translation into a fresh profile and check Psalms 119:176. The test generates a synthetic Zefania file. Chapter and verse controls must display all three digits and pass hit tests after scrolling.
- Media actions use the shared menu with collision handling. Opening a menu in an inactive panel must leave keyboard focus inside the menu. Escape dismisses it without toggling Clear. Failed folder writes retain the typed name. A rejected delete must leave the deck session open.
- The offline manual and Help now cover creating decks. Following the guide opens Media Browser. The operator chooses what to create and when to present it.

### Scripted rehearsal sample

One pass of `tests/e2e/operator-workflows.test.ts` per width. The times include Playwright actions, view transitions and assertions on this machine. File pickers use fixture paths. These observations cannot establish input latency or human completion time.

| Task                                           | 1024 px clicks | 1024 px ms | 1440 px clicks | 1440 px ms |
| ---------------------------------------------- | -------------: | ---------: | -------------: | ---------: |
| Open a plan draft and cancel                   |              2 |        653 |              2 |        734 |
| Prepare a song in the temporary agenda         |              5 |        666 |              5 |        621 |
| Save and reopen a plan                         |              8 |       1659 |              8 |       1828 |
| Start and end a rehearsal service              |              5 |       1663 |              3 |       1109 |
| Inspect the audio settings                     |              2 |        904 |              2 |        893 |
| Find the full keyboard shortcut list           |              1 |        458 |              1 |        475 |
| Reveal diagnostics from Workspace              |              2 |        346 |              2 |        362 |
| Search a service archive without presenting it |              5 |        682 |              5 |        736 |
| Find scripture help and restore the lookup     |              4 |        667 |              4 |        738 |
| Present a prepared deck                        |              6 |       1029 |              6 |        972 |
| Freeze and release the output                  |              2 |        553 |              2 |        522 |

The clearest difference was starting and ending the service. At 1024 px the operator had to open the header menu twice. Test a persistent compact service control with a visible state in the next rehearsal. Keep confirmation for ending a service. In both themes the lowest sampled solid text contrast for Freeze, Frozen, Clear, Logo and Blackout was 5.62 to 1. This measurement is limited to those controls.

### Remaining usability and performance checks

The minimum layout still has a dense toolbar, and several controls depend on icon recognition. Deck miniatures can be hard to read at that size. Evaluate first clicks and error recovery with new operators before treating scripted timings as evidence of intuitiveness. Compare real projector output, mixed scaling, keyboard-only navigation, a populated media library and sustained playback on production hardware. Include a physical phone for remote control and an independent receiver for NDI.

## Library width and label visibility

The CI restart test exposed a narrow Library header. The restored pane can be narrower than its nominal 220 px width. At 260 px, the longer Agenda action could force a second row. The compact header now reserves space for the action, keeps both tab names visible and adds the full action label and tab icons at wider breakpoints. The restart test checks both row alignment and clipping across the breakpoints. All 18 settings pages are checked for horizontal overflow and control text clipping at Large text and Spacious spacing.

The [overflow guidance](../../ui-primitives.md#text-overflow-and-narrow-panes) describes the shared controls and test expectations. The [desktop roadmap](../../non-ai-roadmap.md) distinguishes remaining backlog items from new proposals and hardware checks.

## Implementation Review

Not recorded in original log.

## Completion Summary

See log entries above for recorded implementation details.
