# VRS-426

## Design Review

Independent review required a split. The Media Browser header moved to VRS-438 and navigation/help spacing to VRS-439 before implementation. App.tsx 2677–2698 supplies the transcript and separate scripture panel, both using SuggestionCardStrip. Reuse recentCommittedLines and the slim event. Add applySlimTranscriptHeight in workspacePanelActions using shared group constraints to address the 120px minimum versus 88px requested. Respect hidden and collapsed states, tab changes and restoration. Filter pinned-first history before limiting display to ten. Keep the 12+3 backing list, keyboard safety and accessible shown status. Test sizing, auto modes, history and recall in unit tests and actual ticker geometry and detach in Electron at both sizes.

The desktop round trip initially restored 145px of the prior 185px. Capture the stack height before inserting suggestions. Dockview also subtracts a sash gutter on resize, so compensate once for the measured difference. The regression switches tabs and collapses/reopens Transcript before redocking. A simulated speaker memory event exercises real Recent controls with a fixture microphone.
