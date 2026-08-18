# VersAI — Live Scripture Suggestions & Semantic Search

## Consolidated Implementation Plan

> **Status:** Working implementation plan. This document consolidates the original Live Scripture Suggestions & Semantic Search plan with all subsequent design updates. Specific algorithms, thresholds, model choices, schemas, and implementation details are expected to evolve through benchmarking and development.

---

# 1. Objective

Build a local-first AI-assisted scripture retrieval system for VersAI that:

- listens to a user-selected microphone or mixer input in real time;
- transcribes speech locally by default;
- exposes the live transcript as a first-class operator-facing feature;
- detects explicit Bible references deterministically;
- semantically and lexically matches speech against indexed Bible translations;
- continuously presents stable scripture suggestions to the operator;
- supports manual natural-language semantic Bible search using the same retrieval infrastructure;
- supports multiple Bible translations and languages;
- supports multiple downloadable transcription and embedding models;
- operates fully offline in local mode;
- can later use remote transcription and retrieval without changing the operator UI or core domain contracts;
- provides the foundation for related scripture-intelligence features such as passage expansion, quote completion, correction, related verses, and supporting verses.

The first production implementation should prioritize:

1. correctness;
2. responsiveness;
3. suggestion stability;
4. operator trust and control;
5. graceful operation across different hardware classes;
6. maintainable model and index lifecycle;
7. deterministic behavior where deterministic techniques are sufficient;
8. privacy and local-first operation.

A general-purpose LLM is **not required** for the initial feature.

---

# 2. Key Product Decisions

The consolidated design makes the following decisions:

- **Transcript and suggestions are separate first-class streams.**
- **The live transcript is visible but optional in the operator UI.**
- **The exact normalized transcript state driving retrieval should also drive the transcript UI.**
- **Reference parsing, lexical search, and semantic retrieval are complementary retrieval paths.**
- **Manual semantic search reuses the same retrieval engine as live suggestions.**
- **Bible data is canonical-reference-first, not translation-table-first.**
- **Embedding storage and search are abstracted behind a vector-index interface.**
- **SQLite FTS5 handles local lexical retrieval.**
- **A versioned raw sidecar plus exact in-memory typed-array search is the preferred first vector backend;
  `sqlite-vec` remains the measured fallback behind the same interface.**
- **Whisper-family models through `@huggingface/transformers` are the preferred first local transcription stack.**
  - _VRS-134 (2026-08-18):_ Transformers.js Whisper tiny.en **RTF 1.13 fail-rtf** on Intel Ultra 7 155H (JFK). Moonshine tiny **RTF 0.38**, p50 198 ms. whisper.cpp `whisper-server` measured (not skipped). See `docs/tickets/logs/vrs-134-log.md`. VRS-137 should not follow §22.1 blindly.
  - _VRS-134 (2026-08-18, Qwen addendum):_ Official Qwen3-ASR 0.6B (Transformers/PyTorch sidecar) one-shot JFK WER **0** at RTF **0.28**, but **500 ms rolling re-decode RTF 3.10 fail-gate**. Packaged runtime **~4 GiB** (CPU torch venv + hub weights). MLX is a Linux capability-gap. Do not replace Moonshine with Qwen for v1 live ASR. See `docs/tickets/logs/vrs-134-log.md`.
  - _VRS-134 (2026-08-18, product lock):_ **Moonshine tiny (Transformers.js) is the v1 live engine.** whisper.cpp ships in Epic 30 / VRS-149 as a sidecar when default spoken language is not English (multilingual base, 2000 ms, `audio_ctx` 768). UI locale alone does not switch ASR.
- **Embedding models are also initially run through `@huggingface/transformers`.**
- **Users may install multiple model tiers, but only one transcription model and one embedding model need to be active at a time.**
- **The system supports an active model while a newly selected model is indexing.**
- **Speech segmentation is adaptive and does not rely on fixed pause thresholds.**
- **Overlapping retranscription remains supported because later context can correct recent words, but the audio window is bounded.**
- **Suggestion cards have persistent state, hysteresis, minimum dwell time, and a freshness/decay progress bar.**
- **Multi-translation retrieval uses a bounded compatible set rather than searching every installed translation.**
- **The default multi-translation policy should prefer the current display translation plus recently used compatible indexed translations, up to a small configurable limit.**
- **Optional full audio recording may be retained locally with explicit user permission so services can be retranscribed later.**

---

# 3. High-Level Architecture

```text
                                  VersAI

┌───────────────────────────────────────────────────────────────────────┐
│                              Electron UI                              │
│                                                                       │
│ Microphone     Live Transcript     Semantic Search     Suggestions    │
│ selector            │                    │                 ▲           │
└───────┬─────────────┼────────────────────┼─────────────────┼───────────┘
        │             │                    │                 │
        ▼             │                    │                 │
┌───────────────────────────────────────────────────────────────────────┐
│                       Live Scripture Intelligence                      │
│                                                                       │
│ AudioInput                                                            │
│    ↓                                                                  │
│ VoiceActivityDetector                                                 │
│    ↓                                                                  │
│ RollingAudioBuffer                                                    │
│    ↓                                                                  │
│ TranscriptionProvider                                                 │
│    ↓                                                                  │
│ TranscriptNormalizer                                                  │
│    ↓                                                                  │
│ TranscriptStabilizer ───────────────────────► TranscriptEvent stream   │
│    ↓                                                                  │
│ UtteranceAssembler                                                    │
│    ↓                                                                  │
│ QueryGenerator                                                        │
│    ↓                                                                  │
│ RetrievalEngine                                                       │
│   ├── ReferenceParser                                                 │
│   ├── LexicalSearch                                                   │
│   └── SemanticSearch                                                  │
│    ↓                                                                  │
│ CandidateFusion                                                       │
│    ↓                                                                  │
│ PassageRangeExpander                                                  │
│    ↓                                                                  │
│ TemporalRanker                                                        │
│    ↓                                                                  │
│ SuggestionStateManager ─────────────────────► SuggestionEvent stream   │
└───────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌───────────────────────────────────────────────────────────────────────┐
│                               Storage                                 │
│                                                                       │
│ SQLite                                                                │
│   ├── canonical Bible structure                                       │
│   ├── translations and verses                                         │
│   ├── chunks / canonical embedding text                               │
│   ├── FTS5 lexical indexes                                            │
│   ├── vector indexes                                                  │
│   └── model / indexing metadata                                       │
│                                                                       │
│ Model cache                                                           │
│   ├── transcription models                                            │
│   └── embedding models                                                │
│                                                                       │
│ Optional local service recordings                                     │
└───────────────────────────────────────────────────────────────────────┘
```

