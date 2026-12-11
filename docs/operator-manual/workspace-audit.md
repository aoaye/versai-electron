# Desktop operator workflow audit

## Scope and baseline

The [song audit](usability-audit.md) records measured results on commit `5d8e0496` for six tasks across both viewport widths. Its File-menu scenario reproduced Escape clearing live output and verifies the fix. The VRS-345 audit checks the integrated scripture and model-pack code from main at `f8c4e782`. The table lists scenarios and the original gaps. Completed checks and remaining rehearsal tasks follow it.

| Area | Task and observable outcome | Coverage at the start of the audit |
| --- | --- | --- |
| Plan and Agenda | Begin a new plan, cancel, then create and save one. Add existing material, reorder, undo, reopen and check persistence. | Song walkthrough covers adding to Agenda. Cancellation, explicit save, undo and session recovery need distinct observations. |
| Scripture | Find a passage by direct reference and browsed translation, add to Agenda, preview the selected translation and present only when requested. Try a missing translation and an invalid reference. | Current rail geometry check exits early when rails are absent. Require a known installed translation for the positive case and a separate empty-data fixture. |
| Media and decks | Import a short deck or local media fixture; find the preview and play/pause controls; put it on air and check the audience window. | A seeded deck already exercises preview and Go Live. Add fixture selection, keyboard-only navigation, failed import, and stale preview recovery. |
| Live audio and suggestions | Choose the capture input, distinguish listening, loading, silence, unavailable device and ready text. Stage a scripture suggestion, reject one, then stop capture. | Replay accuracy and latency measure model behavior. Also watch visible state changes, partial flicker, duplicate cues, and spontaneous output changes. Test accelerated and CPU-fallback status with the integrated build. |
| Stage, display and service transport | Start/end a service from the visible controls; use rehearsal audience and stage windows to verify destinations. Freeze, recover, blackout and restore deliberately. | Service-event tests currently start/end through IPC, while Go Live has an audience-renderer test. A monitor screenshot alone cannot verify the audience and stage destinations. |
| Settings and dialogs | Search settings for microphone, open Live Audio; open and cancel a plan dialog; use keyboard only and Escape. | Generic modal cancels initial autofocus by default. Check actual focused element after open and after close, tab containment, button hit targets and accidental background actions. |
| Help and recovery | Ask about scripture, restore Library, reveal diagnostics, recover hidden Output Preview, and recover from a failed action while presenting. | Operator help currently covers seven workflows. Test typed and dictated questions, no-match handling and unavailable microphone. |
| Review and archive | Find a completed service, inspect an archived transcript or review item and return to the service plan. | Include empty archive and known-content states, date range and search reset. Opening or reading an archived item must preserve audience output. |

## Measurements

- Record task completion, assisted/unassisted first click, elapsed time, last confirmed result, incorrect clicks and accidental output changes. Scripted times and first targets must be labeled as scripted. Compare human results only with the same task and starting state.
- At 1440 × 800 and 1024 × 768, verify geometry, hit targets, overflow and keyboard access. Repeat quick header probes immediately below, at and above each density breakpoint (1040, 1140, 1260 and 1400 CSS pixels). Capture before/after for transient controls.
- Sample a stationary control across animation frames to catch reachability or position changes while idle. Attach intervals and screenshots at both themes. For suspected content flicker, sample the affected content and distinguish an intentional transition from a blank, oscillating or stale state.
- Review screenshots in Light and Dark with focused, selected, disabled, hovered and error controls. Sample rendered foreground and background colors on opaque text surfaces, reporting ratio, font size and state. Inspect gradients, images, opacity and projected content separately. Review text clipping, overlap and controls whose icon or color is their only state signal.
- For capture/recovery checks, log microphone state, first stable partial, final transcript, scripture suggestion, table selection and output mutation over a common monotonic clock. For stage/audience checks, monitor actual destination text and media mode throughout each scenario.
- Preserve first-run and warm-run results and screenshots per case. Document observed failures and exact reproduction paths; leave unchecked cases marked pending. Mark findings from source inspection separately from observed results and from human trials.

Reusable controls and measurements live in `tests/e2e/helpers/operatorAudit.ts`. The workspace workflow suite uses operator-visible controls against an isolated Electron profile. The song, Go Live, service events, multi-document, viewport and lyric-follow suites provide complementary checks.

## Observed defects and changes

