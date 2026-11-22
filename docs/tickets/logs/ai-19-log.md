# AI-19 Implementation Log

## Design Review

### 1. Blast Radius
- `src/main/transcription/hotwords.ts`: `buildHotwordsContent` and scoring constants (`DISTINCTIVE_BOOK_SCORE`, `HOMOGRAPH_BOOK_SCORE`, `HOMOGRAPH_BIGRAM_SCORE`, `SCRIPTURE_CUE_SCORE`). Callers: `src/main/transcription/sherpaZipformerEngine.ts` (`updateContext`, `rebuildRecognizer`).
- `src/main/transcription/sherpaZipformerEngine.ts`: `hotwordsScore` (`1.3` -> `1.6`), `rule3MinUtteranceLength` (`20` -> `9`), `segmentDurationMs` passed into `reconcileDualPassText`, and `stripNonSpeechTags` applied in `emit()` for both `partial` and `final` hypotheses.
- `src/main/transcription/nonWordGuard.ts`: Export shared `stripNonSpeechTags(text: string): string` and invoke it inside `cleanDisplayTranscriptWords`. Callers: `sherpaZipformerEngine.ts`, `whisperSecondPassFinalizer.ts`, `moonshineTransformersEngine.ts`.
- `src/main/transcription/whisperSecondPassFinalizer.ts`: Replace local `NON_SPEECH_TAG_RE` with `stripNonSpeechTags` from `nonWordGuard.ts`; extend `reconcileDualPassText` with optional `options?: { durationMs?: number }` for reference-aware splicing on utterances `>= 3500 ms`.
- `src/main/transcription/moonshineTransformersEngine.ts`: Apply `stripNonSpeechTags` to decoded window text in `decodeWindow()`.
- `src/shared/referenceParser.ts`: Extract `TRAILING_REF_LOOKAHEAD` and expand `PHONETIC_BOOK_ALIASES` for accented/Whisper book mishearings.

### 2. Duplication Check
- `NON_SPEECH_TAG_RE` in `whisperSecondPassFinalizer.ts` would otherwise be duplicated in `nonWordGuard.ts`, `sherpaZipformerEngine.ts`, and `moonshineTransformersEngine.ts`. Extracting a single `stripNonSpeechTags` helper in `nonWordGuard.ts` eliminates duplication across Pass 1, Pass 2, and Moonshine.
- `PHONETIC_BOOK_ALIASES` in `referenceParser.ts` previously repeated the trailing chapter/verse lookahead pattern; extracting a shared `TRAILING_REF_LOOKAHEAD` pattern keeps all guarded aliases uniform.

### 3. Interface Proposal
- `src/main/transcription/nonWordGuard.ts`:
  - `export function stripNonSpeechTags(text: string): string`
- `src/main/transcription/whisperSecondPassFinalizer.ts`:
  - `export function reconcileDualPassText(pass1Text: string, secondPassText: string, protectedTerms: ReadonlySet<string>, options?: { durationMs?: number }): { text: string; fromSecondPass: boolean }`
- `src/main/transcription/hotwords.ts`:
  - Two-tier scoring in `buildHotwordsContent`: `DISTINCTIVE_BOOK_SCORE = 3.0`, `HOMOGRAPH_BOOK_SCORE = 1.5`, homograph disambiguation bigrams (`<BOOK> CHAPTER :2.8`, `BOOK OF <BOOK> :2.8`), and `CHAPTER :2.2` / `VERSE :2.2`.

### 4. Edge Cases & Failure Modes
- Unclosed non-speech tags at chunk/endpoint boundaries (`"(blank audio"`, `"(BLA"`, `"("`, `"[MUS"`, `"*mus"`, orphan `)` / `]`) must strip cleanly without leaving stray whitespace or breaking surrounding punctuation.
- Homograph single-word books (`Acts`, `Job`, `Mark`, `Ruth`, `John`, `James`, `Luke`, `Numbers`, `Judges`, `Kings`, `Peter`, `Song`) stay at `:1.5` so everyday English is not pulled, while multi-word numbered books (`1 Kings`, `1 John`, `Song of Solomon`) stay at `:3.0`.
- Long-utterance splicing (`durationMs >= 3500 ms`) must preserve Whisper's surrounding paragraph prose even if Pass 1 and Pass 2 diverge slightly around the book name, and must not corrupt Pass 2 if no safe anchor match exists.
- Phonetic book aliases in `referenceParser.ts` must require trailing chapter/verse lookahead so ordinary phrases (`"have a cook"`, `"romance"`) are never rewritten without numbers.