---

# 4. Core Architectural Principle

Application logic must not directly depend on:

- Whisper;
- Transformers.js;
- a particular SQLite vector extension;
- a specific embedding model;
- a specific transcription provider;
- a specific Bible translation;
- local inference.

Instead define replaceable capability interfaces.

```text
Local mode

Audio
  ↓
LocalTranscriptionProvider
  ↓
TranscriptEvents
  ↓
LocalRetrievalProvider
  ↓
SuggestionEvents


Remote mode

Audio stream
  ↓
VersAI Server
  ↓
TranscriptEvents
+
SuggestionEvents
```

The UI consumes the same domain events regardless of where inference runs.

---

# 5. Bible Data Model

## 5.1 Canonical Bible structure

Bible references should be independent of translation.

```text
canons
------
id
name

books
-----
id
canon_id
canonical_code
ordinal

canonical_verses
----------------
id
book_id
chapter_number
verse_number
```

Example:

```text
canonical_code = JOHN
chapter_number = 3
verse_number = 16
```

A Bible translation maps text onto the canonical reference structure.

---

## 5.2 Bible versions

```text
bible_versions
--------------
id
name
short_name
language_tag
canon_id
source
created_at
import_status
```

Use BCP 47-compatible language tags where possible:

```text
en
en-GB
fr
es
pt-BR
yo
zh-Hans
zh-Hant
```

---

## 5.3 Verse text

```text
verses
------
id
bible_version_id
canonical_verse_id
raw_text
normalized_text
search_text
```

### `raw_text`

The authoritative imported text used for display.

Never destructively rewrite it during indexing.

### `normalized_text`

Unicode-normalized content used for segmentation and embedding.

Possible normalization:

- Unicode normalization;
- whitespace normalization;
- presentation-character normalization;
- careful quote/dash normalization.

Language-specific letters and meaningful diacritics must be preserved.

### `search_text`

A more aggressively normalized representation for lexical retrieval.

---

# 6. Bible Import Pipeline

Bible import should be asynchronous, resumable, and observable.

```text
Import Bible
   ↓
Validate metadata
   ↓
Map books to canonical identities
   ↓
Store raw verses
   ↓
Normalize
   ↓
Segment
   ↓
Generate bounded overlapping representations
   ↓
Deduplicate canonical text
   ↓
Build FTS5 index
   ↓
Generate embeddings using active/required model
   ↓
Build vector index
   ↓
SEMANTIC_READY
   ↓
Optional other model indexes in background
```

Suggested states:

```text
IMPORTING
TEXT_READY
LEXICAL_READY
SEMANTIC_INDEXING
SEMANTIC_READY
ERROR
```

Normal Bible display should become available as soon as text import completes. AI features should become available progressively.

---

# 7. Language-Aware Text Segmentation

Do not implement Bible segmentation as a simple ASCII punctuation regex.

```ts
interface TextSegmenter {
  segment(text: string, languageTag: string): Segment[]
}
```

Use locale-aware sentence segmentation where suitable, for example `Intl.Segmenter`, followed by controlled clause-level segmentation.

The system should support different punctuation conventions and writing systems.

---

# 8. Chunk Generation

Generate several useful representations without combinatorial explosion.

Initial chunk types:

```text
FULL_VERSE
SENTENCE
PHRASE
PHRASE_SPAN
VERSE_SPAN
```

If a verse is represented as phrases:

```text
A
B
C
D
```

generate:

```text
A
B
C
D
A+B
B+C
C+D
FULL VERSE
```

Avoid arbitrary non-contiguous combinations such as:

```text
A+C
A+D
B+D
```

For cross-verse representations, precompute only a tightly bounded set, initially likely adjacent verse pairs:

```text
verse N + verse N+1
```

Do **not** precompute every possible verse range.

---

# 9. Chunk Schema

```text
chunks
------
id
start_verse_id
end_verse_id
chunk_type
start_segment_index
end_segment_index
canonical_text_id
```

Examples:

### Full verse

```text
start_verse_id = John 3:16
end_verse_id   = John 3:16
chunk_type     = FULL_VERSE
start_segment_index = NULL
end_segment_index   = NULL
```

### Phrase

```text
start_verse_id = John 3:16
end_verse_id   = John 3:16
chunk_type     = PHRASE
start_segment_index = 1
end_segment_index   = 1
```

### Adjacent phrase pair

```text
start_verse_id = John 3:16
end_verse_id   = John 3:16
chunk_type     = PHRASE_SPAN
start_segment_index = 1
end_segment_index   = 2
```

### Adjacent verse pair

```text
start_verse_id = John 3:16
end_verse_id   = John 3:17
chunk_type     = VERSE_SPAN
```

Explicit start/end verse IDs are preferred over storing only a start verse plus span length.

---

# 10. Canonical Text Deduplication

Different chunk-generation strategies may produce the same text.

Example:

```text
Sentence:
A+B

Phrase span:
A+B
```

Generate one embedding, not two.

```text
canonical_texts
---------------
id
normalized_text
content_hash
```

Then:

```text
chunks
------
...
canonical_text_id
```

and:

```text
embedding_indexes
-----------------
id
embedding_model_id
pivot_set_id
dimension
data_type / quantization
chunk_profile_version
format_version
artifact_path
raw_checksum
row_count
status

embedding_entries
-----------------
index_id
canonical_text_id
row_offset
```

For the in-memory backend, vector bytes are stored once in a versioned raw sidecar artifact under `userData`,
not as one SQLite BLOB per row. `row_offset` identifies the vector's row in the contiguous matrix. A
`sqlite-vec` backend may own its vector bytes in its virtual table, but it must preserve the same logical
`VectorIndex` identity and canonical-text mapping.

This separates:

```text
WHAT text is embedded
```

from:

```text
WHERE and HOW that text occurs
```

Structural roles remain available through the chunk records without duplicating vector computation.

---

# 11. Embedding Runtime and Model Strategy

## 11.1 Initial inference library

Use:

```text
@huggingface/transformers
```

for the first local embedding implementation.

Keep model/runtime details behind:

```ts
interface EmbeddingEngine {
  load(modelId: string): Promise<void>
  unload(): Promise<void>

  embed(inputs: string[]): Promise<Float32Array[]>
}
```

---

## 11.2 Model registry

```ts
interface EmbeddingModelManifest {
  id: string
  displayName: string

  runtime: string
  source: string

  dimensions: number

  languages: '*' | string[]
  crossLingual: boolean

  tier: 'fast' | 'balanced' | 'accurate'

  approximateSizeBytes?: number
}
```

Candidate models to benchmark include:

```text
all-MiniLM-L6-v2
bge-small-en-v1.5
e5-small-v2
multilingual MiniLM
Nomic Embed family
other compact multilingual retrieval models
```

The final shipped models should be selected using a VersAI-specific benchmark rather than public leaderboards alone.

---

# 12. Model Tiers and User Experience

The normal user-facing choice should be simple:

```text
Fast
Balanced
Accurate
```

Advanced settings may expose the actual underlying model.

The three tiers should balance:

- model download size;
- RAM;
- CPU/GPU requirements;
- indexing time;
- query latency;
- multilingual capability;
- retrieval accuracy.

The same principle applies independently to transcription models.

A future higher-level performance profile may pair transcription and embedding choices automatically:

```text
FAST
fast STT + fast embeddings

BALANCED
balanced STT + balanced embeddings

ACCURATE
stronger STT + stronger embeddings
```

Advanced users may override the individual components.

---

# 13. Active vs Desired Embedding Model

Track:

```text
active_embedding_model
desired_embedding_model
```

When switching:

```text
Balanced ACTIVE
       ↓
User selects Accurate
       ↓
Accurate DESIRED
       ↓
build required Bible indexes in background
       ↓
Balanced remains ACTIVE
       ↓
Accurate READY
       ↓
atomic switch
       ↓
Accurate ACTIVE
```

Vectors produced by different models must never be mixed.

On first setup, the smallest compatible model may temporarily provide semantic search while the selected model becomes ready, if this can be done without an unreasonable automatic download.

---

# 14. Vector Storage and Search

Hide storage/search behind:

```ts
interface VectorIndex {
  index(
    modelId: string,
    entries: VectorEntry[]
  ): Promise<void>;

  search(
    modelId: string,
    query: Float32Array,
    options: VectorSearchOptions
  ): Promise<VectorMatch[]>;

  remove(...): Promise<void>;
}
```

The first backend is:

```text
versioned raw sidecar artifact
+
contiguous row-major embedding matrix
+
in-memory exact similarity
```

SQLite stores only index metadata and the `canonical_text_id` → matrix `row_offset` mapping for this backend.
The artifact header records magic, format version, data type, dimension, row count, and quantization metadata;
the full model/pivot/dimension/data-type/chunk-profile identity and checksum are recorded in the manifest and
database. Validate all of them before activation.

Installed matrices are raw and uncompressed so they can be read into a `Buffer` and exposed through a zero-copy
typed-array view, with a future memory-mapped implementation possible. Precomputed downloads may use an
optional transport encoding only when measurement justifies it; installation decodes to and verifies the same
raw artifact before an atomic rename. Locally generated indexes use the same staged-write format.

Only the active embedding model's matrix needs to be resident. Store normalized vectors so exact cosine search
is a dot product, maintain top-k with bounded memory, and resolve winning offsets through `embedding_entries`.
Do not re-embed or re-download a valid compatible artifact after restart.

Benchmark exact search against the fallback candidate:

```text
sqlite-vec (vec0)
```

Measure:

- query latency;
- startup latency;
- RAM usage;
- index size;
- indexing time;
- update complexity.

Exact search should be preferred initially if it meets latency targets. The Bible corpus is manageable enough
that FAISS, ScANN, or another ANN/native dependency should not be introduced purely for sophistication. If
`sqlite-vec` is selected, it remains behind the same `VectorIndex` interface and must pass result-parity tests.

---

# 15. Lexical Search

Use SQLite FTS5 initially.

Index:

```text
verse search_text
chunk search/normalized text
```

```ts
interface LexicalSearchEngine {
  search(query: string, languageTag: string, options: SearchOptions): Promise<LexicalMatch[]>
}
```

Lexical retrieval is especially valuable for near-verbatim quotations and complements semantic retrieval.

Tokenization may later require language-specific implementations.

---

# 16. Reference Parser

Explicit references should bypass semantic ambiguity.

```text
Transcript / typed query
    ↓
Localized ReferenceParser
    ↓
CanonicalReference
    ↓
Exact lookup
```

```ts
interface CanonicalReference {
  bookId: string
  chapter: number
  startVerse?: number
  endVerse?: number
}
```

Examples:

```text
John 3:16
John chapter three verse sixteen
John three sixteen
Romans eight twenty eight
Romans 8:28 through 31
Romans chapter eight from verse twenty eight
Jean chapitre trois verset seize
```

The parser should eventually support a wide variety of natural speech forms.

---

# 17. Localized Reference Parsing

Localized book aliases should be data-driven.

```text
book_aliases
------------
book_id
language_tag
alias
alias_type
```

Example:

```text
JOHN | en | John
JOHN | en | Jn
JOHN | fr | Jean
JOHN | es | Juan
```

Spoken numbers should also be language-aware.

```ts
interface SpokenNumberParser {
  parse(text: string, languageTag: string): NumberCandidate[]
}
```

Reference parsing combines:

```text
book aliases
+
chapter / verse keywords
+
spoken numbers
+
range vocabulary
```

An LLM is not required for the first parser implementation.

---

# 18. Microphone and Audio Input

Use:

```text
navigator.mediaDevices.enumerateDevices()
navigator.mediaDevices.getUserMedia()
Web Audio API
AudioWorklet
```

```ts
interface AudioInput {
  listDevices(): Promise<AudioDevice[]>

  open(deviceId: string): Promise<void>

  start(): Promise<void>
  stop(): Promise<void>

  onAudio(callback: (chunk: AudioChunk) => void): void
}
```

The audio layer exposes PCM independently of transcription.

---

# 19. Audio Processing Configuration

Support configurable capture processing such as:

```text
echo cancellation
noise suppression
automatic gain control
```

Speech-oriented defaults are reasonable for ordinary microphones.

Users receiving audio from:

```text
mixing desks
USB audio interfaces
processed stage feeds
```

must be able to disable processing that may degrade an already-clean signal.

---

# 20. Optional Recording

Live transcription does not require permanent audio retention.

However, with explicit permission VersAI should support saving the full service audio locally.

Benefits:

- future retranscription using improved models;
- word-level alignment later;
- clip discovery;
- post-service speaker diarization;
- service archive search;
- synchronization with later-imported video.

The live feature should therefore emit timestamped transcript segments even when full recording is disabled.

Recording state must be obvious to the user.

---

# 21. Voice Activity Detection

Use a dedicated VAD stage.

```text
AudioWorklet
    ↓
VAD
    ↓
speech / non-speech timing evidence
```

VAD should **not** decide semantic boundaries by itself.

```ts
interface VoiceActivityDetector {
  process(audio: AudioChunk): VADResult
}
```

