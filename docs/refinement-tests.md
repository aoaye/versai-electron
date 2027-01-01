# Refinement test plan

Draft for the [77 findings](product-refinement.md). This is a test specification. No row claims a new executable test or a passing result. Targets for unresolved designs are provisional. Record current behaviour separately until the decision is made.

## First work before feature changes

1. Re-run the baseline in 31 on a recorded revision. Separate broken behaviour, outdated assertions, flaky tests and blocked environments. Keep failing evidence. Validate the intended result independently before changing assertions.
2. Map every action and entry point using 01–02, including features without reported defects. Match existing test names and assertions to the matrix below. Mark each scenario untested, partial, failing, blocked or verified. Identify which user-visible failures could pass the current suite.
3. Start with small repeatable fixtures for lost edits (48), media and clipboard (53–54), presentation fidelity (68–69) and interrupted transfers (04–05, 34). Use temporary profiles and isolated outputs. Preserve original inputs for comparison. Capture a failing case before fixing each defect, then a passing run on the same case.
4. Extend the inventory as new controls, formats, platforms and failure reports arrive. Track verified versus known workflows by risk and platform, escaped regressions, skips, flaky checks and time since the last real-device run. Never treat a suite count as proof of coverage.

## Every change contributes evidence

- Define observable success, forbidden side effects and failure recovery before implementation. Each behaviour change ships a new or strengthened executable test in the same change. Every bug gets a regression that would catch the original failure. For new functionality test at least a normal path and an invalid, interrupted or boundary case. Refactors first establish characterisation coverage and retain it unchanged. Documentation and decision-only work uses content or workflow checks.
- Exercise production code. Test pure rules and edge cases directly, then exercise the wiring at the layer where the user could experience the failure. Cover distinct branches, state transitions and boundary values. Avoid tests that merely repeat a private helper. If automation cannot observe the result, document why, automate the observable parts and attach a repeatable manual procedure with evidence.
- **A** adds focused assertions plus before/after evidence for visible changes. **B** adds component or integration coverage and a realistic workflow including a failure or alternate entry point. **C** adds cross-boundary and recovery checks, isolated end-to-end coverage and applicable packaged, performance, security or hardware tests. Review intensity follows the actual diff.
- Use existing tests/unit, tests/e2e and tests/packaged infrastructure. Run focused cases during development and standard project gates before delivery. Exercise affected packaged paths on Windows, macOS and Linux. Include clean and upgraded profiles. For layout changes check compact and normal widths, scaling, themes, keyboard focus, clipping and overlap. For speed or AI changes compare identical fixtures, devices and settings against a recorded baseline and agreed budgets.
- Record finding, prerequisite, fixture, steps, expected and forbidden results, test path and name, before/after revision, OS, build, outcome, artifacts and remaining gaps. A mock cannot establish hardware readiness. Keep physical-device and live rehearsal checks visibly pending until exercised.

## Initial scenarios by finding

Each row seeds a set of tests. Expand it using the detailed finding and its edge cases. Review means a process or usability check. Replay uses fixed inputs with recorded expected outcomes.