### 5. Test Plan
- `tests/unit/transcription/hotwords.test.ts`: Verify `:3.0` distinctive books, `:1.5` homographs, `:2.8` scripture bigrams, `:2.2` `CHAPTER`/`VERSE`, and multi-word numbered books.
- `tests/unit/transcription/nonWordGuard.test.ts`: Verify `stripNonSpeechTags` and `cleanDisplayTranscriptWords` strip closed & unclosed `(blank audio)`, `(buzzing)`, `(birds chirping)`, `(BLA`, `(`, `[MUSIC]`, `*music*`, `♪`.
- `tests/unit/transcription/whisperSecondPassFinalizer.test.ts`: Verify unclosed tag stripping in `transcribe()`, short-utterance (`< 3500 ms`) Pass 1 fallback, and long-utterance (`>= 3500 ms`) Pass 2 paragraph preservation with Pass 1 book splicing.
- `tests/unit/transcription/sherpaZipformerEngine.test.ts`: Verify `hotwordsScore: 1.6`, `rule3MinUtteranceLength: 9`, and stripped partials/finals.
- `tests/unit/transcription/moonshineTransformersEngine.test.ts`: Verify `decodeWindow` strips closed & unclosed non-speech tags.
- `tests/unit/shared/referenceParser.test.ts`: Verify expanded phonetic book aliases match with trailing chapter/verse numbers and do not trigger on bare prose.

## Implementation Review

- **Reviewer:** Fresh independent `self` subagent (`34b9a059-f910-4d68-a9e1-8e1804158d2a`)
- **Overall Verdict:** `PASS` (UX: PASS, Correctness: PASS, Edge cases: PASS, Performance: PASS, Testing: PASS, Architecture: PASS, Consistency: PASS)
- **Verification Evidence:**
  - `npm run typecheck` passed (0 errors).
  - `npm run lint` passed (0 errors, 1 pre-existing warning in `src/renderer/src/App.tsx:928`).
  - `npx jest --runInBand tests/unit/transcription/hotwords.test.ts tests/unit/transcription/nonWordGuard.test.ts tests/unit/transcription/whisperSecondPassFinalizer.test.ts tests/unit/transcription/sherpaZipformerEngine.test.ts tests/unit/transcription/moonshineTransformersEngine.test.ts tests/unit/spokenReferenceExtraction.test.ts`: 6/6 suites, 25/25 tests passed.

## Completion Summary

- **Two-Tier Hotword Scoring & Scripture Bigrams (`src/main/transcription/hotwords.ts`, `src/main/transcription/sherpaZipformerEngine.ts`):**
  - Distinctive Bible books boosted at `:3.0`, 12 single-word homograph books (`Acts`, `Job`, `Numbers`, `Mark`, `Ruth`, `Judges`, `Kings`, `John`, `James`, `Peter`, `Luke`, `Song`) boosted at `:1.5` alongside `<BOOK> CHAPTER :2.8` / `BOOK OF <BOOK> :2.8` bigrams and `CHAPTER :2.2` / `VERSE :2.2` cues.
  - Raised `hotwordsScore` from `1.3` to `1.6` and lowered `rule3MinUtteranceLength` from `20` to `9` in `SherpaZipformerEngine`.
- **Reference-Aware Dual-Pass Splicing (`src/main/transcription/whisperSecondPassFinalizer.ts`, `src/main/transcription/sherpaZipformerEngine.ts`):**
  - Short utterances (`< 3500 ms`) keep Pass 1 when Pass 2 drops a protected Bible book or context term; longer utterances (`>= 3500 ms`) keep Whisper's paragraph prose and splice Pass 1's protected term into Pass 2 in place via surrounding anchor matching.
- **Closed & Unclosed Non-Speech Tag Stripping (`src/main/transcription/nonWordGuard.ts`, `whisperSecondPassFinalizer.ts`, `sherpaZipformerEngine.ts`, `moonshineTransformersEngine.ts`):**
  - Added shared `stripNonSpeechTags` helper stripping closed and unclosed `(...)`, `[...]`, `*...*`, `♪`/`♫`, `blank audio`, and orphan brackets/parens across Pass 1 partials/finals, Pass 2 Whisper, and Moonshine.
- **Expanded Accented Phonetic Book Aliases (`src/shared/referenceParser.ts`):**
  - Extracted `guardedBookAlias` with `TRAILING_REF_LOOKAHEAD` and expanded `PHONETIC_BOOK_ALIASES` for accented/Whisper book mishearings (`have a cook`, `fill up beans`, `fill lemon`, `if he shuns`, `leave it to us`, `do the ron omy`, etc.).
- **Notes / Issues Resolved:**
  - Initial test run of `spokenReferenceExtraction.test.ts` failed on `fill up beans 4 13` because the test file's local `BOOKS` fixture omitted `philippians`; added `philippians` to `BOOKS` and re-ran cleanly.
