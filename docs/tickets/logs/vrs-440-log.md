# VRS-440

## Design Review

Independent review approved one close decision for TitleBar, File Exit, native close and application quit. Reproduced on main via Playwright in a disposable Linux profile. Adding Amazing Grace and clicking Close emitted will-prevent-unload with no visible dialog. App.tsx 281–355, 1717–1753 and 2325 supply dirty documents, plan save and temporary work. Retain the void save wrapper for shortcuts, menu, banner and title bar. Use the existing editor adapters and dialog without finalizing any discarded documents before approval. Protect a pending document prompt. Guard the operator close in windowManager.ts 129–139, defer app quit until approval, and move shutdown from before-quit to will-quit in index.ts 246–281. Handle startup, duplicate requests, stale responses, renderer loss and update restart. Restrict typed responses to the active operator main frame via preload and window handlers. Test coordinator, canceled saves, document handling and real desktop close, cancellation with outputs, quit and save to disk. Require two fresh reviews including IPC security, full checks and green CI.

## Implementation review 1 — CHANGES_REQUIRED

Two independent reviewers including IPC security reviewed 405d33ff. Both found that concurrent editor saves could create duplicate entries and mark newer edits saved. Session commands could also read dirty state before the saved revision committed. The UX review identified recovery of intentionally discarded work after macOS window close. Typecheck and lint passed with four existing warnings, 3,647 unit tests passed with one skip and 54 Linux X11 desktop workflows passed.

Serialize editor saves, block duplicate shortcuts, save the specific song and deck revisions, and refresh session state after commit. Propagate failed song saves. Finish recovery writes in order on operator close, including when the app stays open. Cover a delayed real editor, recovery after reopen and document-only exit with persistence. Native macOS remains unverified.

## Implementation review 2 — CHANGES_REQUIRED

Two fresh reviewers found that making the whole editor inert during a save could send subsequent keystrokes to the live workspace. Changing the editor key on first save also dropped edits made during adoption of the song ID. Typecheck and lint passed with four existing warnings. The build, 69 focused tests, 3 Linux desktop tests and 3,649 unit tests passed with one skip.

Keep the same editor through first save, skip the redundant reload of its own saved song, retain focus and use the persisted revision as the dirty baseline. A delayed write through the real document panel and a desktop Ctrl+S followed by Space and more typing exercise this transition.

## Implementation review 3 — CHANGES_REQUIRED

Security review passed. UX review reproduced Space sending the preview live while the native file chooser was pending and after cancellation, when disabling the save button moved focus to the window body. The build, typecheck, lint (four existing warnings), 3,650 unit tests with one skip and all 56 Linux desktop workflows passed before adding this regression case. Both reviewers also identified a separate second-save conflict in the deck editor. Follow up independently.

The operator authorized additional independent rounds for this queue until all gates pass. Keep focus on the saving or error message and guard global shortcuts for the whole decision, including loss of focus and dismissal. Retain blackout, freeze and logo. Hold the save picker in Electron, cancel it and check Live before and after Space.

## Implementation review 4 — CHANGES_REQUIRED

Both independent reviewers reproduced native Ctrl+O replacing a temporary plan while the exit dialog was open. The keyboard handler alone could not intercept Electron menu accelerators. Typecheck and lint passed with four existing warnings. The build, 95 focused tests, 3,651 unit tests with one skip and four Linux desktop exit workflows passed.

Gate menu actions at their shared command handler during both unsaved decisions. Ignore stale native chooser and project read results. A regression invokes the installed Electron Open Plan command with a pending picker and again during close, then verifies Cancel retains the agenda.

## Implementation review 5 — CHANGES_REQUIRED

Security review passed. UX review reproduced a delayed Create Plan replacing the agenda after Cancel, and a pointer save losing editor focus. The build, 96 focused tests, 3,651 unit tests with one skip and five X11 workflows passed. Typecheck and lint passed with four existing warnings.

Invalidate delayed plan creation, startup, template, portable service and checkpoint restore results across close decisions. Preserve created plan metadata in Recents and retain editor focus during pointer saves. Added Linux desktop regressions for both reported scenarios.

## Implementation review 6 — PASS

Independent UX and IPC security reviewers passed all seven dimensions at 50ef5132. The production build and typecheck passed. Lint exited zero with four unrelated formatting warnings. Serial Jest passed 3,651 tests with one skip. All 96 focused tests and ten Linux X11 exit and plan-history workflows passed. Native macOS, Windows, physical output devices and packaged update restart are unverified.

## Completion summary

Window close and application quit use a single operator decision. Save writes edited documents before the current plan. Cancel keeps work and output windows open. Discard requires an explicit choice. Repeated requests, invalid replies, stale project results and keyboard shortcuts cannot bypass the decision in the tested scenarios. Live service teardown now waits for confirmed quit. Exit tests use disposable profiles and real Electron windows with controlled native picker responses.