| ID | Primary check | Action and expected observation |
|---|---|---|
| 01 | Review | Trace a visible command to an assertion of its result. Flag a handler-only test as incomplete. |
| 02 | Exploration | Run each workflow from a fresh and populated profile. Record unexpected behaviour, screenshots and gaps. |
| 03 | Review | Walk a small visual change and a live-path change through triage. Verify different review depth and preserved evidence. |
| 04 | Desktop | Start a slow model transfer, dismiss the prompt, operate the workspace, reopen and cancel. No duplicate transfer. |
| 05 | Integration | Exit during transfer and restart. Partial bytes never qualify as installed. Retry succeeds. |
| 06 | Desktop | Locate downloads from settings and a model prompt. Both show the same progress, space and cancellation state. |
| 07 | Desktop | Reveal a panel from Editor Focus and return. Draft, playback, scroll and saved layout survive. |
| 08 | Desktop | Invoke a panel menu by pointer and keyboard. Only valid actions appear and Escape restores focus. |
| 09 | Desktop | Float, move, redock and remove an external display. The panel and its unsaved work remain reachable. |
| 10 | Usability | Ask operators to find the presentation controls and then edit a deck. Verify distinct destinations and accessible names. |
| 11 | Desktop | Search, navigate results, cancel and reopen. No stale selection or unexpected Live change. |
| 12 | Usability | Locate camera and notices independently and assess use before removal. Check saved layouts with missing panels. |
| 13 | Integration | Restore a checkpoint and open a portable service on a clean profile. Verify linked assets and untouched Live. |
| 14 | Desktop | Compare creation from File, library and viewer. Each opens one consistent draft without duplicate agenda items. |
| 15 | Desktop | Remove an asset and disconnect an output. Pre-flight distinguishes both issues and clears them after repair. |
| 16 | Desktop | Send several rehearsal cues after deferring service start. No repeated prompt or recording. Explicit start still works. |
| 17 | Replay | Compare spoken, solo and choir clips with repeats, skips and breaks. Measure wrong cues, recovery and operator actions. |
| 18 | Integration | Search ambiguous titles against controlled source responses. Preserve attribution, handle offline failures and require review. |
| 19 | Usability | Compare the same arrangement in both song views. Record cue speed and navigation mistakes. |
| 20 | Desktop | Type and dictate the same help query, edit before submitting and follow the result. Denied mic leaves typing usable. |
| 21 | Usability | Follow the guide from a clean profile. Check terminology, reachable controls and no audience changes. |
| 22 | Hardware | Start NDI with and without a supported runtime. Verify receiver frames, stop and actionable missing-runtime state. |
| 23 | Desktop | Replay valid, repeated and negated cues in each automation mode. Verify isolated destination, pause and manual override. |
| 24 | Hardware | Connect and disconnect timecode, MIDI and lighting on isolated devices. Verify development access and safe stop. |
| 25 | Packaged | Install Granite, restart offline and generate from a fixture. Distinguish installed, loading and failed states. |
| 26 | Desktop | Open a service with no summary. Check first generation, failure, retry and protection of reviewed edits. |
| 27 | Integration | Generate chapters and study guide without a saved summary. Verify timestamps and independent failure handling. |
| 28 | Desktop | Induce an unavailable dependency. Verify cause, corrective action, recheck and redaction of sensitive details. |
| 29 | Device | Pair a phone, rotate, disconnect and reconnect. Verify reachable controls and no duplicated commands after retry. |
| 30 | Replay | Compare identical audio across revisions and devices. Log actual backend, WER, latency, dropped audio and resource use. |
| 31 | CI | Reproduce Clear and OCR failures. Assert visible one-shot clear and actual recognition on supported packaged builds. |
| 32 | Integration | Transition a provider through unavailable, loading, ready and failed. All affected surfaces agree without restart. |
| 33 | Packaged | Recognise known text offline on a clean non-builder machine. Remove worker data and verify precise recovery advice. |
| 34 | Performance | Throttle each model download while navigating and cueing. Measure stalls and test cancellation during verification. |
| 35 | Visual | Switch list and slides at narrow and focus widths. Check column limits, compact tags, repeated occurrences and current cue. |
| 36 | Desktop | Cold-start semantic search without visiting Library. Recover after a failed load without a manual tab reload. |
| 37 | Visual | Compare footer, toolbar and microphone badges at multiple scales and count widths. Check alignment and click targets. |
| 38 | Desktop | Find templates from songs and scripture style from scripture. Verify navigation after removing duplicate shortcuts. |
| 39 | Integration | Select a range and disjoint translations. Mix duplicate formats, valid editions and malformed files. Verify per-file results. |
| 40 | Hardware | Send and clear a Stage Note. Verify confidence output receives it and Audience stays unaffected. |
| 41 | Integration | Import fixed line groups and change output pagination. Verify documented authority and bilingual page synchronisation. |
| 42 | Desktop | Clear after a scripture cue. Collapse equivalent Restore and Back actions while preserving distinct history and Preview. |
| 43 | Integration | Delete one of two similarly named services. Confirm human-readable identity, cancel safely and verify deletion scope. |
| 44 | Visual | Compare vocabulary field and selectors across themes including focus, pills and long input. |
| 45 | Replay | Compare anointed and annointed against WEB and KJV. Check intended references and unrelated-query false positives. |
| 46 | Visual | Check hover, keyboard focus, busy and disabled download buttons. Prevent duplicate starts. |
| 47 | Integration | Check the fresh voice-navigation default and retain an upgraded profile's explicit off setting. |
| 48 | Desktop | Insert text, type immediately, blur, double-click, edit, undo and reopen. Text and typography persist. |
| 49 | Desktop | Apply font, size, colour and highlight to a range and whole box. Verify unselected text and projection. |
| 50 | Component | Link two boxes, override one and detach it. Change the style and verify correct inheritance and retained appearance. |
| 51 | Visual | Adjust paragraph spacing across multiple paragraphs. Check gaps, anchor position, line height and alignment in output. |
| 52 | Component | Create a circle and square on widescreen and square canvases. Verify physical dimensions through resize and zoom. |
| 53 | Desktop | Insert image and video, move the files and relink. Compare canvas, thumbnail, Preview and isolated output. |
| 54 | Desktop | Paste text, duplicate layers and deny clipboard access. Verify undo, useful errors and unchanged Live. |
| 55 | Visual | Resize the editor and toggle guides. Keep controls aligned and exclude guides from projection. |
| 56 | Desktop | Range-select, rename, reorder by one step, group and undo. Verify locked items and reopened layer order. |
| 57 | Integration | Edit continuous lyrics with chord markers and repeated sections. Save and reopen without altering words or chord positions. |
| 58 | Desktop | Toggle production timecode and seek a trimmed recording. Verify elapsed position, missing clock fallback and export. |
| 59 | Visual | Render edge markers and circles at 4:3, square and ultrawide. Check uniform fit, margins and text wrapping. |
| 60 | Desktop | Apply built-in and custom themes to Preview and explicitly targeted Live. Preserve cue, other outputs and defaults. |
| 61 | Desktop | Perform selection, resize, undo and zoom in both editors. Check shared behaviour and read-only protection. |
| 62 | Usability | Change only the Stage song assignment and reset it. Verify inherited defaults, compact layout and other destinations. |
| 63 | Integration | Open legacy, mismatched and unsupported packages. Reject invalid content before mutations and preserve originals. |
| 64 | Desktop | Invoke each import and export command. Confirm icon, label, dialog direction and harmless cancellation. |
| 65 | Component | Probe a 1920×1080 still, portrait video and unknown metadata. Verify accurate labels without assumed resolution. |
| 66 | Integration | Move several assets into a folder and back. Restart and verify agenda references and source identity. |
| 67 | Desktop | Single-click a deck and check border only. Double-click or Enter opens once. Only explicit add changes agenda. |
| 68 | Integration | Compare ODP frame and custom-shape text, masters, images and intentional blanks against source renders. |
| 69 | Desktop | Present a decorated deck unchanged. Create an editable copy from both entry points and reopen without duplicate lettering or source loss. |
| 70 | Integration | Assign and change deck categories in bulk. Filter, clone and restart. All remains a filter. |
| 71 | Usability | Classify realistic decks using fixed categories and record ambiguity before considering custom categories. |
| 72 | Hardware | Open simultaneous windowed outputs, disconnect a monitor and close one window. Other destinations remain operational. |
| 73 | Integration | Reassign a stopped display, cancel and simulate a failed update. Preserve consistent mappings and protect active routes. |
| 74 | Desktop | Open media and decks, repeat one and delete another. Check combined recency, ordering and persistence. |
| 75 | Desktop | Move and close Transcript. Reopen from Suggestions, rail and menu. Restore placement or a visible fallback. |
| 76 | Component | Copy a passage twice then deny access. Verify payload, accessible confirmation, failure and no layout shift. |
| 77 | Desktop | Apply a motion background behind current content. Only explicit editing opens the designer. Verify other outputs remain unchanged. |
