# VerseAI Implementation Plan — Revision 1 (Additions)

This document contains only the changes and additions to the original implementation plan.

---

# 1. Live Transcript Becomes a First-Class Feature

## Decision

The live transcription should be visible in the operator UI.

It is not merely an implementation detail—it is a core feature that:

- gives confidence that the microphone and AI are functioning correctly;
- explains why particular scripture suggestions were produced;
- provides a foundation for future features including:
  - lyric following;
  - live captions;
  - searchable sermon archives;
  - AI sermon summaries;
  - multilingual translation;
  - post-service analytics.

The transcript should be optional in the UI but always available internally.

---

# 2. Transcript and Suggestions Become Independent Streams

The architecture should no longer consider suggestions to be the only AI output.

Instead the application exposes two independent event streams.

```text
TranscriptEvent

SuggestionEvent
```

These represent different application state.

The transcript explains **what was heard**.

Suggestions represent **what VerseAI believes is relevant**.

They must remain independent.

---

# 3. Updated Live Pipeline

```text
Microphone
     │
     ▼
Transcription Provider
     │
     ▼
Transcript Normalizer
     │
     ▼
Transcript Stabilizer
     ├──────────────► UI Transcript
     │
     ▼
Retrieval Engine
     │
     ▼
Suggestion Ranker
     │
     ▼
Suggestion UI
```

The retrieval engine should consume the exact same normalized transcript shown to the user.

This guarantees:

- easier debugging;
- user trust;
- deterministic behaviour.

---

# 4. Remote Architecture

The remote implementation should mirror the local architecture.

The server receives streamed microphone audio.

It independently produces:

- transcript events;
- suggestion events.

The Electron client consumes both.

One transport (e.g. a WebSocket) is sufficient.

Logical streams remain separate.

```text
Client

audio.chunk
configure
stop

↓

Server

TranscriptEvents
SuggestionEvents
StatusEvents
ErrorEvents
```

The UI should not care whether these originate locally or remotely.

---

# 5. New Core Protocol Types

The protocol now includes:

```ts
TranscriptEvent

SuggestionEvent
```

rather than suggestion events alone.

These become stable protocol contracts used by both:

- LocalSuggestionProvider
- RemoteSuggestionProvider

---

# 6. Provider Normalization Layer

Different transcription providers expose different APIs.

Create an adapter layer.

```text
OpenAI

AWS Transcribe

Whisper

Custom VerseAI model

↓

TranscriptNormalizer

↓

TranscriptEvent
```

The rest of VerseAI never consumes provider-specific events.

---

# 7. Transcription Context

Introduce a provider-independent concept of transcription context.

```ts
interface TranscriptionContext {
  language?: string

  prompt?: string

  vocabulary?: string[]

  phrases?: string[]

  previousTranscript?: string
}
```

Every transcription backend receives the same high-level context.

Each provider uses whichever fields it supports.

Examples:

Transformers.js / Whisper

- prompt
- previous transcript

AWS

- custom vocabulary
- custom language model

Future VerseAI model

- arbitrary implementation

---

# 8. Dynamic Context Updates

Context should not be static.

The transcription engine should support updates while running.

```ts
updateContext(
    context: TranscriptionContext
)
```

Possible updates:

Initial session

↓

General Christian vocabulary

↓

Speaker begins sermon

↓

Bible-specific vocabulary

↓

Song starts

↓

Current song lyrics

↓

Current Bible book

↓

Current presentation

---

# 9. Context Hierarchy

Rather than one enormous prompt, maintain layered context.

```text
GLOBAL

Christian terminology

↓

SESSION

Church names
Pastor names
Recurring ministries

↓

MODE

Bible
Lyrics
Announcements

↓

CURRENT

Current song

Current presentation

Current Bible book

↓

RECENT

Stable transcript context
```

Higher-priority layers may override lower ones.

---

# 10. Current Lyrics as STT Context

When lyric-following is enabled:

Current lyrics should become transcription context.

This should substantially improve recognition compared to unconstrained speech recognition.

The STT engine is no longer solving:

"what was sung?"

Instead it is solving:

"where are we within this known lyric set?"

---

# 11. Bible Vocabulary Context

When scripture mode is active:

Context should include:

- Bible book names
- common abbreviations
- difficult proper nouns
- church-specific terminology

Examples:

- Nebuchadnezzar
- Melchizedek
- Zerubbabel
- Thessalonians
- Habakkuk
- Gethsemane

This should reduce transcription errors without embedding the entire Bible into the transcription prompt.

---

# 12. Separation of Responsibilities

The architecture should clearly distinguish:

Transcription

↓

Produce the correct words.

Reference parser

↓

Recognize explicit scripture references.

Semantic retrieval

↓

Determine which scripture best matches the spoken content.

The STT system should never be responsible for scripture retrieval.

---

# 13. Updated Transcription Interface

```ts
interface TranscriptionEngine {

    load(...)

    unload(...)

    start(...)

    stop(...)

    updateContext(...)

}
```

This interface should remain stable regardless of whether the backend is:

- Transformers.js
- whisper.cpp
- AWS Transcribe
- OpenAI
- VerseAI Server

---

# 14. Updated Internal Event Flow

```text
Audio

↓

TranscriptEvent

↓

Transcript Stabilizer

↓

UI Transcript

↓

Retrieval Engine

↓

SuggestionEvent

↓

Suggestion State Manager

↓

Suggestion UI
```

Transcript processing and suggestion processing should remain loosely coupled.

---

# 15. Future Benefits

These additions immediately enable future features without architectural changes:

✓ Dynamic lyric following

✓ Live captions

✓ Search selected transcript

✓ AI sermon summaries

✓ Searchable sermon archives

✓ Translation

✓ Church-specific transcription optimisation

✓ Fine-tuned VerseAI transcription models

✓ Remote transcription providers

✓ Hybrid local/remote configurations

The transcript is therefore promoted from an implementation detail to one of the core domain objects within VerseAI.
