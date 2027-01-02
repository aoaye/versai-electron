# VersAI product refinement review

Started 27 December 2026 · First review baseline `a00b93f9` · [Earlier operator review](operator-workflow-review.md)

This is the working record for the whole review, including later batches, corrections, disagreements and items we decide to keep. No implementation is implied by an entry. The first pass combined operator reports, source inspection and CI logs. It was not a fresh hands-on test of every feature.

**Feedback round closed on 27 December 2026.** Four batches contain 77 numbered findings and decisions. Implementation and verification remain open. Recommended first work is to protect authored content and imports (48, 53–54, 68–69) with regression fixtures, then address blocked downloads and cross-device readiness (04–05, 30–34, 36). Apply the testing approach in 01–02 throughout.

## How to continue

- Read this document before each new batch. Give every new concern a permanent numbered heading. Update existing entries in place when a later observation changes them. Preserve earlier reasoning and date reversals in the decision history. Never renumber by priority.
- For each item retain the operator's concern, evidence and uncertainty, the strongest reason to keep current behaviour, proposed change, decision state and a concrete check. Record new findings even when they fall outside the supplied list.
- **Agreed** means the operator confirmed the direction. **Proposed** means a recommendation awaits a decision. **Investigate** means evidence is incomplete. **Revisit** reserves a specific discussion. A confirmed symptom alone does not approve a solution.
- Separate decisions from delivery. Append implementation reference, build, platform, test evidence and remaining limitations before marking anything verified. Keep unresolved work visible across batches, including proposals we defend or defer. Do not turn this record into a ticket per observation.

## Decision history

| Date   | Scope          | Decision or correction                                                                                                                                                                                                                                                                                                                                         |
| ------ | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 27 Dec | Review process | Agreed to maintain this running document, evaluate before changing the product and challenge proposals where justified. No blanket approval to implement the recommendations below.                                                                                                                                                                            |
| 27 Dec | 01–03          | Operator clarified that the exploratory examples cover only a small fraction of required testing. Inventory all workflows. Stopping formal ticketing remains a proposal.                                                                                                                                                                                       |
| 27 Dec | 10             | Operator and reviewer agree Content Editor misrepresents the operating tab. Song and slide deck editing open **separate document tabs**. The earlier explanation conflated adjacent tabs with the operating surface. Replacement wording is open.                                                                                                              |
| 27 Dec | 23             | Earlier explicit decision stands pending reconsideration. Keep Auto-stage and Auto-Live visibly unavailable with reasons while suggestions work. Voice navigation has a separate default and safety policy.                                                                                                                                                    |
| 27 Dec | 14             | Correction from operator. File actions were known. The question is whether duplicating creation in File earns the space. Placement remains open.                                                                                                                                                                                                               |
| 27 Dec | 15             | Operator flagged the overlap with Pre-flight. Withdraw the separate Service Readiness proposal. Evaluate one Pre-flight report with a plan section and direct access for preparation.                                                                                                                                                                          |
| 27 Dec | 17             | Operator confirmed that lyric tracking works well for spoken lyrics but was much harder to use with actual songs and a choir. The review concerns practical usefulness during singing. Keep the earlier technical findings separate from this observation.                                                                                                     |
| 27 Dec | 17             | Even perfect recognition leaves the operator manually cueing Preview and presenting. Evaluate saved actions and timing against a single Next press. Automatic Preview and Live remain separate proposals with independent evidence requirements.                                                                                                               |
| 27 Dec | 17, 22–24      | Revised direction agreed. The two developers are the current test cohort. Remove commercial friction in development and enable controlled end-to-end trials of unfinished automation, including actual presentation. No hosted account, subscription selection or user allowlist is needed. Production readiness is a separate decision. No gates changed yet. |
| 27 Dec | 04, 30, 33–45  | Second batch. Reports now include all model downloads and an apparently stronger device performing worse. OS optimisation is a hypothesis. Stage Confidence lacks the message widget. Isolated scripture probes reproduced the spelling effect.                                                                                                                |
| 27 Dec | 17, 19, 35     | Operator refined List view. Replace standalone section headings with compact codes on every row. Show each occurrence in full in arrangement order, without repeat markers. Preserve tracking highlights. The effect on tracking accuracy still needs testing.                                                                                                 |
| 27 Dec | 39             | Operator wants confirmed duplicate translations blocked across formats and sources. Preserve a separate deliberate path for revised editions and partial files.                                                                                                                                                                                                |
| 27 Dec | 46–58          | Added deck authoring, song editing, time display and settings findings. Linux probes reproduced text loss on blur, canvas gesture interception, blocked media checks and denied clipboard reads. Image thumbnail visibility is an operator correction. Output parity remains unverified.                                                                       |
| 27 Dec | 48             | Operator prefers direct Canva/PowerPoint-style editing on the slide. No nested field. Omit Edit text from Properties if direct editing works reliably. This revises the previous recommendation.                                                                                                                                                               |
| 27 Dec | 52, 59         | Retain 16:9 as the default. Operator prefers the entire authored slide centred with black bars on mismatched screens. Use the existing rectangle radius control for rounding.                                                                                                                                                                                  |
| 27 Dec | 60–76          | Fourth batch covers display themes, file exchange, media, presentation import, routing and recovery. Isolated ODP parser test confirmed loss of custom-shape text. No field reproduction of the specific decks or display arrangement yet.                                                                                                                     |
| 27 Dec | 60, 77         | Operator clarified that one click applies the design to the targeted content, including deliberately targeted Live. This supersedes the proposal to select a sample and require Apply to… every time. Editing is secondary.                                                                                                                                    |
| 27 Dec | 67             | Operator prefers a light selection border only. This replaces the lightweight preview proposal. Double-click or Enter opens the deck.                                                                                                                                                                                                                          |
| 27 Dec | 68–69          | Agreed to prioritise visual fidelity by default. Editable reconstruction is an explicit option only where useful. This supersedes the earlier default editable-copy proposal.                                                                                                                                                                                  |
| 27 Dec | 01–03          | Define tests before implementing refinements and extend coverage with every development change. Track observable outcomes across all 77 items.                                                                                                                                                                                                                 |

## Provisional order

| Priority                              | Review references                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| P0 · establish a trustworthy baseline | 01–02 test coverage, 04–05 blocked downloads and recovery, 25 Granite readiness, 30 speech regression, 31 failing CI |
| P1 · operator reliability             | 07–11 workspace, 16 rehearsal, 22–24 integrations and automation, 26–27 generation and exports, 32 shared readiness  |
| P2 · workflow redesign and evaluation | 06 downloads, 13–15 plans and File, 17–21 songs and help, 28–29 diagnostics and LAN                                  |
| P3 · product scope                    | 12 camera and announcements                                                                                          |
| Process decision                      | 03 refinement workflow                                                                                               |

Revisit this ordering after all batches. Priorities are recommendations, not a schedule. All entries below are open unless a decision is explicitly recorded.

Batch 2 adds P0 items 33–34 and 36, P1 items 35, 40–42 and 45, and P2 items 37–39 and 43–44. The expanded cross-device investigation stays P0 under 30.

Batch 3 adds P0 items 48, 53–54, P1 items 47, 49, 51, 56–57 and P2 items 46, 50, 52, 55, 58. Verify authoring integrity before visual polish.

Add 59 at P1. Batch 4 adds P0 items 68–69, P1 items 60, 62, 66–67, 72–73, 75 and P2 items 61, 63–65, 70–71, 74, 76–77. Item 43 also gains a confirmed deletion-dialog issue.

## Draft refinement workflow · 27 December 2026

**Proposed for discussion.** The existing [review rules](../.agents/rules/agentic-review.md) still govern ticketed work. This draft changes no repository rules or merge permissions. The operator identified testing as the first step. Start with the [test plan and 77 initial regression scenarios](refinement-tests.md). Every new behaviour or fix must add or strengthen coverage in the same change.

Use the priority list above to decide when to work. Use the category below to group related work and the review tier to decide how to verify a particular change. Estimate effort separately after diagnosis. A high-priority default check (47) can be quick, while a lower-priority file migration (63) needs extensive safeguards.

### Categories and initial review tiers

Each finding has one primary category. Numbers refer to the stable findings below. Related work may share fixtures and review when it changes the same behaviour. Keep unrelated fixes separate. The final column describes the category's main verification work.

| Category                           | A · Focused | B · Workflow               | C · Full                   | Work and evidence                                                                                     |
| ---------------------------------- | ----------- | -------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------- |
| Testing and process                | —           | 01, 02, 03, 31             | —                          | Restore failing checks. Inventory workflows and record reproducible examples across platforms.        |
| Models, downloads and diagnostics  | 44, 46      | 06, 28                     | 04, 05, 25, 32, 33, 34     | Trace readiness and cancellation. Exercise clean installs, interrupted transfers and restarts.        |
| Workspace and navigation           | 10, 37      | 07, 08, 09, 11, 14, 38, 75 | —                          | Verify focus, panel placement, keyboard access and compact layouts.                                   |
| Service planning and operator help | 21          | 12, 13, 15, 20             | 16                         | Resolve placement and scope first. Walk a volunteer through rehearsal, recovery and service start.    |
| Live control and integrations      | —           | —                          | 22, 23, 24, 29             | Exercise real controls, disconnects, manual override and emergency stop on isolated outputs.          |
| Speech, scripture and suggestions  | 76          | 36, 45, 47                 | 30                         | Replay fixed inputs and compare latency, accuracy, startup and recovery by device.                    |
| Songs and lyric following          | —           | 19, 35, 41                 | 17, 18, 57                 | Check sung recordings, repeated sections, chord round trips, source handling and cue timing.          |
| Service review and archives        | 58          | 26, 27                     | 43                         | Verify independent exports, missing analysis, deletion scope and cancellation.                        |
| Slide and theme authoring          | 50          | 49, 52, 55, 56             | 48, 51, 53, 54, 61         | Check typing, selection, undo, clipboard and media across save, reopen and projection.                |
| Display design and routing         | —           | 62                         | 40, 42, 59, 60, 72, 73, 77 | Compare destinations, aspect ratios, deliberate targeting and fallback after hotplug.                 |
| Import, conversion and exchange    | 64          | —                          | 39, 63, 68, 69             | Use real files and malformed fixtures. Compare rendered results, editable objects and original files. |
| Media library and organisation     | 65          | 67, 71, 74                 | 66, 70                     | Check selection, filters, recent items and stable references after moves and restart.                 |

