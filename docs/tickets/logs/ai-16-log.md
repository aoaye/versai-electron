# AI-16 — Fix Spoken Reference Punctuation & Provisional Triggers, Embed Suggestion Pills in Live Transcript

## Design Review

**Date:** 2026-11-22  
**Verdict:** Proceed

### Blast radius

| Area                                                    | Files                                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spoken Punctuation Handling                             | `src/shared/spokenNumbers.ts`, `src/shared/scriptureReference.ts` (strip trailing `.`, `?`, `!` from typed/spoken reference numbers)                          |
| Provisional Reference Trigger                           | `src/shared/liveSuggestions/utteranceAssembler.ts`                                                                                                            |
| Live Transcript 8-Line Fading Window & Suggestion Pills | `src/renderer/src/components/workspace/liveTranscriptText.ts`, `src/renderer/src/components/workspace/LiveTranscriptPanel.tsx`, `src/renderer/src/App.tsx`    |
| Tests                                                   | `tests/unit/spokenReferenceExtraction.test.ts`, `tests/unit/liveSuggestions/utteranceAssembler.test.ts`, `tests/unit/components/LiveTranscriptPanel.test.tsx` |

### Duplication check

- Reuse `SuggestionCardStrip` (`src/renderer/src/components/suggestions/SuggestionCardStrip.tsx`) inside `LiveTranscriptPanel.tsx` rather than creating a second suggestion-pill component.
- Reuse `handleAcceptSuggestion` in `src/renderer/src/App.tsx:1008` for both `LiveTranscriptPanel` and `OutputPreviewColumn`.

### Interface proposal

1. **`tokenizeSpokenReference` (`src/shared/spokenNumbers.ts:170-198`):**
   - Strip sentence-ending/clause punctuation (`[.?!]`) or split on `(\s+|[:;,.?!])`, and ignore standalone `.` / `?` / `!` tokens in `tokensToNumberPart` (`src/shared/referenceParser.ts`) so `"Genesis chapter 3 verse 2."` tokenizes `"2"` as `{ kind: 'number', value: 2 }` instead of `{ kind: 'other', raw: '2.' }`.
   - Also strip trailing `[.?!]+$` in `parseTypedReference` (`src/shared/referenceParser.ts`) so `"John 3:16."` parses cleanly.
2. **`UtteranceAssembler.ingest` (`src/shared/liveSuggestions/utteranceAssembler.ts`):**
   - Detect when `provisional` (and `provisional !== this.lastProvisional`) contains a spoken scripture cue (`/\b(?:chapter|verse|ch|vs?)\s+\w+|\b[a-z]+\s+\d+\s*(?::|\s)\s*\d+/i`) and emit a trigger with `reason = 'meaningful_tokens'` once `sinceTrigger >= this.config.throttleMs`, so spoken references trigger while the speaker is still talking.
3. **`LiveTranscriptPanel` & `liveTranscriptText.ts`:**
   - Split long committed sentences into compact display lines capped at `MAX_COMMITTED_LINES = 8` (or `7` when `provisional` is non-empty so total visible lines never exceed 8), and apply a top-fade opacity progression (`opacity-45`, `opacity-70`) to the oldest 2 lines when the window is full.
   - Add optional `onAcceptSuggestion?: (card: HydratedSuggestion) => void` to `LiveTranscriptPanelProps`, passed from `App.tsx:2359`, and render `<SuggestionCardStrip onAccept={onAcceptSuggestion} />` directly beneath the transcript body in `LiveTranscriptPanel.tsx`.

### Edge cases & failure modes

- **Mid-reference period (e.g. `"Gen. 3:2"` or `"Genesis 3.2"`):** Only strip trailing `[.?!]+$` on tokens or ignore `.?!` punctuation tokens after a number in `tokensToNumberPart` so book abbreviations and ranges remain intact.
- **`LiveTranscriptPanel` mounted in tests without `onAcceptSuggestion`:** Default `onAcceptSuggestion` to `useLiveSuggestionStore.getState().acceptCard` or a safe no-op fallback so existing `LiveTranscriptPanel` unit tests pass unmodified.

### Test plan

- Test `"Genesis chapter 3 verse 2."`, `"John 3:16."`, and `"1 Thessalonians five verse two?"` in `spokenReferenceExtraction.test.ts`.
- Test immediate provisional reference trigger in `utteranceAssembler.test.ts`.
- Test 8-line cap, top-line fade classes, and embedded `SuggestionCardStrip` rendering in `LiveTranscriptPanel.test.tsx`.
- Run `npm run typecheck`, `npm run lint`, and targeted Jest suites in `..\versai-electron-ai`.


## Implementation Review

### Iteration 1 (`e39c8ee9-3d46-443e-8e68-f8f7ee29791f`)
- **Overall Verdict:** `PASS`
- **Quality Gates Verified:**
  - `npm run typecheck`: PASS (0 errors).
  - `npm run lint`: PASS (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:903`).
  - `npx jest tests/unit/spokenReferenceExtraction.test.ts tests/unit/components/LiveTranscriptPanel.test.tsx tests/unit/components/liveTranscriptText.test.ts tests/unit/shared/referenceParser.test.ts --no-coverage`: PASS (4 suites, 42/42 tests passed).
- **Dimension Verdicts:** UX `PASS`, Correctness `PASS`, Edge cases `PASS`, Performance `PASS`, Testing `PASS`, Architecture `PASS`, Consistency `PASS`.

## Completion Summary

- **Spoken & Typed Punctuation Normalization (`src/shared/spokenNumbers.ts`, `src/shared/referenceParser.ts`):** Updated `tokenizeSpokenReference` to split on `[:;,?!]|\.(?=\s|$)`, stripped trailing punctuation from book-name candidates in `extractSpokenBook`, ignored `.`, `?`, `!` (and pre-colon `,`) tokens in `tokensToNumberPart`, and stripped trailing `[.?!]+$` in `parseTypedReference` so punctuated utterances (`"Genesis chapter 3 verse 2."`, `"John 3:16."`, `"first the salonians, five verse two."`) resolve cleanly.
- **Immediate Provisional Reference Trigger (`src/shared/liveSuggestions/utteranceAssembler.ts`):** Added `PROVISIONAL_REFERENCE_CUE_RE` so `UtteranceAssembler.ingest` fires a `meaningful_tokens` trigger as soon as `provisionalTail` contains a spoken reference cue (`chapter`/`verse` or book + numbers) without waiting for speech to end.
- **8-Line Fading Window & Inline Suggestion Pills (`src/renderer/src/components/workspace/liveTranscriptText.ts`, `LiveTranscriptPanel.tsx`, `App.tsx`):** Wrapped long sentences into compact visual lines capped at 8 (`7` committed + `1` provisional when speaking), faded the top 2 oldest lines (`opacity-45`, `opacity-70`), and mounted `SuggestionCardStrip` directly inside `LiveTranscriptPanel.tsx` wired to `handleAcceptSuggestion`.
- **Tests:** Extended `tests/unit/spokenReferenceExtraction.test.ts` and `tests/unit/components/LiveTranscriptPanel.test.tsx`.