It supplies timing evidence to transcription and utterance assembly.

---

# 22. Local Transcription

## 22.1 Initial library and model family

Initial implementation:

```text
@huggingface/transformers
+
Whisper-family models
```

_VRS-134 (2026-08-18):_ Do not follow this section blindly. Transformers.js `Xenova/whisper-tiny.en` measured **RTF 1.13** (fail-rtf) and audio-to-update p50 **1159 ms** on JFK / Intel Ultra 7 155H. `onnx-community/moonshine-tiny-ONNX` on the same runtime: **RTF 0.38**, p50 **198 ms**. Persistent whisper.cpp `whisper-server` tiny.en: RTF **0.82** at 500 ms and **0.11** at 2000 ms with `audio_ctx=768`. See `docs/tickets/logs/vrs-134-log.md`.

_VRS-134 (2026-08-18, product lock):_ Implement **Moonshine tiny via `@huggingface/transformers` first** (VRS-137). Move **whisper.cpp** from “potential later” to **Epic 30 / VRS-149**: sidecar fallback when default spoken language is not English. Multilingual `ggml-base.bin` at 2000 ms + `audio_ctx` 768 measured RTF **0.34**; quantized small is not live.

Potential later implementations:

```text
whisper.cpp
onnxruntime-node implementation
remote VersAI provider
AWS Transcribe
OpenAI transcription
other third-party streaming STT
fine-tuned VersAI model
```

---

## 22.2 Provider abstraction

```ts
interface TranscriptionEngine {
  load(modelId: string): Promise<void>
  unload(): Promise<void>

  start(config: TranscriptionConfig, context?: TranscriptionContext): Promise<void>

  updateContext?(context: TranscriptionContext): Promise<void>

  stop(): Promise<void>
}
```

All provider-specific output should be normalized before entering the rest of VersAI.

---

# 23. Transcription Context

Create a provider-independent context object.

```ts
interface TranscriptionContext {
  language?: string

  prompt?: string

  vocabulary?: string[]

  phrases?: string[]

  previousTranscript?: string
}
```

Providers use the capabilities they support.

Examples:

```text
Whisper-family implementation
→ prompt / previous context

AWS Transcribe
→ vocabulary / custom language model

future provider
→ provider-specific adaptation hidden behind adapter
```

---

# 24. Dynamic Transcription Context

Context should update during a service.

Use a hierarchy:

```text
GLOBAL
Christian terminology

↓

SESSION
church names
speaker names
event names
recurring ministries

↓

MODE
Bible
lyrics
announcements

↓

CURRENT
current Bible book
current song
current presentation
current likely content

↓

RECENT
stable transcript context
```

For scripture mode, high-value context includes:

- Bible book names;
- common abbreviations;
- difficult proper nouns;
- church-specific terminology;
- current likely Bible book.

Do not inject the entire Bible as a prompt. Retrieval remains responsible for determining the intended passage.

The division of responsibility is:

```text
Transcription context
→ hear words more accurately

Reference parser / retrieval
→ determine scripture meaning
```

---

# 25. Transcript Event Model

Transcript and suggestions are independent streams.

```ts
interface TranscriptEvent {
  sessionId: string
  sequence: number

  type: 'partial' | 'commit' | 'correction' | 'reset'

  text: string

  words?: TranscriptWord[]

  language?: string

  startTimeMs?: number
  endTimeMs?: number
}
```

Normalized word metadata may include:

```ts
interface TranscriptWord {
  text: string
  startMs: number
  endMs: number
  confidence?: number
}
```

The transcript UI and retrieval system should consume the same normalized transcript state.

---

# 26. Visible Live Transcript

The live transcript should be shown in the operator interface by default or as an easily enabled panel.

It provides:

- immediate microphone diagnostics;
- transparency into what the STT engine heard;
- explanation for incorrect suggestions;
- the foundation for captions, archive search, notes, and other future features.

The UI should not make the transcript more visually important than presentation controls.

A compact view showing the most recent lines is sufficient.

### Provisional vs committed text

Recent unstable words should be visually distinguishable from committed text, for example by subtler styling.

This makes corrections feel intentional rather than like random UI mutation.

Users should be able to hide the transcript without disabling transcription.

---

# 27. Rolling Audio and Overlapping Retranscription

The MVP demonstrated a useful property: later audio context may change recent transcription.

Keep overlapping retranscription, but bound it.

_VRS-134 (2026-08-18):_ LocalAgreement-2 is implemented in the spike harness. AlignAtt **cannot** be built on the Transformers.js ASR pipeline or high-level whisper.cpp node bindings (cross-attention not exposed during decode). Published Whisper-Streaming LA-2 latency (~3.3 s) vs §61 ~1 s remains a documented contradiction; naive re-decode of Whisper tiny already has RTF ≥ 1 on this high-end laptop. See `docs/tickets/logs/vrs-134-log.md`.

Do **not** continually re-run:

```text
A
A+B
A+B+C
A+B+C+D
...
```

over an ever-growing buffer.

Instead use a sliding recent-audio window, for example initially:

```text
8–15 seconds
```

subject to profiling.

This preserves recent decoding context while bounding compute.

---

# 28. Transcript Stabilization

Successive hypotheses may look like:

```text
"For God so loved the"

"For God so loved the world that"

"For God so loved the world that he gave"
```

or occasionally revise earlier words.

Create:

```text
TranscriptStabilizer
```

which maintains:

```text
committed text
+
provisional tail
```

Possible strategy:

- compare successive hypotheses;
- identify stable common prefixes;
- commit tokens after surviving multiple updates or aging out of the provisional region;
- allow recent tokens to change;
- expose both states downstream.

```ts
interface StabilizedTranscript {
  committedText: string
  provisionalText: string
  words: StabilizedWord[]
}
```

Retrieval may use provisional text, but should be robust to instability in the newest tail.

---

# 29. Adaptive Pause Handling

The MVP's short-pause / long-pause logic was useful but brittle.

Pause length should become one signal among several:

```text
VAD pause duration
word timestamps
recent speaking cadence
STT punctuation
meaningful new-word count
elapsed time
segment finality
```

Maintain a rolling estimate of the speaker's normal pause behavior.

```text
recent pause baseline
      ↓
adaptive short-pause signal
adaptive long-pause signal
```

Do not treat a pause as a guaranteed semantic boundary.

---

# 30. Utterance Assembly

```ts
interface UtteranceAssembler {
  update(transcript: StabilizedTranscript, timing: SpeechTimingState): UtteranceState
}
```

Maintain:

```text
current utterance
recent phrase/window
rolling context
```

A long pause may lower confidence that the current utterance continues, but should not instantly erase all recent context.

