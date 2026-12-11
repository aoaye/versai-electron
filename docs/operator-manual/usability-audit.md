# Operator task audit

Test both a 1440 × 800 operator window and a 1024 × 800 operator window with the Default / Live Operation layout. Start with a library, an open service plan, Preview/Live mode and an unchanged audience slide. Reset that state between independent human trials. Use the same song, file, and starting panel for both widths.

| Task given to the operator | Success condition | Finding and change |
| --- | --- | --- |
| Write a new song from supplied words. | Title and lyrics saved, song available in the Library. | Previously the workspace opened on Slides and New Song was under Style. The Songs library now has a labeled New Song button and File has a permanent entry. |
| Bring an existing song file into this plan’s library. | File imported, result visible for preview, audience unchanged. | Import Song shared the hidden Style route. The Library and File now expose it by name. The review dialog can still be canceled. |
| Put an existing library song into the running order. | One Agenda item added, no duplicate library song. | The plus beside Songs depended on a selection and said Add to Flow. The header now says Add to Agenda at both widths, matching the row menu. |
| Check a song before putting it on screen. | Selected slide visible in Preview, live content unchanged. | A library click previews. An Agenda or slide double-click can take content live. The workflow documents the distinction and directs operators to Output Preview. |
| Find the Library after someone hid it. | Library restored, other panels and live content preserved. | Workspace lists hidden panels. Help can now reveal the Library without resetting the whole layout. |

## Assisted and unassisted trials

Recruit operators who have not seen these changes. Provide the task in their own working language without naming the target control. Record the first intentional click, time to completion, clicks, completion or abandonment, help use, and every audience-content transition. A correct first click starts a valid path, including File, the corresponding Library control, or Workspace for recovery. Record Help as assisted. Report the count and denominator for each task and width. Repeat with counterbalanced task order and layout order so learning the path does not favor the second width.

For preparation and recovery, any audience change fails the trial. For live operation, test with a rehearsal output. Ask the operator first to preview, then explicitly to take the slide live. A transition before that instruction is accidental. Include at least one frozen-output trial and one Direct Live trial in facilitated testing, and record mode along with the result.

## Automated walkthrough

The Electron walkthrough in `tests/e2e/operator-help.test.ts` measures scripted time, control clicks, and changes to Live monitor text throughout the preparation tasks. Search text and fixture contents are supplied programmatically. Its timings include automation and rendering waits. Its first clicks follow the script. Human first-click success, time spent deciding, file-picker interaction, accidental actions by operators, and rehearsal experience in Direct Live and frozen modes require facilitated trials.

The walkthrough exposed an additional live-output defect. Pressing Escape to dismiss File could also invoke Clear, the default global Escape shortcut. The shortcut handler now respects consumed events and the originating menu even after focus returns to its trigger. The walkthrough dismisses File during preparation and watches for changes to the Live monitor text until the explicit Go Live step.

### Recorded scripted run

One run per renderer viewport on the Linux development machine, in Preview/Live mode. Elapsed time is from the start of the scripted task to the verified result and includes text entry by the driver. Times exclude launching VersAI.

| Task | Scripted first control | Control clicks at both widths | 1440 px | 1024 px |
| --- | --- | ---: | ---: | ---: |
| Create and save from help | Help | 7 | 1269 ms | 1304 ms |
| Import from help (file picker supplies fixture) | Help | 5 | 854 ms | 935 ms |
| Preview an existing song | Song title | 1 | 86 ms | 97 ms |
| Add selection to Agenda | Add to Agenda | 1 | 98 ms | 137 ms |
| Recover hidden Library | Help | 4 | 757 ms | 776 ms |
| Take the preview live | Go Live | 1 | 149 ms | 99 ms |

Both viewports had zero unexpected text changes in the Live monitor during preparation and recovery. Each showed the prepared lyric after Go Live. No human trials have been run.