### What each tier requires

| Tier         | Before implementation                                                                                                                           | Before pushing                                                                                                                                                                                                                   | If issues are found                                                                                                                                                              |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A · Focused  | Confirm a narrow, reversible change against an existing pattern. Write the expected result.                                                     | Author checks the diff, exercises the affected state and runs targeted tests. Capture before and after for visible changes. No separate review agent proposed for isolated non-ticket polish.                                    | Correct and repeat the check. Escalate to B if behaviour or scope changes.                                                                                                       |
| B · Workflow | Record the task, alternatives, affected callers and failure cases. Request an independent design check if the interaction is novel or disputed. | One independent reviewer checks the complete diff, task walkthrough, regression test and relevant failure cases.                                                                                                                 | Fix and obtain a fresh pass. Reassess scope after repeated failures.                                                                                                             |
| C · Full     | Independent design review covers blast radius, reuse, interfaces, failure modes, test plan and recovery. Resolve design blockers first.         | Two independent implementation reviewers check the full diff. Cover operator UX and correctness alongside architecture, safety, performance and tests. Include specialist security review when applicable. Require both to pass. | Fix and repeat full review. At three passes apply the project escalation rule and any explicit approval for further rounds. A pass limit never makes unresolved work acceptable. |

**Apply the tier to the actual change.** Start investigations with a reproducible case. A finding can end in a documented decision to retain behaviour, defer work or add regression coverage. Do not implement undecided proposals automatically. For example, 47 currently needs a fresh-profile and saved-preference check. A change to live voice behaviour moves it to C. Item 64 stays A for icon-only work and escalates if file handling changes.

Use C for shared interface changes, rendered output, live actions, destructive operations, persistent data migrations, privileged boundaries or credible data loss. Include security review for IPC, preload, filesystem paths, SQL or local-file protocol changes. Split mixed work or use the highest applicable tier. Grouping cosmetic work must never dilute a safety review.

**Completion evidence for all tiers.** Record IDs, actual scope, priority, tier and rationale, platform/build, checks run, reviewer verdicts where applicable, remaining limitations and delivery reference. Keep normal build, lint, type, test and CI gates. A blocked check stays visible. Never claim platform or hardware coverage based solely on source inspection.

## Batch 1 · 27 December 2026

### 01 · Test coverage — Agreed direction, proposed method

The operator saw roughly 600 tests. CI counted 599 suites and 4,306 individual unit tests. Neither figure measures whether users can complete tasks. A menu builder can pass while the menu never appears. Create a feature and workflow inventory from visible controls, shortcuts, context menus, settings, supported file types, help, remote commands, device integrations and actual entry points. Include unavailable and partially implemented controls.

Give each workflow a row with prerequisites, steps, expected visible result, forbidden side effects, automated coverage, manual evidence, platform/build and gaps. Distinguish untested, blocked, failed and verified. Cover units, components, real IPC/storage integration, end-to-end tasks, visual regressions, responsive layouts, performance, failure recovery, installers and AI quality. Require positive, negative and boundary cases. Assess missing coverage by user impact rather than setting a test-count target.

### 02 · Hands-on exploratory testing — Agreed scope, proposed method

The earlier examples were illustrative only. Build the inventory first. Traverse every feature and meaningful variation, then explore interactions between them. Use disposable profiles, synthetic plans and isolated outputs. Exercise the real Electron app with keyboard, pointer, screenshots and accessibility inspection. Add hands-on device sessions where automation cannot establish behaviour. Record untested physical hardware explicitly.

| Dimension                 | Minimum starting coverage, extend as discoveries arise                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| People and service phases | First launch, volunteer training, preparation, rehearsal, live operation, unplanned changes, handover, recovery, post-service review, maintenance                                           |
| Content                   | Empty, imported, created, edited, duplicated, unsaved, missing, multilingual, unusually long, large libraries, mixed media, invalid and unsupported inputs                                  |
| Interaction               | Every menu and shortcut, tab order, focus return, Escape, dragging, context menus, touch, cancelled flows, repeated actions, destructive confirmations and alternate paths to the same task |
| Presentation              | Preview versus Live, Clear, Restore, Blackout, Freeze, overlays, audience, stream, stage, detached windows, outputs disconnected and reattached                                             |
| Layout                    | Default and compact, themes, zoom, DPI, minimum and large windows, resized docks, multiple displays, maximised and restored startup, narrow mobile portrait and landscape                   |
| Dependencies              | Offline, slow and interrupted network, full disk, missing permissions, models absent or loading, low RAM, GPU fallback, microphone and device loss                                          |
| Lifecycle                 | Install, upgrade, migration, save, close, restart, crash, recovery, long-running services and concurrent tasks across Windows, macOS and Linux                                              |

Measure first-click success, clicks, elapsed time, confusion, recovery, incorrect audience changes and performance. Check actual screenshots for hierarchy, alignment, inconsistent spacing, legibility, clipped labels, overlap, flicker and off-centre controls. Pair screenshots with geometry checks. Save exact reproduction steps and expected versus observed output. Prioritise risky combinations and disclose remaining gaps. A handful of personas or green tests cannot certify complete coverage.

### 03 · Ticketing and development process — Proposed

The operator is considering ending formal tickets now that most planned work is built. Preserve history and unfinished items. Consider pausing expansion while refining. Group small visual fixes by workflow with before/after evidence. Reproduce functional defects and retain regressions. Use short design reviews for architectural changes and rigorous independent review for live output, storage, permissions and platform risks. Reserve formal backlog tickets for substantial new capabilities where useful. Decide how to update repository instructions before changing the required workflow.

### 04 · Blocking transcription download — Proposed, confirmed in source