---

# 31. Search Triggering

Do not search only when silence occurs.

Trigger retrieval when appropriate, for example:

```text
meaningful new-word threshold reached
OR
adaptive pause detected
OR
STT segment finalizes
OR
maximum search interval reached
```

Then throttle retrieval.

A possible starting envelope:

```text
new meaningful text exists
+
~250–750 ms since previous search
→ retrieve
```

Exact values must come from profiling.

---

# 32. Query Windows

Do not assume one utterance segmentation is always correct.

Each retrieval cycle may search more than one representation:

```text
current utterance
rolling recent context
```

Potential later third query:

```text
recent short phrase
```

Example:

```text
recent:
"for good to those who love God"

utterance:
"all things work together for good to those who love God"

rolling:
"the Bible tells us all things work together for good to those who love God"
```

Start with as few windows as possible because every extra semantic query costs inference.

---

# 33. Retrieval Engine

For each search:

```text
query
  ↓
┌──────────────────────────────┐
│ ReferenceParser              │
│ LexicalSearch                │
│ SemanticSearch               │
└──────────────────────────────┘
  ↓
CandidateFusion
```

Explicit parsed references should receive very strong deterministic confidence.

Lexical and semantic results should be normalized/rank-fused rather than directly adding incomparable raw scores.

---

# 34. Semantic Retrieval

```text
query text
   ↓
active embedding model
   ↓
normalized vector
   ↓
vector search
   ↓
top-K chunk matches
   ↓
map chunks to canonical references
```

Each evidence item should retain:

```text
chunk identity
chunk type
translation
canonical reference/span
similarity/rank
query window
```

Multiple matches supporting the same canonical reference are collapsed while retaining evidence.

---

# 35. Candidate Fusion

Initial signals may include:

```text
reference parser confidence
semantic rank
lexical rank
chunk type
query window
translation
cross-translation agreement
```

A simple method such as Reciprocal Rank Fusion is a reasonable first implementation.

Later, calibrated or learned weighting may replace it.

---

# 36. Multi-Translation Retrieval

Separate:

```text
display_translation
search_translations
```

The displayed Bible does not have to be the only retrieval corpus.

## 36.1 Default policy

Recommended default:

```text
current display translation
+
most recently used compatible indexed translations
+
bounded by maxSearchTranslations
```

A sensible initial default is approximately:

```text
maxSearchTranslations = 3
```

subject to profiling.

Example:

```text
Display: KJV

Search:
KJV
NIV
NKJV
```

The exact retrieval set should consider:

- whether the translation is indexed for the active embedding model;
- translation language;
- spoken/query language;
- model language support;
- recent translation usage.

---

## 36.2 User options

```text
Search translations:

● Automatic — recent compatible translations
○ Current translation only
○ Selected translations
```

---

## 36.3 Result fusion

Search each selected translation independently, then collapse by canonical reference.

```text
KJV  → Romans 8:28
NIV  → Romans 8:28
NKJV → Romans 8:28
            ↓
      ROMANS 8:28
```

Agreement across translations becomes supporting evidence.

The displayed verse still comes from the current display translation unless the user chooses otherwise.

Do not search every installed translation indiscriminately; CPU cost grows with each corpus.

---

# 37. Cross-Language Retrieval

Multilingual embeddings may map queries and Bible text from different languages into a shared semantic space.

However, if an installed translation exists in the speaker's language, a better strategy may be:

```text
spoken French
    ↓
search indexed French translation
    ↓
canonical reference
    ↓
display English translation
```

rather than relying only on direct French-to-English vector matching.

The architecture should support both.

---

# 38. Candidate Deduplication

The canonical reference is the main deduplication key.

Evidence such as:

```text
John 3:16 phrase
John 3:16 sentence
John 3:16 full verse
John 3:16 lexical match
John 3:16 from NIV
John 3:16 from KJV
```

collapses into:

```text
John 3:16
```

while preserving all evidence internally.

```ts
interface VerseCandidate {
  reference: CanonicalReference
  evidences: RetrievalEvidence[]
  instantaneousScore: number
}
```

---

# 39. Dynamic Verse Range Suggestions

Do not store embeddings for every possible verse range.

Instead:

```text
retrieve strong atomic hits
      ↓
group by book/chapter
      ↓
detect adjacency
      ↓
expand around strong hits
      ↓
construct bounded range candidates
      ↓
rerank
```

Example:

```text
Romans 8:28
Romans 8:29
Romans 8:30
```

may yield:

```text
Romans 8:28–29
Romans 8:28–30
```

Start with a small maximum range, perhaps 2–5 verses.

For dynamically generated candidates:

1. concatenate authoritative verse text;
2. embed only the candidate ranges that need reranking;
3. cache the result for the session if useful.

This avoids an enormous precomputed range index.

---

# 40. Semantic Text Search

Manual search uses the same retrieval infrastructure:

```text
typed text
   ↓
ReferenceParser
LexicalSearch
SemanticSearch
   ↓
CandidateFusion
   ↓
results
```

Differences from live mode:

```text
no VAD
no transcript stabilization
no utterance assembly
no temporal smoothing
no suggestion decay
```

Results remain static until the query changes.

---

# 41. Search Filters

Potential manual-search filters:

```text
translation(s)
book
testament
result count
minimum calibrated confidence
```

Live mode should expose fewer controls.

---

# 42. Similarity and Sensitivity UX

Raw cosine similarity should not be the main user-facing configuration because score distributions differ across embedding models.

Expose:

```text
Suggestion sensitivity

Low
Normal
High
```

Each model maps these levels to calibrated internal thresholds.

Advanced/debug settings may expose raw values.

---

# 43. Persistent Suggestion State

Each canonical reference receives persistent live state.

```ts
interface CandidateState {
  reference: CanonicalReference

  instantaneousScore: number
  smoothedScore: number

  firstSeenAt: number
  lastSupportedAt: number
  supportCount: number

  lifecycle: 'candidate' | 'visible' | 'decaying' | 'expired'
}
```

A simple exponentially weighted score can be a starting point.

Do not bind card existence directly to the latest individual retrieval result.

---

# 44. Hysteresis

Use different thresholds for appearing and disappearing.

Conceptually:

```text
promotion threshold > removal threshold
```

For example only:

```text
show above 0.75
remove below 0.60
```

Actual values are model-specific and must be calibrated.

Hysteresis prevents cards from flickering when confidence oscillates around one boundary.

---

# 45. Suggestion Presentation State

Retrieval lifecycle and presentation lifecycle are separate.

Possible presentation state:

```text
hidden
visible
grace_period
interacting
recent
```