| Workflow | Observation | Regression check |
| --- | --- | --- |
| Starting a plan | Three displays of the empty-plan state competed with the empty editor. The warning offered to create a different plan after adding a song to an unsaved Agenda. | Create/Open live in the empty work surface. Once the Agenda contains work, Save Plan persists it. The fixture writes a real plan to disk and reopens its song. See the [design review](design-review.md). |
| Finding songs | At 1024 px the Library initially hid both tab names. Simply enabling them wrapped Add to Agenda to another line, taking the last visible song row. | Tabs retain names, narrow layouts omit decorative icons, and a pointer can select the first song title without scrolling or resizing. |
| Preparing a service | At compact width the Media Browser clipped its Slides category. Empty Agenda guidance extended beyond the pane's lower edge. The global search input occupied a hidden keyboard stop in icon-only mode. | Hit test the Slides button before acting, bound the empty-state lettering to the pane, and open the search popover by keyboard from the visible trigger at header transitions. |
| Recovering Output Preview | The closing Workspace menu could still intercept the next click on its trigger. | Hide Output Preview, immediately reopen Workspace and restore it from the named menu entry. Dismissed menus release their controls immediately. |
| Using settings | Initial dialog focus could stay behind Settings. Audio switches were far from their labels and several help targets were 16 px. | Verify keyboard focus is inside the dialog after opening and tabbing, associate the switch with its name and use 24 px switch/help targets. Keyboard shortcuts in the footer open the full list. |
| Editing several songs | Multiple document panels used the same field IDs, so a title label could focus another song’s input. | Each instance uses generated label/input IDs. Search and open two songs, then focus each title by its own label within its docked document. |
| Reading an archive | At a short panel height, service timeline and fact headings overlapped their contents. | The archive detail scrolls as a document. Virtualized lists get a bounded viewport. Compare actual content bounds with the next heading and scroll to the metadata. |
| Reading live feedback | A burst of Freeze/Unfreeze created four contradictory notifications over output/media. One entering notification crossed the footer controls. Independent planning notifications also covered the compact Outputs disclosure. | Replace notifications belonging to the same output state, retain distinct messages and dismiss controls, anchor compact notices away from the output rail and fade them in place. Sample hits during a burst and after a state switch. |
| Reading output states | The active Frozen label had 2.77:1 contrast. | For each theme measure computed, composited sRGB text contrast on rendered controls after transitions. Active Frozen, Clear, Logo and Blackout each exceed 4.5:1. State is also available as pressed or unpressed. |
| Reading transcripts | Space-delimited wrapping split quoted sentences and gave operators overly long runs of text in unspaced languages. | Unit fixtures check sentence and grapheme boundaries including CJK and emoji. Updating a provisional transcript reuses committed line groups. Acoustic cue and silence evaluation belongs to the transcription and scripture replays. |

## Recorded integrated walkthrough

One run per isolated profile using the production Electron build on Linux/X11 with a virtual rehearsal display, at default zoom. The build contained VRS-343 model packs, VRS-344 retrieval changes and the VRS-345 workspace changes. Times start at the scripted task's first instruction and include UI rendering, handler completion and test-driver waits. Each first control is supplied by the script. Different controls or counts are given in 1440 / 1024 order.

| Scripted task | First control | Control clicks | 1440 × 800 (ms) | 1024 × 768 (ms) |
| --- | --- | ---: | ---: | ---: |
| Open a plan draft and cancel | Create Plan | 2 | 688 | 698 |
| Prepare a song in the temporary agenda | First song | 5 | 904 | 989 |
| Save and reopen a plan | File | 8 | 2852 | 2824 |
| Start and end a rehearsal service | Start Service / More header actions | 3 / 5 | 699 | 1554 |
| Inspect the audio settings | Settings | 2 | 1072 | 1192 |
| Find the full keyboard shortcut list | Keyboard shortcuts | 1 | 594 | 549 |
| Reveal diagnostics from Workspace | Workspace | 2 | 355 | 449 |
| Search a service archive without presenting it | Service tools / More header actions | 5 | 1481 | 1342 |
| Find scripture help and restore the lookup | Help | 4 | 785 | 871 |
| Present a prepared deck | Workspace | 6 | 1457 | 1612 |
| Freeze and release the output | Freeze | 2 | 583 | 577 |

Both runs completed all 11 tasks. Each preserved the initial Live monitor text throughout preparation and recovery, displayed the intended deck after Go Live and retained the song when reopening a saved temporary plan. After the fixes, the active Frozen, Clear, Logo and Blackout buttons measured 5.93:1, 7.62:1, 7.80:1 and 5.62:1 in both tested themes. Sampling stationary output controls across animation frames for 280 ms per case found no obstructed or moving target centers. This samples specific controls and times. Human success rates and whole-service flicker observations remain unmeasured.

## Running the checks

Build the Electron application, then run `npm run test:e2e -- tests/e2e/operator-workflows.test.ts tests/e2e/operator-help.test.ts tests/e2e/workspace-viewport.test.ts tests/e2e/planning-layout.test.ts tests/e2e/go-live.test.ts --workers=1` from the repository root with a desktop display. The pretest script prepares SQLite bindings for the Electron executable. CI runs the full desktop suite, including service-event persistence and document switching, on a Linux virtual display and preserves task measurements and screenshots in the operator-workflow-audit artifact.

Native save/open pickers receive fixture paths. Everything after selection, including writing the plan, loading it and displaying the Agenda, uses the application's own persistence path. Service transport and archive inspection use the resulting rehearsal run. The media scenario supplies a deck to the library before previewing it and taking it live through the operator UI.

Physical display routing, device disconnect/reconnect, projector color and font fidelity, screen-reader use, Direct Live behavior in a real service, and unassisted first-click rates still require a facilitated rehearsal. Compare packaged macOS, Windows and Linux with the same fixture and log the actual monitor, scaling and microphone configuration. For live retrieval and model performance use the [model-pack evaluation](../tickets/vrs-343.md) and [scripture follow-up](../tickets/vrs-344.md).