[AsrModelControl](../src/renderer/src/components/settings/sections/AsrModelControl.tsx#L495) refuses dismissal and disables cancellation during shared pack installation, including Ultra and other tiers requiring downloads. Main-process work is asynchronous. Show size and storage before consent, then allow background progress, independently dismissible UI, cancellation and retry. Preserve the prior usable profile and avoid interrupting active transcription. Test multi-pack progress, closing Settings, cancelling midway, retry and model activation during Live.

### 05 · Exit during downloads — Investigate

[The installer](../src/main/modelFileInstaller.ts) stages and verifies files and tracks jobs in memory. Ordinary cleanup is useful. Durable resume, cleanup after forced termination and quit coordination remain unverified. Use shared jobs across model and tool types. Persist safe progress, resume only when supported and integrity can be established, otherwise restart transparently. Offer keep downloading or quit with accurate consequences when needed. Test quit, crash, offline restart, changed remote files, insufficient space, stale staging and preservation of installed models.

### 06 · Downloads and storage — Proposed

Promote Downloads & Storage to its own Settings subsection with accessible progress outside Settings. Separate feature choices from installed files. Cover speech, language and embedding models, speaker analysis and media tools, then translations, songbooks, templates, backgrounds and caches when available. Show required and actual bytes, dependencies, active use, cancel/retry and safe removal. Verify consistent state across entry points and restart. Suggested Settings groups include General, Appearance, Presentation, Displays & Outputs, Audio & Recording, AI & Intelligence, Downloads & Storage, Integrations, Remote Control, Keyboard Shortcuts and Diagnostics.

### 07 · Editor Focus exits on reveal — Proposed, defend underlying behaviour

[DockviewWorkspace](../src/renderer/src/workspace/DockviewWorkspace.tsx#L342) maximises a group over the mounted layout. Revealing another group exits maximisation to make it visible. Preserve drafts, playback and scroll position. Investigate whether a preset actually changes. Compare temporary supporting drawers with explicitly leaving focus to dock a panel. Verify return to the prior arrangement without saved-layout drift.

### 08 · Missing panel context menu — Investigate, strong implementation evidence

The app passes getTabContextMenuItems to Dockview. The installed build associates it with a separate ContextMenu module, consistent with earlier warnings. The action builder alone cannot prove access. Provide the same accessible menu through right-click, keyboard and a visible overflow control. Include applicable maximise, float, separate window, move, return and hide actions. Open a real menu on every panel and execute its actions in locked and unlocked layouts.

### 09 · Floating, detaching and returning — Proposed

The menu targets the active panel. [Panel definitions](../src/shared/workspacePanels.ts) permit floating more than the editor. Agenda, Library, editor/viewer, Output Preview and Media Browser also permit separate windows. Transcript and Suggestions permit floating but currently exclude separate windows. Missing menu access makes the capabilities difficult to find. Distinguish floating within the app from an OS window. Give each a consistent title bar, drag affordance and Return to workspace. Verify positioning across monitors, redocking, closure, shortcuts, focus and state continuity. Reassess transcript and suggestion pop-outs after proving synchronisation.

### 10 · Content Editor label — Agreed problem, wording open

The main operating tab selects slides, navigates scripture and operates media. [Song editing](../src/renderer/src/documents/songDocumentActions.ts) and [slide deck editing](../src/renderer/src/documents/slideDeckDocumentActions.ts) open or focus separate document tabs. Sharing a dock group does not make the operating tab an editor. Test **Presentation**, a contextual content title or **Cue** with unfamiliar volunteers. Avoid confusion with audience output or preview. Review the focus command, menus, rail, help, shortcuts, saved layouts and accessible labels together. Verify opening an editor and returning preserves the operating position.

### 11 · Global search — Proposed

[GlobalSearchBar](../src/renderer/src/components/workspace/GlobalSearchBar.tsx#L151) uses a 280 px expanded width, 300 px results height cap and several 9 px text styles. Consider a responsive search palette with All, Songs, Scripture, Media and Actions, recent items, previews and explicit keyboard hints. Test long results, narrow windows, mouse and keyboard parity, Escape and focus return. Selecting a search result must never unexpectedly change Live.

### 12 · Camera and Notices — Revisit, disagreement recorded

Operator requested removal of both. Camera may serve small churches without a switcher. Consider moving it to an optional media source or retiring it if reliability and demand do not justify it. Defend temporary notices for urgent messages while a song or scripture stays live. Consider Announcements within output overlays, with no permanent dedicated panel. Decide separately. Verify private preview, clear targeting, emergency controls and uninterrupted presentation before removing access.

### 13 · Venue, recovery, checkpoints and portable services — Proposed, retain functions

Venue saves display arrangements. Recovery assists with reconnecting outputs and standby operation. Move venue configuration under Displays & Outputs and keep recovery easy to reach. Explain that reconnecting closes existing displays and stops NDI. Plan checkpoints are local restorable snapshots with media links. Consider Version History. Restoring protects the current draft first and should leave Live untouched.

A regular plan saves a working arrangement with references. Export Portable Service packages the current draft and permitted assets for transfer. Scripture text is excluded and media links, references and formatting may need attention. Open Portable Service opens a local copy with optional song import. Consider Import/Export Service Package. Test transfer to a clean second computer without the original paths, missing translations and duplicate songs. Explain omissions before export.

### 14 · Does creation belong in File? — Proposed, placement open

The operator already knew about [the File actions](../src/renderer/src/components/workspace/TitleBar.tsx#L179). My earlier diagnosis of poor discoverability missed the point. Songs can be created and imported in Library, decks created in Media Browser, and both started from the operating surface. Editing then opens a separate document tab. Keep those task-specific actions primary.

The case for File is a predictable global entry from any layout, especially when the relevant panel is hidden. The cost is a longer menu mixing service plan operations with library authoring. Compare a plan-only File menu against one compact File → New submenu for Plan, Song and Slide Deck. Prefer the submenu provisionally, without duplicate top-level rows. Keep song import in Library and only include it in File if a grouped Import menu earns its place. Reuse the same commands. Test first click, task time and menu clutter with new and experienced operators, including hidden panels, focus mode and unsaved work. Remove redundant routes if they yield no measurable benefit.

### 15 · One Pre-flight with a plan section — Proposed, supersedes separate readiness workflow

The operator flagged that Check Plan Dependencies already sounds like the Pre-flight checklist. The earlier proposal to expand it into a separate Service Readiness workflow would deepen the overlap. The checks answer two useful questions.

- **Plan contents** — Does this agenda have what it needs? [PlanCheck](../src/renderer/src/components/preflight/PlanCheck.tsx#L52) inspects referenced media, translations, display templates and fonts. Preserve cue-level repair, the distinction between present and checksum verified, and replacement in the draft without changing Live or the library.
- **Equipment and outputs** — Is this computer ready to present here? [Production Pre-flight](../src/shared/preflight/catalogue.ts) checks audience and stage displays, audio routes, NDI and integrations. Keep plan preparation possible away from venue equipment.

[Pre-flight already links to Check plan](../src/renderer/src/components/preflight/ProductionPreflightDialog.tsx#L65) when opened manually. That button closes Pre-flight and opens a separate dialog. It is omitted during Start Service. A successful equipment check therefore does not establish that plan contents passed.

Recommend a single Pre-flight report with both sections, separate scan logic and clear unchecked, checking, stale and failed states. Keep a direct **Check plan contents** shortcut from the Agenda or File if useful, opening the same section. Allow repair and recheck in context. Avoid repeated blocking scans during service start. Preserve the non-blocking audience path. Test a missing video with healthy outputs, a valid plan with a disconnected display, preparation away from the venue, a changed plan after checking, and returning to the same report after repair. Verify both manual and Start Service paths.

### 16 · Repeated Start Service prompt — Proposed, confirmed in source

[First Live or transcription can reopen the prompt](../src/renderer/src/live/serviceEventInstrumentation.ts#L37) after cancellation because there is no active run. Disabling prompts can start tracking automatically. Neither addresses pre-service testing. Separate presentation, service history, transcription and audio recording. Compare a non-blocking invitation with Not now, Rehearsal mode and explicit Start service. Define the dismissal lifetime and keep Start accessible. Rehearsal should allow testing without creating real archive entries. Verify repeated Live changes, tracking without recording, deliberate transition to service and the lyric binding interaction in 17.

### 17 · Usefulness, placement and accuracy of lyric following — Investigate

**Operator observation.** The operator confirmed that lyric tracking worked well when reading lyrics aloud. Following real songs and a choir was much harder. Singing stretches syllables and changes pronunciation and timing. Harmonies, overlapping voices and instruments can obscure word boundaries. Their individual contributions have not been isolated. This corrects the earlier uncertainty about what “Lyric tracks” meant.

**Assessment.** The current highlight can help an operator regain their place when the words are clear and the slide grid is visible. A highlight that merely follows the operator’s own selection or arrives after they must advance adds little. There is insufficient evidence to recommend relying on it during worship. Retain it as experimental assistance while measuring whether it reduces missed cues and recovery work.

**Independent findings.** [Previous reproduction](tickets/vrs-462.md) found Live without tracking after cancelling Start Service. A selected slide can anchor the initial position without recognition. Preview mismatch hides highlighting. [The worship feed](../src/main/transcription/worshipFollowFeed.ts#L212) sends an empty provisional tail. Test each separately. None establishes the cause of the reported choir difficulty.

**Proposed experiments, in order**

1. Compare the same passages spoken, sung solo, sung with accompaniment and sung by a choir using permitted recordings. Where available compare isolated vocals against the full mix. Label the intended next slide and when the operator needs the cue, including held notes, instrumental breaks, repeated choruses, skipped verses and spontaneous bridges. Keep speech as a diagnostic control.
2. Replay hand-aligned words, actual recognised words and timed tracker output separately. Determine whether losses arise in recognition, position matching, latency or visibility. Separate operator-selected anchors from independently recovered positions.
3. Compare normal manual operation, a simple next-slide prediction based on arrangement and last operator cue, and the current tracker. Test constrained phonetic alignment to known lyrics with variable syllable duration, then vocal separation or repeated-section audio matching if the evidence warrants it. Test earlier partial evidence against false jumps. Allow departures from the planned order and rapid re-anchoring after manual corrections.
4. Put a clear next-slide suggestion alongside the live song controls even when Preview differs. Keep **expected next** distinct from **heard now**. Show listening, following, instrumental or uncertain states. Withdraw stale cues when evidence drops. Keep diagnostics separate and the operator in control of Live.
5. Measure correct cues available before the operator’s deadline, late and missed cues, false jumps, time to acquire or recover, time on the correct slide and manual corrections per song. Compare operator workload and audience-facing errors with assistance on and off. Only promote a version that improves real singing workflows over manual and simple-order baselines. Record inconclusive results and remaining gaps.

**Second operator finding — manual cueing can duplicate the work.** [Cue](../src/renderer/src/components/workspace/LyricFollowPanel.tsx#L35) selects a slide for Preview only after an operator action. It can help locate an unexpected chorus, but following the expected order can already take one Next press. A separate Cue then Take can cost more. Even perfect recognition would leave this interaction problem. [Lyric automation gates](../src/shared/lyricTracking/automation/capabilityRecord.ts#L43) block automatic selection and display pending distinct validation (VRS-320/321). These are separate from scripture automation in 23.

**Proposed progression, no activation approved.** Keep guidance optional. Evaluate automatic Preview for the active song only, staging the next useful slide before the current one ends. Never overwrite a manually prepared cue or trigger Live indirectly in a linked presentation mode. Leave the operator one consistent Take action. Compare with ordinary Next for both straight runs and unexpected jumps. Automatic Preview can save searching, but only automatic Live can remove routine advances entirely. Evaluate the latter separately as an explicitly armed, song-scoped option after real singing trials. First log would-be actions without changing output. Require evidence for both timing and destination, never advance on song order alone, hold on uncertainty or instrumentals, and suspend immediately on manual intervention, Clear, Freeze, Blackout or song change. Discard pending actions before resuming. Measure actions and attention per transition, early, late and wrong audience changes, overwritten previews and time to recover. Reject any mode that merely shifts work to correcting the tracker.

**Later direction.** Developer trials may exercise real Preview and Live transitions under the safeguards in 23. This revises the earlier restriction on trial access. It does not authorise unattended operation as a default.

### 18 · Lyric web search — Proposed, confirmed scope gap

[Discovery](../src/main/ipc/handlers/discoverLyrics.ts) searches the library, LRCLIB and Wikisource, with possible ranking. Label that accurately now. Evaluate broader discovery of relevant pages and permitted lyric retrieval with provenance and operator review. AI could disambiguate incomplete titles and versions. Test variants, offline operation, no results, unavailable sources, attribution and failures. A browser link alone does not fulfil automatic retrieval.

### 19 · Song display — Revisit explicitly

Reserved for the operator's next detailed review. Examine arrangements, section navigation, slide density, repeats, current and next cue visibility, switching between operating and editing, and tracking together. No design chosen.

### 20 · Operator Help and dictation — Proposed

[App wiring](../src/renderer/src/App.tsx#L2595) routes the rail and Help menu Operator Help action to the same component. Volunteer Guide is separate. Reproduce the perceived difference and inspect the standalone manual. The current feature searches documentation. Dictation fills an editable query. Test typed help without models, microphone permission and failure, editable speech, context relevance and correct navigation. Offer one entry with getting started, workflows, shortcuts, rehearsal, troubleshooting and manual. Use New Song and Import Song as first tasks. Provide direct actions and optional walkthroughs without changing Live.

### 21 · Volunteer Guide — Proposed, preserve safe learning

Review, Practise, Operate and handover notes mix training and real operation. Separate safe sample rehearsal and short guided lessons from live controls. Preserve a clear home for handover notes. British and Irish English distinguish the verb “practise” from the noun “practice”. Prefer consistent Rehearsal wording if clearer. Confirm that no tutorial action changes audience output and that users can return to normal operation.

### 22 · NDI disabled — Investigate two independent gates

Core access denies NDI. [Platform support](../src/shared/ndi/platform.ts) currently allows Linux x64 only, with sender/runtime requirements. A commercial unlock cannot supply Windows or macOS support. Distinguish access, unsupported platform, missing runtime, sender failure and readiness. Verify actual receiver discovery and video, stop/restart and packaging on each supported platform before claiming support.

### 23 · Auto-Live — Agreed controlled developer access, implementation pending

Earlier rationale. Automatic staging and projection were explicitly held back pending field validation and execution handlers. A false suggestion and false audience projection have different consequences. Keep reasons visible under the prior decision. Consider private shadow evaluation, thresholds and later opt-in. Audit voice navigation separately because enabled spoken cues can affect Live even in Suggestions only. Test that operator-facing wording accurately describes every active path.

**Revised decision.** Requiring field validation while neither developer can execute the workflow prevents validation. Use a local development/test option for the two developers. Expose separate choices for scripture and lyric guidance, automatic Preview and actual Live actions. Start with an isolated output, then exercise the real path in a deliberately armed rehearsal or supervised service. Validate any missing handlers end to end. Require no account or external trial list. Preserve visible armed state, scoped targets, immediate stop, manual override, suppression, duplicate protection and an action log with timing, decision and result. Verify keyboard, UI and remote stops, loss of input, conflicting cues, restart disarmed and zero writes after cancellation. Distinguish permission to trial from general release. Document failures and revise or retire the path if the evidence warrants it.

### 24 · Timecode, MIDI and lighting — Agreed development access, implementation pending

[Core capability definitions](../src/shared/capabilities/catalogue.ts#L41) restrict these integrations and NDI. Operator supports suspending commercial restrictions before paid plans. Prefer granting intended capabilities in the current distribution while retaining the entitlement architecture. Preserve hardware checks, explicit enablement, mapping validation, permissions and lighting test confirmation. Verify actual device events, outputs and safe failure, rather than stopping after switches become enabled.

Audit every gated control, including NDI and the account tier selector. Hide nonfunctional paid-plan selection during development. Exercise integrations locally without a commercial entitlement. Preserve explicit permissions, physical device checks and irreversible-action confirmations. Label genuinely unimplemented controls honestly. Check both development and packaged test builds.

### 25 · Granite downloaded but unusable — Investigate

Models Hub attempts activation. [ArchiveWorkspace](../src/renderer/src/components/archive/ArchiveWorkspace.tsx#L222) separately checks active model status, so stale state is plausible. Reproduce install with Review open and closed, activation failure, restart and an actual inference request. Distinguish files present, active selection, successful load and usable model. Surface recovery instructions. Root cause remains unconfirmed.

### 26 · Summary first use and automation — Proposed

[The first action reads Regenerate](../src/renderer/src/components/archive/ServiceInspectorPane.tsx#L483) even with an empty summary. Use Generate first and Regenerate thereafter. Evaluate automatic generation after a saved service ends when enabled, prerequisites are ready and Live workloads are protected. Verify pending, skipped, cancelled, failed, edited and stale summaries. Preserve operator edits.

### 27 · Study guide and YouTube chapters — Proposed, confirmed coupling

[Archive exports](../src/renderer/src/components/archive/ArchiveWorkspace.tsx#L867) depend on a combined generation path. Keep shared analysis of transcript, scriptures and timed events to avoid repeated expensive work. Give summaries, guides, chapters, tags and highlights independent readiness, generation, failure and export states. Test generating chapters or a guide first, isolated failures, and exporting existing results after removing the model. Consider basic timestamp chapters and event reports without AI.

### 28 · Diagnostics — Proposed

Current checks include displays, database, media folders, FFmpeg and logs. Retain technical exports. Add actionable health for microphone signal, transcription lag and backend, display mapping, storage, interrupted downloads, missing media, LAN pairing and NDI. Each issue should explain impact, severity and a next action. Trigger each fault, follow the remedy and verify the status clears.

### 29 · LAN mobile control — Proposed

Operator reports working control with poor mobile layout. [The standalone browser page](../src/main/localControl/browserStage.ts#L72) has wrapping and touch styles but little shared design. Preserve local, lightweight, installation-free operation. Separate Control, Agenda and Stage for different roles. Prioritise Live, Next, previous/next slide, Clear and Blackout with distinct emergency controls. Verify real phones, tablets, desktop browsers, orientation, long text, permissions, reconnect and accidental taps. No fresh physical-device test in this review.

### 30 · Recent transcription regression and device disparity — Investigate urgently

Operator observed worse recognition than two to three days earlier and different results across devices. No cause established. Compare a known-good build against the tested build on the same machine, then on other machines. Fix model hashes, language, settings and prerecorded PCM before comparing actual microphone paths. Bisect reproducible changes. Inspect microphone consumer changes (VRS-365), mixed-language routing (470), model activation (465), correction handling (454) and possible embedding contention (469). These are hypotheses.

Log effective model and backend, input rate, resampling, gain, VAD boundaries, dropped frames, queue depth, CPU/GPU and available memory. Measure WER, first partial, stabilisation, finalisation, revisions, lost words and time to correct scripture suggestion. Compare isolated speech with concurrent recording, search and rendering. Report device differences separately from build differences.

**Batch 2.** A nominally more capable machine can perform worse. Treat OS optimisation as a hypothesis. [ASR thread selection](../src/main/transcription/asrThreads.ts#L18) varies by backend, performance mode and logical core count. Prior measurements on one machine favoured two Nemotron threads over four or six. Test fixed thread counts versus automatic, actual execution provider versus requested, power/thermal state, capture format, device drivers and contention. Use repeated paired runs and identical model hashes. Compare the same hardware across OS installations where available. Otherwise label OS and hardware confounded. Separate decode quality from lost capture, delayed display and model fallback before tuning.

### 31 · Failing mainline verification — Investigate and restore

At a00b93f9 the [unit run](https://github.com/aoaye/versai-electron/actions/runs/51994788919) had 4,304 passing, one failing and one skipped test. [Desktop workflows](https://github.com/aoaye/versai-electron/actions/runs/51994788905) had 76 passing, three failing and one skipped. Clear assertions expect obsolete toggle attributes after one-shot Clear. [Packaged tests](https://github.com/aoaye/versai-electron/actions/runs/51994788779) failed on Linux, Windows and Intel macOS expecting OCR unavailable despite bundled OCR. The unit failure also involves OCR fallback. Verify real Clear/Restore behaviour, bundled extraction, missing language data, fallback and cancellation before revising assertions. Record fresh green runs and explain skips. These failures alone do not establish product regressions.

### 32 · Inconsistent readiness and disabled controls — Proposed cross-cutting work

Distinguish downloaded, activated and operational models, entitled and hardware-ready integrations, presentation and tracked sessions, listening and recording, anchored and acoustically recognised lyrics, saved documents and generation availability. Trace each state to one authoritative source. Show an explanation and recovery action for every unavailable control. Test propagation across settings, workspaces, windows, restart and error recovery.

## Batch 2 · 27 December 2026

New operator reports on the same baseline. The implementation was inspected. The two search probes below ran locally. No new packaged-device trial, visual inspection or live-output run was performed for this batch. Apply the review method in 01–02 to every proposed fix.

### 33 · OCR shown unavailable away from the build machine — Investigate, P0

Operator reports the builder as the only working machine. [OCR discovery](../src/media/ocrService.ts#L23) tries packaged paths and then working-directory resources and node_modules. The latter can hide a packaging problem. The probe checks language data and JS module resolution, without starting the worker. [Models Hub](../src/renderer/src/components/settings/sections/ModelsHubPanel.tsx#L582) uses the combined OCR result, so native Tesseract fallback can be labelled Built-in. Installed developer dependencies in this checkout currently lack both tesseract.js and the English package. That says nothing conclusive about a distributed installer. Earlier CI packages detected OCR on three platforms (31). Do not assume identical builds or conflate positive probes with recognition.

Compare exact installer hashes, OS/architecture, clean install versus upgrade, launch directory and resolved data, worker and WASM paths. Run the same packaged app offline without repository files, cached language data or system Tesseract. Recognise known text in a test frame and a short video. Require useful distinctions among missing resources, worker failure, native fallback and packaged readiness. Test cancellation and subsequent reuse.

### 34 · Every Models & Downloads transfer reportedly freezes the app — Investigate, P0

Broader than the confirmed modal problem in 04. [Models Hub](../src/renderer/src/components/settings/sections/ModelsHubPanel.tsx) disables many unrelated actions whenever busyId is set. [The common downloader](../src/main/downloadFile.ts) streams asynchronously and can report every chunk. Neither alone establishes an event-loop stall. Some installs also load a model. [Retrieval install](../src/main/retrieval/modelManager.ts#L243) initially records state before the weights are fetched at activation.

Reproduce separately for speech, generation, retrieval, speaker packs and managed tools. Time transfer, verification, extraction and activation independently. Track main and renderer heartbeat, progress-event volume, disk/memory pressure, audio drops, frame pacing and emergency shortcut response with a throttled local fixture. Verify closing Settings and operating Live throughout. Keep conflicting operations serial, allow unrelated work and surface background progress. Coalesce excessive progress or move heavy work off the UI path where measurements justify it. Reuse 04–06 for cancel, quit and retry.

### 35 · Song slide density and list view — Proposed, P1

[SlideEditor](../src/renderer/src/components/workspace/SlideEditor.tsx#L112) auto-fills columns from a 185 px minimum without a column cap. The operator wants at most two abreast in a three-column workspace and three or four in Focus. Use the available panel width and readable text size. Allow one column when narrow. Start with two in normal centre layouts, three in Focus and four only where legible. Compare at varied dock widths, zoom and screen sizes. Keep dense arrangements optional if they help experienced operators.

Offer Slides and List using the scripture view pattern. In List, use a narrow, aligned left column with a compact section code on **every** cue row. No standalone heading rows or repeat badges. Give the code an accessible full name. A ten-line Verse 1 split into pairs yields five consecutive V1 rows, each displaying its actual two lines. Use C1 for Chorus 1, V2 for Verse 2, H1 for Hook 1 and B1 for Bridge 1. Keep these labels on the operator surface only.

Expand every occurrence at its actual position in the arrangement. If Verse 2 has identical words to Verse 1, display the lyrics again under V2. If Chorus 1 returns, show all its C1 rows again. Never collapse matching text into a reference or duplicate stored lyrics just to render the list. Retain tracking highlights, selection, scroll position, Preview, Live and keyboard navigation when changing views. A row cues the same underlying slide. Switching views must never send output.

[The tracking document already represents ordered occurrences](../src/shared/songModel/toLyricTrackingDocument.ts#L59). Map each row by occurrence and slide position so that clicking the later chorus or switching views cannot jump back to the first. Expanded order helps operators follow the arrangement. Identical words alone cannot tell the tracker which occurrence is being sung. Test position continuity, manual re-anchoring, unexpected repeats and skipped sections, including recovery when the singer departs from the arrangement. Measure any accuracy improvement separately from operator usability (17, 19).

### 36 · Intermittent semantic search readiness — Investigate, P0

Operators recover via Library → Scriptures → Search → Prepare semantic search. [Startup](../src/main/index.ts#L93) attempts asynchronous activation. [The driver](../src/main/modelManagerDriver.ts#L163) can return early when there is any resident index and active model ID, while status checks require matching IDs. [The scripture store](../src/renderer/src/stores/scriptureStore.ts#L825) refreshes on search-tab access or manual preparation and defaults manual activation to Arctic. A stale badge, mismatched pair and failed load require different fixes. Reloading may change models.

Test cold launch straight into live suggestions without opening Library, warm restart, BGE-to-Arctic upgrade, optional Gemma selection, removal, missing/corrupt index, offline start and transient loading failure. Trace desired and effective IDs, worker health, model/index identity and readiness transitions. Publish one authoritative readiness state to every consumer, with bounded recovery, explicit fallback and immediate lexical search. Never silently reset a user choice or start a large download. Verify an actual semantic-only query in typed and live paths as well as the badge.

### 37 · Footer, toolbar and active microphone alignment — Proposed, P2

Reports cover Shortcuts and Pause Auto-Live against adjacent output actions, Transitions and Bible text style against toolbar siblings, and the active-consumer number beside the microphone. [Footer](../src/renderer/src/components/workspace/WorkspaceFooter.tsx), [header](../src/renderer/src/components/workspace/WorkspaceHeader.tsx), [microphone](../src/renderer/src/components/workspace/TitleBar.tsx#L474) and [popover wrapper](../src/renderer/src/components/ui/Popover.tsx#L65) use different sizes and wrapping. Both mic buttons already request the same height. Check baseline, line-height, padding, icon bounds and wrapper alignment before blaming the digit.

Use shared control sizes and centred trigger wrappers. Check rendered centres and visual balance at multiple scaling factors, label and icon-only modes, inactive and active mic, changing consumer counts, pause countdown, narrow widths and themes. Avoid shrinking hit targets. State whether Pause applies only to scripture when testing lyric automation.

### 38 · Templates, scripture flow and toolbar simplification — Proposed, P2

The display editor is also available as Theme & Style Editor and through output settings. [Bible text style](../src/renderer/src/components/workspace/dialogs/ScriptureStyleDialog.tsx) nests it beside verse flow. [Toolbar visibility](../src/renderer/src/components/workspace/WorkspaceHeader.tsx#L542) depends on the Library tab. Offer one shared Display templates command on the toolbar, available for songs too. Keep Bible-specific flow controls in the scripture operating view near Add to Agenda. Consider the clearer label Verse layout. Verify correct template target and consistent state regardless of Library selection.

Remove duplicate Focus access if the rail, menu and keyboard remain reachable in compact layouts. Preserve quick access to Output Preview. [Rail Live](../src/renderer/src/workspace/WorkspaceNavigation.tsx#L14) selects a layout, while the toolbar toggles a single panel in place. Provide an equivalent panel toggle through the rail or panel menu before removing it. Test restoration without disrupting custom arrangements or drafts.

### 39 · Multi-select Bible installation — Proposed, P2

[The native picker](../src/main/ipc/handlers/bible.ts#L44) allows one file and consumes only the first path. Support Ctrl/Cmd-click and Shift ranges. Show a batch review and independent progress. Bound concurrency for parsing, storage and indexing. Handle duplicates, existing versions, invalid files, cancellation and retry without losing other successes. Verify Windows, macOS and Linux selection semantics and restart with mixed valid and invalid fixtures.

**Cross-format duplicates.** [The installer](../src/main/ipc/handlers/bible.ts#L68) compares a normalised ID derived from parsed abbreviation or filename. Matching IDs prompt Cancel (default) or Replace translation, which can replace the entire installed Bible with a partial file. Different IDs can install a duplicate. In an isolated test database, the production parser read identical one-verse fixtures as ASV for Zefania ASV.xml, Beblia EnglishASV.xml with “American Standard Version (ASV)” metadata and flat ASV.json. Renaming that same JSON to American Standard Version.json yielded an ID of AMERICANSTANDARDVERSION after normalisation. Parser and decision logic checked, no real installation performed.

Skip confirmed duplicates across installed and pending items using a fingerprint of ordered canonical references and conservatively normalised verse text, with language, edition and coverage checks. Flag uncertain matches, conflicting IDs and partial overlap for review. Never replace based only on a shared abbreviation. Separate deliberate updates from ordinary installation. Allow unaffected batch items to proceed. Verify renamed files, different formats, distinct editions, partial imports and accidental ID collisions.

### 40 · Stage Note missing on Stage Confidence — Confirmed layout gap, P1

[Stage Note](../src/renderer/src/components/workspace/StageMessagePopover.tsx) targets profiles. [Routing](../src/renderer/src/utils/outputPayloads.ts#L247) filters the message per profile. Of the [built-in presets](../src/shared/stageProfiles/presets.ts), Production has an operator_message widget and default Stage Confidence does not. Posting success cannot guarantee visible delivery.

Give Stage Confidence a legible reserved or adaptive message area that respects current and next lyrics and timer. Warn when a route is inactive or its chosen layout hides messages. Respect custom layouts and profile targeting. Check new and upgraded profiles, expiry, update, clear, long text and simultaneous outputs. Never leak a private note to Audience, Stream or an untargeted stage.

### 41 · Who controls lyric pagination? — Explain and refine, P1

[The import preference](../src/shared/songModel/prepareLyrics.ts#L108) groups source lines into authored pages unless keeping supplied breaks. Template and fit logic can shape generated slides. [Output pagination](../src/shared/lyricPages.ts) operates on each resulting slide, never joining adjacent slides. Full lyrics means the entire current slide. A smaller output limit splits further and balances lines. A four-line slide at two lines becomes two output steps. A two-line slide at six stays two. The enabled output needing the most steps determines advance count. Another output can therefore appear unchanged while a shorter page advances. Bilingual text can add more visible lines.

Rename Full lyrics to Whole slide and describe the setting as an output maximum. Show final steps per destination in preview and explain conflicts. Verify import breaks, template limits, fit, simultaneous outputs, bilingual text, tracking alignment and consistency with [SongSlidePreview](../src/renderer/src/components/workspace/SongSlidePreview.tsx#L47).

### 42 · Duplicate Restore and Back actions — Confirmed independent conditions, P1

[OutputPreview](../src/renderer/src/components/workspace/OutputPreview.tsx#L556) renders the cleared-output snapshot and scripture history independently. The operator saw Restore John 3:7 and Back to John 3:7 simultaneously. Prefer Restore when both destinations and effects match. Never deduplicate solely by label. Check translations, ranges, slide position, formatting, Preview and history side effects. Disambiguate genuinely different destinations and preserve the next distinct history entry. Test repeated Clear, Restore and navigation without resurrecting old overlays or losing the prepared cue.

### 43 · Delete from Past Services — Proposed, P2

[Delete service](../src/renderer/src/components/archive/ServiceHeaderBar.tsx#L602) is in the detail header menu. Provide a discoverable per-row overflow action and keyboard equivalent using the same confirmation. [Current wording](../src/renderer/src/components/archive/ArchiveConfirmDialog.tsx#L23) mentions transcript and analysis. Verify actual retention of audio, service history, indexes and exports before promising whole-service deletion. The confirmation explicitly prints the internal run ID beside the service label. Remove it from operator copy and keep it for diagnostics. Show date, title, start time, impact and irreversibility. Use duration or venue to distinguish similar runs. Test duplicate names, non-selected rows, active sessions, cancellation, stale selection and refresh.

### 44 · Vocabulary input appearance — Proposed, P2

Match the [HotwordInput](../src/renderer/src/components/settings/sections/HotwordInput.tsx#L64) container to the shared Settings multi-select surface. Preserve the existing chips. Compare empty, focused, disabled and wrapped states across themes with keyboard focus and contrast visible.

### 45 · Misspellings in hybrid scripture search — Reproduced at component level, P1

Operator saw no results for “Touch not my annointed” and two for “Touch not my anointed”. On a00b93f9, an isolated offline CPU replay used bundled Arctic q8, the current query prefix, mean pooling, normalisation, int8 scoring and the 31,102-row WEB matrix. [The calibrated floor](../src/main/retrieval/retrievalEngine.ts#L218) is 0.65. Neither query cleared it. Target verses ranked second and third. Luke 7:46 ranked first for both. The [hybrid engine](../src/main/retrieval/retrievalEngine.ts#L542) also runs lexical retrieval. A separate in-memory SQLite FTS5 replay over the 31,102 local KJV verses using the [literal prefix AND pattern](../src/db/songFtsHelpers.ts#L28) reproduced the exact count difference. These probes do not establish the operator’s active model or translation.

| Input     | Luke 7:46 | Psalm 105:15 | 1 Chronicles 16:22 | KJV keyword hits                       |
| --------- | --------: | -----------: | -----------------: | -------------------------------------- |
| annointed |      .633 |         .607 |               .607 | 0                                      |
| anointed  |      .640 |         .629 |               .630 | 2, Psalm 105:15 and 1 Chronicles 16:22 |

Keep original results. When weak, try a bounded spelling alternative drawn from selected translation vocabulary with contextual evidence. Show the correction and allow the original. Do not rewrite references, numbers or ambiguous names silently. Compare against the unchanged engine on held-out spelling variants, valid rare names, short queries, multilingual and negative cases. Measure recall, false matches and latency. Test typed and live independently. Lowering the global floor would admit the wrong leading match here.

## Batch 3 · 27 December 2026

Source inspected at a00b93f9. Desktop evidence comes from the existing local Electron build in disposable Linux X11 profiles. The build predates the latest mainline commit. The probes exercised actual controls, substituting test files for the native file picker. No user library or real output was used. Repeat on clean builds for all supported platforms before declaring a fix.

### 46 · Model download button feedback — Proposed, P2

The operator sees no hover feedback. [Download controls](../src/renderer/src/components/settings/sections/ModelsHubPanel.tsx#L401) use a [secondary button](../src/renderer/src/components/ui/shadcn/button.tsx#L18) with a subtle opacity change. Shared busy state can disable them (34). Check actual computed colours and screenshots over each settings surface before changing the shared variant. Verify clearly distinguishable hover, focus, pressed, downloading, disabled and retry states across themes, pointer and keyboard. Keep inactive buttons visually honest.

### 47 · Voice navigation default — Verified for a fresh profile, P1 regression coverage

Operator requests enabled by default. [Main defaults](../src/main/store.ts#L109) already set true and a new Electron profile returned true via settings.get. [Renderer state](../src/renderer/src/stores/settingsStore.ts#L369) deliberately starts false until settings load. Preserve explicit opt-outs. Test new, upgraded with missing key, saved false, saved true and failed reads, then the displayed switch and an actual cue. The fresh settings result does not prove command execution. Explain that spoken navigation can affect Live even under Suggestions only (23).

### 48 · Slide deck typing, focus and persistence — Reproduced, P0

This is the slide deck authoring tab, distinct from the presentation surface in 10. In a new deck, Text created and focused a second editable box. Typing appeared alongside the empty placeholder. Clicking away lost the typed text and left “Text”. Double-click and Enter did not reopen either the original box or the added one in the tested flows. A pointer trace showed pointerdown on the object and double-click on the canvas. [Gesture handling](../src/renderer/src/components/designCanvas/useCanvasPointerGestures.ts#L196) captures the pointer on the host before distinguishing click from drag. [Inline editing](../src/renderer/src/components/workspace/SlideDeckEditor.tsx#L1258) depends on an element double-click or a focused canvas Enter. [Text input](../src/renderer/src/components/workspace/RichTextEditor.tsx#L256) relies on inputType. Trace native input through the document update, selection, blur and history before assigning the data-loss cause.

**Agreed interaction.** Insert Text places the caret directly on the slide, ready to type. Single-click an existing box to select, double-click to edit at the clicked position, or press Enter with the box selected. Dragging moves the object. Preserve the slide’s typography, colour, alignment, wrapping, padding, scale and position during editing. Show the caret, text selection and subtle object outline without a nested input background, border, label or form-style placeholder. The first character should appear exactly where it will render. Clicking away or pressing Escape finishes editing without losing changes.

Withdraw the earlier recommendation for a permanent Edit text action in Properties. Keep Properties for formatting. Only consider a fallback there if direct editing cannot be made reliable, using the same rich document model. Verify visual continuity before, during and after editing at multiple zoom levels. Test multiple boxes, click-away, formatting while editing, undo/redo, multiline paste, composition and Unicode, keyboard shortcuts inside text, save, reopen and render. Assert actual text after each transition. Blocking release risk until entered work survives.

### 49 · Typeface, size, text colour and highlight — Investigate, P1

[TextFormatToolbar](../src/renderer/src/components/workspace/TextFormatToolbar.tsx#L79) targets a text range or pending typing marks when collapsed. Box-level presets use another path. This distinction explains why a selected object can appear unresponsive. It does not prove every formatting defect has the same cause. The editor can fall back to the first rich text element when no selected text box matches. Verify formatting never reaches an unintended box.

Apply styles to the selected box when outside typing mode, selected characters during range editing, or future characters at a caret. Preserve ranges through picker focus and expose mixed styles. Distinguish text colour, text highlight and box fill. Test existing inline overrides, new typing, multiple boxes, font availability, thumbnail, output, save and undo.

### 50 · Named styles and Local only — Refine, P2

[TextBoxInspector](../src/renderer/src/components/workspace/TextBoxInspector.tsx#L273) allows separate text, box and colour style links. Local only means no named style linked for that property group. It describes inheritance, not the storage location. Prefer “Custom · this box” or “No linked style”. Explain applying a shared style, overriding one value, resetting overrides and detaching while retaining appearance. Test with two linked objects and an independent third.

### 51 · Paragraph spacing and alignment — Source mismatch, P1

Line height works per operator. Paragraph spacing appears to move the text vertically. [Rendering](../src/renderer/src/utils/renderRichTextDocument.tsx#L163) applies margin to every block, including the last. [Measurement](../src/renderer/src/utils/domTextMeasurer.ts#L214) omits the last margin. A trailing margin can shift a centred block. Make both paths space only adjacent paragraphs. Single paragraphs and wrapped lines should not move. Verify actual paragraphs versus soft breaks, top/centre/bottom anchoring, clipping, shrink and output parity. Replace L/C/R/J with standard alignment icons, accessible names, tooltips and selected states.

### 52 · Shapes and precise geometry — Proposed, P2

Current choices are rectangle, ellipse and line. Shift-constrained resizing can preserve an existing non-square ratio. Supply one-step Circle and Square creation or a clearly visible equal-dimensions action. Respect physical slide proportions since equal percentages on a widescreen canvas do not form a circle. Provide aspect lock and numeric dimensions. Test a circle at different slide ratios, rotations and zoom levels. Consider arrows and triangles after basic shaping is reliable. Keep one rectangle with [adjustable corner radius](../src/renderer/src/components/workspace/ShapeMediaInspector.tsx#L66). A rounded preset could reuse that shape if repeated demand warrants it. No separate rounded rectangle type or menu item needed.

### 53 · Media availability, Relink and preview parity — Reproduced, P0

Operator correction retained. Images appeared in left-hand thumbnails but were missing on canvas. Videos appeared in neither. Output preview and Live were not checked. A disposable deck with a valid PNG and generated MP4 showed both missing on canvas. The image GET succeeded. Electron reported connect-src violations for local-file when [the editor](../src/renderer/src/components/workspace/SlideDeckEditor.tsx#L430) attempted HEAD. [Renderer policy](../src/renderer/index.html#L9) permits image and media loads separately. A blocked probe was treated as a missing file. Clicking Relink sent pointerdown to the button, click to the canvas and opened no second picker (48).

Use a narrowly scoped asset check or actual media load outcome. Do not broadly relax security policy. Share resolution across canvas, thumbnails, Preview and Live. Differentiate missing, forbidden, unreadable and unsupported assets. [Video editing](../src/renderer/src/utils/renderNativeElements.tsx#L109) deliberately uses a muted placeholder with optional poster. Preserve no autoplay and show a real representative frame where possible. Verify image and video independently on every surface, actual output playback, relink/cancel, missing and restored files, restart and portable transfer.

### 54 · Slide clipboard and command grouping — Reproduced paste failure, P0

Ctrl+V in a disposable Linux deck returned NotAllowedError, clipboard read permission denied. [Editor paste](../src/renderer/src/components/workspace/SlideDeckEditor.tsx#L952) requests browser clipboard text. [The permission handler](../src/main/audio/mediaPermissions.ts#L29) denies unknown permissions. Keep isolation for output windows, embedded pages and unrelated content. Prefer native paste events or a narrowly scoped explicit operator action. Test copy, cut, paste and duplicate for text ranges, layers, groups and whole slides. Check cross-slide references, unsupported data, undo, external text and no accidental Live shortcuts.

Group Insert Text, Shape, Image and Video separately from Duplicate and Delete. Use recognisable icons with labels where space allows, keyboard hints and accessible names. Ensure disabled actions explain their prerequisites.

### 55 · Slide canvas tools, background and overlays — Proposed, P2

Centre insert and snap/alignment/zoom groups relative to the actual canvas column. Verify inspector visibility, sidebar resizing, compact views and overflow. [DesignCanvas](../src/renderer/src/components/designCanvas/DesignCanvas.tsx#L161) draws the slide background, defaulting to black when unspecified. A forced white editing surface could hide white text and misrepresent projection. Separate neutral workspace surround from actual slide colour. Offer explicit light and dark starting slides with suitable text contrast. [CanvasOverlays](../src/renderer/src/components/designCanvas/CanvasOverlays.tsx#L40) supports grid and ruler visibility separately. Expose independent remembered toggles, separate from snapping. Confirm editor aids never appear on output.

### 56 · Layers, names, ordering and multi-selection — Refine, P1

[LayersPanel](../src/renderer/src/components/workspace/LayersPanel.tsx#L145) has hidden double-click renaming. The apparent two instances can be a default name followed by a raw element kind in one row. Check IDs and actual object count before diagnosing duplication. Use a type icon, one meaningful name, visible Rename and keyboard access. Add one-step forward/backward, retain front/back and provide drag reorder with keyboard equivalents. Test undo, locked/hidden items, grouping and saved order.

Layers handles Ctrl/Cmd toggles but lacks Shift ranges. Canvas gestures already recognise Shift as additive and use it for aspect-constrained resize. Verify actual behaviour. Use Shift-click for contiguous layer ranges, Ctrl/Cmd for independent toggles and additive canvas clicks, with resize constraints only during a handle drag.

### 57 · Continuous song text and chord editing — Proposed, P1

[Processed lyrics](../src/renderer/src/components/workspace/SongEditor.tsx#L1194) expose controls per line. Operator prefers a continuous editor with inline chords like tags. Preserve structured lines and stable anchors internally for transposition, repeated arrangements and tracking. Offer explicit chord insertion at the caret, inline chord tokens and optional recognition of unambiguous chord notation. Do not silently convert ordinary words or section tags. Keep a plain lyrics path. Verify multiline selection, paste, split/join, chord repositioning and deletion, undo, section changes, save/reopen, projection and musician output.

### 58 · Quote timestamps in Service Review — Defend data, simplify display, P2

[ReviewStamp](../src/renderer/src/components/archive/ReviewStamp.tsx) shows elapsed and absolute values together. [ReviewClock](../src/shared/serviceReview/dualClock.ts#L84) can use LTC/MTC production timecode or an estimated UTC wall clock. Absolute time helps media teams align separate camera and audio recordings. Timecode need not be the time of day. For finding a quote, show elapsed time by default. Offer a remembered Show production timecode option and accessible details with source and approximation. Keep underlying synchronization and exports. Test trimmed recordings, unavailable mappings, UTC fallback, seeking and narrow layouts.

### 59 · Preserve deck proportions on other displays — Proposed, P1

[Audience](../src/renderer/src/AudienceApp.tsx#L34) and [Stream](../src/renderer/src/StreamApp.tsx#L34) fill the destination. [Projected elements](../src/renderer/src/components/workspace/SlideStageContent.tsx#L460) use independent width and height percentages of that surface. Source inspection indicates potential distortion on mismatched screens. A media element’s own fit setting does not guarantee whole-slide fitting. Verify on real outputs.

Keep 16:9 authoring by default. Scale the entire native slide uniformly to fit the destination and centre it. For a 16:9 slide on 4:3 or 1:1, leave black bars above and below. Wider destinations have bars at the sides. Preserve transparent margins for intentionally transparent stream output. Distinguish adapting the output from deliberately changing the authored page size. Compare Preview, Audience and Stream using edge markers, circles, text, media and rotated shapes at 16:9, 4:3, 1:1 and ultrawide. Verify no unrequested crop, distortion or line reflow. Keep independently designed Stage layouts separate.

## Batch 4 · 27 December 2026

### 60 · Apply a display theme from Media — Proposed, P1

[Gallery cards](../src/renderer/src/components/workspace/DisplayTemplateGallery.tsx#L83) open the editor. Creating a theme also opens it. Built-ins are protected, which preserves a known original, but this makes a common first click feel like a dead end. Assignment exists separately under Output Assignment, including for saved custom themes. Test persistence and actual rendering before concluding that assignment works in all destinations.

Operator direction: single-click applies the theme directly to the actual content on the selected Preview or Live destination, just like applying a background. Keep the song, verse, slide and position intact. Right-click or an accessible overflow menu offers Edit or Duplicate to edit for protected originals. After saving, custom themes work exactly like built-ins. Output Assignment remains for persistent defaults.

Proposed safeguard: default to Preview and clearly indicate when the operator has explicitly targeted Live and which output (Audience, Stage or Stream). Allow one-click application there without repeated dialogs. Offer undo or clear override. Test each destination with actual content, prove other outputs and saved defaults stay unchanged and ensure opening a context menu never applies a theme.

### 61 · One design experience for themes and slides — Proposed, P2

[DisplayRegionCanvas](../src/renderer/src/components/displayTemplateEditor/DisplayRegionCanvas.tsx#L85) and [DesignCanvas](../src/renderer/src/components/designCanvas/DesignCanvas.tsx#L176) already use InteractiveBoxCanvas. Keep this shared foundation. Extend the same interaction rules to selection, focus, handles, keyboard movement, guides, zoom, undo and inspector layout, including the fixes in 48–56. Themes arrange reusable regions and slide decks contain authored objects. Keep those responsibilities distinct. Run the same editing tasks and regression checks in both editors, including read-only states.

### 62 · Output Assignment hierarchy — Proposed, P1

[Three sample outputs](../src/renderer/src/components/displayTemplateEditor/DisplayTemplateEditor.tsx#L933) precede the controls and use example dimensions. Preserve the useful ability to inherit a default or override it for one output. Start with the content type and default theme, then Audience, Stage and Stream with their effective choices and Reset to default. Place a compact selected-output preview alongside or below, expandable for comparison. Label simulated dimensions. Explain which output determines page breaks alongside pagination settings. Verify a volunteer can change Songs on Stage alone and undo it without scrolling past samples or disturbing Scripture.

### 63 · Recognisable file types and safe sharing — Proposed, P2

[Backup](../src/main/ipc/handlers/app.ts#L91) and [portable service](../src/main/servicePackage/handlers.ts#L113) already share the .versai suffix despite very different consequences. The operator also reports unrelated JSON schemas across exports. Inventory actual file types and readers before migrating. Use distinct human-readable file names and type-specific extensions for shareable services, themes and backups. Keep documented, versioned JSON internally where suitable. Bundle assets only where needed. Continue supporting common interchange formats and legacy files.

Identify kind and version from validated content. A suffix alone cannot control what enters the app. Inspect before importing, show contents and conflicts, reject incompatible or unsafe packages and keep restore separate from opening a service. Test renamed files, wrong importers, future versions, older exports, missing assets and cross-platform round trips.

### 64 · Import and export direction — Investigate, P2

[Media settings](../src/renderer/src/components/settings/sections/MediaSection.tsx#L120) pairs Upload with Import and Download with Export. The handlers here match the text. The icons make sense from a website's perspective but can imply the reverse on desktop. Audit labels, icon direction, ordering and actual dialogs throughout File, libraries, settings, editors and review. Use arrows into and out of a container with visible Import and Export labels. Reserve Download for fetching remote assets. Verify each command with a real file and cancellation before assuming actions are reversed everywhere.

### 65 · Resolution badges — Defend measurement, change labels, P2

[Import](../src/main/ipc/handlers/media.ts#L143) saves [probed dimensions](../src/media/ffmpegService.ts#L317). The [badge](../src/renderer/src/components/workspace/MediaBrowser.tsx#L90) maps exactly 1920×1080 to 1080p for stills and videos, with similar shortcuts for 720p and 4K. Unknown dimensions produce no badge. There is no universal 1080p default here. Use exact pixels for images. For video avoid implying progressive scan from dimensions alone. Check portrait orientation, rotated video, SD, interlaced material, 4K, unusual image sizes and unavailable metadata against actual files.

### 66 · Move existing media into folders — Proposed, P1

[Folder import](../src/main/ipc/handlers/media.ts#L251) assigns a folder at creation. No equivalent move action found in the browser. Add Move to… for single and multiple selections with a top-level destination, plus drag and drop. Keep asset identity and existing agenda links. Verify moves between folders, root, cancellation, undo, restart and deletion of the previous folder without losing moved items.

### 67 · Deck interaction and accidental agenda changes — Proposed, P1

[A single click waits up to 350 ms](../src/renderer/src/components/workspace/MediaBrowser.tsx#L1631) to preview. Double-click previews and adds to the agenda. Direct preview is useful during operation. Operator preference: a single click immediately selects the deck with a light border matching the viewer’s slide selection styling. No preview, viewer change, agenda edit or Live change. Expose selection to assistive technology. Double-click or Enter opens the selected deck for preview in the viewer. Keep Add to Agenda explicit via button, drag or keyboard action. Test rapid selection, visible selection across themes, keyboard navigation and time to preview. Confirm that selecting a different deck leaves the previous preview intact.

### 68 · Black ODP slides — Partially reproduced, P0

All operator samples appeared black. [The parser](../src/main/presentationImport.ts#L544) extracts frames and accepts pages with zero recovered elements. A temporary Jest probe using the [existing mocked archive](../tests/unit/presentationImport.test.ts#L242) returned empty text for a draw:custom-shape and preserved identical text in a draw:frame. All four tests passed including the probe asserting this discrepancy. This establishes one loss mechanism. The original files and actual projected output remain unverified.

Compare original slides with parsed objects, thumbnails, viewer and projection. Include real Impress exports, master backgrounds, nonstandard sizes, grouped shapes, images, font colours and intentionally blank pages. Preserve a faithful visual fallback where available, identify unsupported content and warn before accepting a visibly incomplete deck. Avoid making separate office software a silent prerequisite.

### 69 · Conversion loses objects and can leave editing locked — Direction agreed, cause under investigation, P0

[Conversion](../src/renderer/src/documents/slideDeckDocumentConvert.ts#L29) merges text, retains a single visual as background, removes the element array and writes to the existing deck ID. [Media conversion](../src/renderer/src/components/workspace/MediaBrowser.tsx#L844) omits the session ID. [Editor conversion](../src/renderer/src/components/workspace/SlideDeckDocumentPanel.tsx#L144) supplies it, allowing [save](../src/renderer/src/documents/slideDeckDocumentSave.ts#L63) to refresh the open session's mode. A stale read-only tab is plausible. Also distinguish the text editing defects in 48.

A meticulously designed slide can already contain text, imagery and decorative layers. Placing extracted text over a rendered copy can duplicate lettering and clash with the original typography. Keep the VersAI editor intentionally simple. Reserve “native” for internal implementation details. The operator agreed on two user-facing choices.

- **Present as designed** is the default. Preserve the original and its visual composition. Identify rendering limitations before presenting and keep embedded lettering intact. Never automatically overlay extracted text.
- **Create editable copy** is optional. Offer it when meaningful objects can be reconstructed independently. Preview the result and identify unsupported or fixed elements before committing. If only a flattened page is available, explain why editing the existing design is unavailable. A background with new text added does not qualify as a converted editable slide.

Test a decorated deck alongside a simple text deck from both entry points with an open and closed tab. Compare the original with preview and projection, including fonts, overlapping layers and duplicate text. Edit, save and reopen the reconstructed copy. Verify the source remains intact and a failed conversion leaves it usable.

### 70 · Assign slide categories — Proposed, P2

[Fixed filters](../src/renderer/src/components/workspace/MediaBrowser.tsx#L1481) include General, Sermon, Announcement, Notice and Timer. [Filtering](../src/renderer/src/utils/filterSlideDecks.ts) treats missing values as General. No corresponding assignment control found. Keep fixed categories initially. Add Set category to deck actions and creation/import details, including multi-select. Test reassignment, filtering, search, cloning, import and persistence. All is a filter only.

### 71 · Decide whether to support custom categories — Defer, P2

The operator accepts fixed categories. Start by measuring whether category assignment in 70 resolves organisation needs. Check whether volunteers can distinguish Notice from Announcement before adding a category-management workflow. Revisit if common deck types still lack a useful home.

### 72 · Windowed outputs on a shared laptop display — Investigate, P1

Operator observed that assigning the laptop display prevented opening another windowed output. [Window management](../src/main/windowManager.ts#L259) already has separate Audience, Stage route and Stream windows. [Configuration](../src/renderer/src/components/workspace/OutputConfigModal.tsx#L153) uses an unset display for both This screen (windowed) and Not Assigned depending on role. A universal one-window limit is unproven.

Offer explicit Off, Windowed and Fullscreen choices where supported. Allow independent windows on the same desktop, one per output, retaining Stream capture dimensions and transparency. Avoid moving a deliberately windowed output on connection. Test laptop alone, extended and mirrored displays, all start orders, disconnect/reconnect, minimising and closing one window while others run. Check that a window hidden behind fullscreen is distinguishable from a failed start.

### 73 · Reassign an inactive output's display — Proposed, P1

[Conflict detection](../src/renderer/src/components/settings/sections/OutputsSection.tsx#L288) checks saved display IDs regardless of running state. Retaining routes between services is useful. Offer Move display from… when the previous owner is stopped. Update both assignments together and show the previous output's new state. Protect active fullscreen displays from silent takeover. Verify cancellation, stage routes, failed updates, restart and re-enabling the former owner.

### 74 · Recent omits presentations — Proposed, P2

[Recent](../src/renderer/src/components/workspace/MediaBrowser.tsx#L1818) displays recentUploads while [Slides](../src/renderer/src/components/workspace/MediaBrowser.tsx#L1514) has separate recent deck usage. Distinguish Recently used from Recently added, or rename a deliberately narrow uploads view. Prefer a combined Recent view across media types and decks, ordered by meaningful activity. Check new, imported, opened, used and deleted decks, audio, images and video, including restart and duplicates.

### 75 · Show transcript loses previous placement — Proposed, P1

[Show transcript](../src/renderer/src/App.tsx#L2935) invokes the normal panel reveal action. [Existing panels](../src/renderer/src/workspace/workspacePanelActions.ts#L512) regain focus, while closed ones are recreated from the default region. Remember dock group, neighbouring panel, order, size and floating bounds per workspace. Fall back to a visible default when the old location is gone. Test moving Transcript, opening Suggestions, closing Transcript and reopening via Suggestions, rail and menu. Include layout reset and removed displays.

### 76 · Copy passage confirmation — Proposed, P2

[Copy passage](../src/renderer/src/components/workspace/ScriptureViewer.tsx#L630) catches failure without local success feedback. Reuse the Service Review copy pattern and visual treatment. Show a temporary checkmark and Copied only after clipboard success, announce it accessibly and avoid layout movement. Test repeated clicks, denied access, copied reference and translation, long selections and narrow panels.

### 77 · Apply motion backgrounds directly after the designer ships — Operator direction, P2

Preserve the current one-click background workflow when [VRS-382 Motion Background Designer](tickets/vrs-382.md) ships. Apply existing WebGL graphics behind current content on the chosen target. Open the designer only through New, Edit or Duplicate to edit. Check built-ins and saved designs, keyboard access, foreground preservation and isolation of other outputs. Follow item 60 for targeting.

## Batch 5 · 2 January 2027

### 78 · Startup workspace accessible before plan-selector modal — Proposed, P1

Operator observes that on launch the main workspace sometimes becomes visible and interactive before the startup plan-selection modal (Browse / Recent plans / New plan) appears, allowing actions in the workspace prior to choosing or creating a plan. Gate workspace interaction and initial focus until the startup plan decision resolves (showing a clean loading/splash shell if plan discovery is still in flight), while preserving any direct file-open launch argument and keeping emergency/quit controls responsive. Verify cold launch on both empty and populated recent-plan profiles with simulated slow disk/recent-list lookup.

### 79 · Dockview tab styling and panel header breathing room — Proposed, P2

Operator dislikes the current Dockview tab indicator (a rounded bottom-edge underline) and notes that panel header controls look squashed — some icon buttons touch the top edge while leaving extra space below. Reference the Dockview demo's pill-tab style as inspiration (since the app already uses Dockview): give tabs and header controls consistent vertical padding and centering, visually separate inactive tabs from the header background, and distinguish the active tab with a clear filled surface (theme/accent or subtle neutral elevation) instead of a curved bottom outline. Check multiple tabs, single tab, narrow/compact dock groups, light and dark themes, focus rings, close/overflow icons, and drag handles.

### 80 · Service duration vs audio player duration mismatch — Investigate, P2

Operator observed across multiple recorded services that the archive's wall-clock service duration does not match the audio player's recording length (e.g., 26 Dec test service shows 9:06–10:00 p.m. / 54 min in the archive vs 45 min in the audio player; another shows 3:32–4:37 p.m. / 1h 5m vs 1h 3m in the player). Investigate whether the gap comes from recording start/stop offsets relative to Start/End Service, dropped PCM frames during capture, or audio clock/sample-rate drift. Display service duration and recording duration distinctly when they legitimately differ, and fix any dropped-frame capture loss.

## Next review

Append each new batch here with IDs starting at 81. Reconcile overlaps with earlier entries and update the decision history and provisional order. Keep the complete earlier records available throughout the review.