Rules:

### Minimum dwell

A newly visible card remains visible for a minimum period even if its retrieval support immediately falls.

### Refresh

New supporting evidence refreshes its freshness state.

### Interaction protection

A card must not disappear while the operator:

```text
hovers
focuses
clicks
opens a context menu
uses keyboard interaction
```

### Recent history

Maintain a small recent-suggestions escape hatch so a useful result that just expired can still be recovered.

---

# 46. Freshness / Decay Progress Bar

Retain the existing subtle disappearing progress bar.

Its semantics change from:

```text
fixed countdown since card creation
```

to:

```text
freshness / decay indicator
```

Behavior:

```text
candidate promoted
      ↓
minimum dwell
      ↓
support weakens
      ↓
bar begins draining
      ↓
new support arrives
      ↓
decay is cancelled/refreshed
```

Avoid visually jarring full resets.

Hover/focus pauses decay.

---

# 47. Rank Stability

Avoid continuous card reordering.

Visible cards receive a modest incumbency advantage.

A new candidate should have to meaningfully outperform an existing card before displacing it.

The goal is to prevent:

```text
A B C
↓
B A C
↓
A C B
```

from happening every few hundred milliseconds.

---

# 48. Live Transcript UI and Suggestion UI Relationship

The operator should be able to see:

```text
what VersAI heard
```

separately from:

```text
what VersAI thinks is relevant
```

An incorrect transcript can therefore explain an incorrect suggestion without conflating the two systems.

The transcript should typically show only recent content, while the suggestion cards remain the primary actionable surface.

Potential later actions on transcript text:

```text
Search this
Copy
Pin
Find scriptures
```

These can reuse manual semantic search.

---

# 49. Local and Remote Provider Symmetry

The remote system should return transcription **and** suggestions separately.

```text
Electron
   ↓ audio stream
VersAI backend
   ├── transcription pipeline
   │      ↓
   │   TranscriptEvents
   │
   └── retrieval pipeline
          ↓
      SuggestionEvents
```

One WebSocket or comparable bidirectional transport may multiplex:

### Client → Server

```text
session.configure
audio.chunk
session.stop
```

### Server → Client

```text
transcript.partial
transcript.commit
transcript.correction

suggestion.add
suggestion.update
suggestion.remove

status
error
```

The protocol streams remain logically independent even if they share one transport.

---

# 50. Provider Normalization

Remote and local providers may differ substantially.

Possible providers include:

```text
Transformers.js / Whisper
whisper.cpp
OpenAI transcription
AWS Transcribe
other 3P streaming STT
custom fine-tuned VersAI ASR
```

All provider events should flow through:

```text
provider output
    ↓
TranscriptNormalizer
    ↓
TranscriptEvent
```

The retrieval engine and UI should never depend on provider-specific formats.

---

# 51. Model Management

Use a common lifecycle:

```text
NOT_INSTALLED
DOWNLOADING
INSTALLED
LOADING
READY
ERROR
```

```ts
interface ModelManager {
  install(modelId: string): Promise<void>
  uninstall(modelId: string): Promise<void>

  getStatus(modelId: string): ModelStatus

  load(modelId: string): Promise<void>
  unload(modelId: string): Promise<void>
}
```

Model information should include:

- model name;
- tier;
- download size;
- language support;
- approximate hardware requirements;
- capabilities such as timestamps or language detection.

---

# 52. Background Jobs

Long-running operations must not block the renderer.

Examples:

```text
Bible import
normalization
segmentation
embedding generation
vector indexing
model download
model verification
index migration
```

Use worker threads or dedicated worker/inference processes.

Emit UI progress.

```text
Indexing NIV using Balanced Semantic Model

18,420 / 31,102
59%
```

---

# 53. Resumable Indexing

Embedding/index construction should resume after interruption rather than restart.

Track:

```text
Bible version
embedding model
index version
last committed batch
state
```

Use batch commits.

---

# 54. Index Versioning

An index should be tied to:

```text
Bible content hash
embedding model
model version
normalizer version
chunking version
```

Example:

```text
index_signature =
SHA256(
  bible_content_hash
  + model_id
  + model_version
  + normalizer_version
  + chunker_version
)
```

If chunking or normalization changes, VersAI can identify stale indexes.

---

# 55. Index Migration

When replacing a usable index:

```text
old index ACTIVE
      ↓
build new index
      ↓
validate
      ↓
atomic switch
      ↓
remove old index later
```

Do not unnecessarily disable live semantic search while rebuilding.

---

# 56. Localization Model

Keep these separate:

```text
UI language
spoken language
Bible translation language
embedding-model language support
transcription-model language support
```

Do not assume that because the application UI is English, the sermon or Bible is English.

Example:

```text
UI: English
Speaker: French
Search translation: French LSG
Display translation: English KJV
```

This should be valid.

---

# 57. Language State

Speech configuration may expose:

```text
Auto Detect
English
French
Spanish
...
```

If the user explicitly chooses a language, avoid overriding it frequently with automatic detection.

Automatic language state should be smoothed over time rather than re-decided independently for every tiny audio segment.

Code-switching should not automatically force segmentation into separate pipelines if the transcription and embedding models can handle mixed input.

---

# 58. Model Compatibility

Model manifests should specify capabilities.

Embedding example:

```ts
interface EmbeddingModelManifest {
  languages: "*" | string[];
  crossLingual: boolean;
  dimensions: number;
  ...
}
```

Transcription example:

```ts
interface TranscriptionModelManifest {
  languages: "*" | string[];
  supportsLanguageDetection: boolean;
  supportsWordTimestamps: boolean;
  ...
}
```

Do not build indexes for unsupported Bible/model combinations.

Do not allow obviously incompatible STT language configurations without warning.

---

# 59. Custom Models

The architecture should allow future user-provided models, but arbitrary custom models should **not** be a v1 requirement.

Initially ship a curated registry of vetted models.

A later advanced workflow could accept a custom Hugging Face/ONNX model only if it passes compatibility checks for:

- supported task;
- tokenizer / processor;
- model format;
- sample rate;
- language support;
- output format;
- timestamp support;
- runtime compatibility;
- memory requirements.

---

# 60. Optional Reranking

A general-purpose LLM should not be in the v1 latency-critical retrieval path.

Potential future pipeline:

```text
reference + lexical + semantic retrieval
      ↓
top 10–20 candidates
      ↓
cross-encoder / compact reranker / optional LLM
      ↓
final candidates
```

Add only if benchmarked accuracy gains justify:

- latency;
- memory;
- compute;
- implementation complexity.

A compact cross-encoder may be more appropriate locally than a generative LLM.

---

# 61. Performance Targets

These are targets to validate, not guarantees.

### Audio → useful transcript update

```text
< ~1 second where hardware permits
```

_VRS-134 (2026-08-18):_ Transformers.js Whisper tiny.en audio-to-update p50/p95 **1159 / 1892 ms** with **RTF 1.13** (falls behind). Moonshine tiny p50/p95 **198 / 346 ms**, RTF **0.38**. Approximated 2-core Moonshine still RTF **0.35**. See `docs/tickets/logs/vrs-134-log.md`.

### Transcript update → retrieval result

```text
< ~150–300 ms
```

### Manual semantic search

```text
< ~250 ms typical query
```

### UI presentation

Effectively immediate once retrieval completes.

Benchmark across:

```text
low-end laptop
mid-range laptop
modern high-end laptop
```

---

# 62. VersAI-Specific Retrieval Benchmark

Do not select chunking strategies or embedding models from generic benchmarks alone.

Build a Bible retrieval dataset including:

### Exact quotation

```text
"For God so loved the world..."
→ John 3:16
```

### Paraphrase

```text
"God gave His Son because He loved humanity."
→ John 3:16
```

### Conceptual statement

```text
"We shouldn't worry about tomorrow."
→ Matthew 6:34
```

### Sermon phrasing

```text
"God can turn difficult circumstances toward His purpose."
→ Romans 8:28
```

### Multi-verse idea

```text
"Nothing in creation can separate us from God's love."
→ Romans 8:38–39
```

### Noisy transcription

Include:

- missing words;
- wrong homophones;
- punctuation errors;
- incorrect phrase boundaries;
- partial utterances;
- accent-related errors.

### Multilingual cases

Where models/translations support them.

---

# 63. Retrieval Metrics

Static retrieval:

```text
Recall@1
Recall@3
Recall@5
MRR
false-positive rate
```

Live metrics:

```text
time-to-first-correct-suggestion
incorrect-visible-suggestion rate
suggestion stability
rank jitter
average visible lifetime
reacquisition after transcript correction
```

For the operator experience, live stability metrics are at least as important as static retrieval accuracy.

---

# 64. End-to-End Audio Benchmark

Do not benchmark embeddings only against clean typed text.

Use recorded sermon-like audio:

```text
audio
  ↓
STT
  ↓
TranscriptStabilizer
  ↓
RetrievalEngine
  ↓
SuggestionStateManager
```

Compare combinations:

```text
Fast STT + Fast embedding
Fast STT + Accurate embedding
Accurate STT + Fast embedding
Accurate STT + Accurate embedding
```

This reveals where additional compute provides the greatest practical benefit.

---

# 65. Logging and Diagnostics

Development/debug events should expose:

```text
audio state
VAD state
transcript hypothesis
normalized transcript
committed/provisional transcript
query windows
reference matches
lexical matches
semantic matches
translation-specific matches
candidate fusion
range expansion
candidate promotion
candidate decay/removal
```

A development diagnostics panel should make these observable.

Production UI should remain simple.

---

# 66. Privacy

## Local mode

By default:

```text
audio processing local
transcription local
Bible search local
embedding inference local
```

If recording is disabled, raw audio should not be retained after processing.

If recording is enabled, clearly indicate:

- recording state;
- storage location;
- retention controls.

Remote mode must clearly indicate that audio/transcript data is being sent to a configured remote provider/server.

---

# 67. Important Internal Interfaces

Core boundaries:

```text
AudioInput
VoiceActivityDetector

TranscriptionEngine
TranscriptNormalizer
TranscriptStabilizer
UtteranceAssembler

TextSegmenter
SpokenNumberParser
ReferenceParser

EmbeddingEngine
VectorIndex
LexicalSearchEngine
RetrievalEngine
PassageRangeExpander

TemporalRanker
SuggestionStateManager

ModelManager

LiveSuggestionProvider
RemoteSuggestionProvider
```

Not every interface must become a large abstraction immediately. The purpose is to prevent runtime/model/provider/storage details from leaking throughout the application.

---

# 68. Suggested Protocol Contracts

## Transcript

```ts
interface TranscriptEvent {
  sessionId: string
  sequence: number

  type: 'partial' | 'commit' | 'correction' | 'reset'

  text: string

  words?: TranscriptWord[]

  language?: string

  startTimeMs?: number
  endTimeMs?: number
}
```

## Suggestions

```ts
interface SuggestionEvent {
  sessionId: string
  sequence: number

  type: 'add' | 'update' | 'remove'

  suggestion: VerseSuggestion
}
```

A suggestion event should not assume that one transcript fragment uniquely caused it. Retrieval may use several rolling windows and accumulated temporal evidence.

---

# 69. Implementation Phases

## Phase 1 — Bible schema and import

Implement:

- canonical Bible structure;
- Bible versions;
- verse import;
- Unicode normalization;
- language-aware segmentation;
- chunk generation;
- canonical text deduplication;
- import states;
- resumable jobs.

**Deliverable:** Bible content can be imported, displayed, segmented, and inspected.

---

## Phase 2 — Embedding infrastructure

Implement:

- embedding model manifests;
- ModelManager;
- Transformers.js embedding runtime;
- EmbeddingEngine;
- VectorIndex abstraction;
- versioned raw vector-artifact format and SQLite metadata/row mapping;
- exact in-memory typed-array backend;
- optional `sqlite-vec` backend only if the benchmark requires it;
- index versioning;
- resumable generation.

**Deliverable:** An imported Bible can be semantically indexed.

---

## Phase 3 — Manual hybrid semantic search

Implement:

- query embeddings;
- vector search;
- FTS5;
- candidate fusion;
- deduplication;
- translation filters;
- semantic search UI.

**Deliverable:** Natural-language text retrieves useful passages.

This phase deliberately validates retrieval before live audio adds noise.

---

## Phase 4 — Reference parser

Implement:

- canonical reference type;
- English aliases first;
- spoken-number parsing;
- range parsing;
- deterministic exact lookup;
- manual-search integration.

**Deliverable:** Natural reference forms such as "Romans chapter eight verse twenty-eight" resolve exactly.

---

## Phase 5 — Multi-translation retrieval

Implement:

- `display_translation`;
- automatic recent/compatible retrieval set;
- max-search-translations setting;
- cross-version canonical result collapse;
- agreement evidence;
- manual translation-selection mode.

**Deliverable:** A query can benefit from several indexed translations while displaying the user's chosen Bible version.

---

## Phase 6 — Audio capture

Implement:

- device enumeration;
- selection;
- permissions;
- AudioWorklet;
- PCM pipeline;
- level meter;
- configurable audio processing;
- optional recording hook.

**Deliverable:** VersAI reliably consumes selected live audio.

---

## Phase 7 — Local transcription

Implement:

- transcription model registry;
- Transformers.js Whisper backend;
- model download/load;
- rolling audio buffer;
- provider-normalized transcript events;
- timestamps where available.

**Deliverable:** Selected microphone produces continuously updating local transcript events.

---

## Phase 8 — Visible transcript and stabilization

Implement:

- TranscriptNormalizer;
- overlapping bounded retranscription;
- committed/provisional text;
- transcript UI;
- correction events;
- word/timestamp retention where available.

**Deliverable:** The operator sees a stable evolving transcript that matches the retrieval engine's input state.

---

## Phase 9 — Transcription context

Implement:

- `TranscriptionContext`;
- dynamic context update API;
- global/session/mode/current/recent layers;
- Bible vocabulary context;
- provider capability mapping.

**Deliverable:** STT can be biased toward relevant church/Bible vocabulary without coupling VersAI to one provider.

---

## Phase 10 — VAD and adaptive utterance assembly

Implement:

- VAD;
- pause statistics;
- adaptive pause evidence;
- utterance assembler;
- search triggers;
- rolling text windows.

**Deliverable:** Different speakers no longer depend on rigid fixed pause thresholds.

---

## Phase 11 — Live hybrid retrieval

Connect:

```text
stabilized live transcript
→ ReferenceParser
→ LexicalSearch
→ SemanticSearch
→ CandidateFusion
→ PassageRangeExpander
```

**Deliverable:** Natural live speech produces useful scripture candidates.

---

## Phase 12 — Temporal ranking and suggestion UX

Implement:

- persistent candidate states;
- temporal smoothing;
- hysteresis;
- minimum dwell;
- card interaction protection;
- freshness progress bar;
- rank stability;
- recent suggestions.

**Deliverable:** Suggestions feel calm, useful, and safe to interact with.

---

## Phase 13 — Multilingual foundations

Implement:

- BCP 47 language tags;
- model language metadata;
- localized aliases;
- localized number/range parsing framework;
- language-aware segmentation;
- compatibility enforcement;
- smoothed language state.

**Deliverable:** Adding another fully tested language does not require redesigning the core retrieval pipeline.

---

## Phase 14 — Remote provider

Implement after the local path is mature:

- bidirectional streaming session;
- audio upload;
- normalized transcript events;
- streamed suggestion events;
- provider adapters;
- status/error events;
- remote privacy UX.

**Deliverable:** The operator UI can switch between local and remote intelligence using the same contracts.

---

# 70. MVP / First Production Cut

A strong first production release should include:

```text
✓ Bible import
✓ canonical Bible references
✓ normalized/chunked Bible data
✓ one production-quality embedding model
✓ exact in-memory typed-array vector retrieval
✓ SQLite FTS5
✓ manual semantic search
✓ English reference parser
✓ one reliable local Whisper model profile
✓ microphone selection
✓ visible live transcript
✓ bounded overlapping retranscription
✓ transcript stabilization
✓ basic transcription context
✓ VAD
✓ adaptive/rolling query windows
✓ live reference + lexical + semantic retrieval
✓ temporal smoothing
✓ stable suggestion-card UX
✓ freshness progress bar
✓ optional local audio recording
```

Good candidates to postpone until after the first polished release:

```text
custom third-party models
whisper.cpp backend
remote/server mode
LLM reranking
advanced speaker-specific adaptation
large-scale automatic cross-language retrieval
complex passage rerankers
learned candidate-fusion model
```

Multi-translation retrieval may be included early if benchmarks show the added compute is small enough; otherwise the schema and interface should still support it from the start.

---

# 71. Recommended Initial Technology Stack

```text
Desktop
Electron
React / existing VersAI UI stack

Audio
navigator.mediaDevices
Web Audio API
AudioWorklet

Local inference
@huggingface/transformers

Transcription
Whisper-family ONNX models

Embeddings
sentence/retrieval models through Transformers.js

Storage
SQLite relational metadata + versioned raw vector sidecar

Lexical retrieval
SQLite FTS5

Vector retrieval
exact in-memory typed-array search first
sqlite-vec only if benchmark-required
behind VectorIndex

Background processing
worker threads / dedicated inference workers

Localization
BCP 47
Intl.Segmenter
standard UI i18n framework
```

Potential later optimizations/providers:

```text
whisper.cpp
onnxruntime-node
AWS Transcribe
OpenAI transcription
custom VersAI ASR service
remote vector / reranking infrastructure
```

---

# 72. First Development Milestone

The first milestone should **not** be live transcription.

Build:

```text
Bible import
    ↓
normalization
    ↓
segmentation
    ↓
chunk generation
    ↓
deduplication
    ↓
embedding
    ↓
SQLite vector index
    ↓
FTS5
    ↓
reference parser
    ↓
typed query
    ↓
hybrid results
```

This isolates and validates:

- Bible representation;
- chunk strategy;
- embedding quality;
- vector backend;
- lexical search;
- multi-translation behavior;
- candidate fusion;
- range handling;
- thresholds.

Only then connect:

```text
microphone
→ transcription
→ same RetrievalEngine
```

The live system becomes another producer of text queries rather than a separate search architecture.

---

# 73. Definition of Success

The first production Live Scripture Suggestions feature succeeds when an operator can:

1. import or install a Bible translation;
2. install an appropriate local model profile;
3. select a microphone or mixer input;
4. start Live Suggestions;
5. see what VersAI is hearing in a stable live transcript;
6. hear a preacher quote, paraphrase, or explicitly reference scripture;
7. receive the intended verse or passage among the first few suggestions quickly enough to act;
8. safely interact with cards without them unexpectedly disappearing or constantly reordering;
9. type natural-language semantic searches and use the same retrieval engine manually;
10. switch Bible translations without breaking canonical retrieval behavior;
11. operate entirely offline when using local mode;
12. optionally retain the source audio locally for future retranscription and archive workflows.

The quality bar is that VersAI should feel like **an assistant quietly anticipating the presentation operator**, not a stream of unstable AI guesses.

---

# 74. Future Scripture-Intelligence Features Enabled by This Foundation

These are not all part of the initial implementation, but this architecture directly supports them:

```text
scripture citation detection
automatic passage expansion
continue reading
quote completion
reference mismatch / scripture correction
related verses
dynamic related/supporting scriptures
multi-translation comparison
sermon-topic-linked scripture discovery
Bible Study Mode
```

They should be implemented as experiences over the same canonical scripture, retrieval, transcript, and service-context infrastructure rather than as independent AI systems.
