# VersAI — Live Scripture Suggestions & Semantic Search

## Detailed Implementation Plan

## 1. Objective

Build a local-first AI-assisted scripture retrieval system for VersAI that:

- listens to a selected microphone in real time;
- transcribes speech locally;
- detects explicit Bible references;
- semantically and lexically matches speech against installed Bible translations;
- continuously presents stable scripture suggestions to the presentation operator;
- supports ordinary semantic text search using the same indexes;
- operates completely offline;
- supports multiple transcription and embedding models;
- supports multiple languages and Bible translations;
- provides abstractions that allow the same functionality to later be backed by a remote VersAI service.

The initial release should prioritize:

1. correctness;
2. responsiveness;
3. stability of suggestions;
4. graceful operation on different classes of hardware;
5. maintainable model/index lifecycle;
6. deterministic behavior where possible.

An LLM should not be required for the first implementation.

---

# 2. High-Level Architecture

```text
                         VersAI

┌─────────────────────────────────────────────────────────────┐
│                       Electron UI                           │
│                                                             │
│  Microphone selector       Search UI       Suggestion cards │
│         │                                      ▲            │
└─────────┼──────────────────────────────────────┼────────────┘
          │                                      │
          ▼                                      │
┌─────────────────────────────────────────────────────────────┐
│                    Live Suggestion Core                     │
│                                                             │
│  AudioInput                                                 │
│      ↓                                                      │
│  VoiceActivityDetector                                     │
│      ↓                                                      │
│  RollingAudioBuffer                                        │
│      ↓                                                      │
│  TranscriptionEngine                                       │
│      ↓                                                      │
│  TranscriptStabilizer                                      │
│      ↓                                                      │
│  UtteranceAssembler                                        │
│      ↓                                                      │
│  QueryGenerator                                             │
│      ↓                                                      │
│  RetrievalEngine                                            │
│    ├── ReferenceParser                                     │
│    ├── LexicalSearch                                       │
│    └── SemanticSearch                                      │
│      ↓                                                      │
│  CandidateFusion                                            │
│      ↓                                                      │
│  PassageRangeExpander                                      │
│      ↓                                                      │
│  TemporalRanker                                            │
│      ↓                                                      │
│  SuggestionStateManager ───────────────────────────────────┘
└─────────────────────────────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────────┐
│                        Storage                              │
│                                                             │
│  SQLite                                                     │
│    ├── Bible translations                                  │
│    ├── verses                                               │
│    ├── chunks                                               │
│    ├── canonical embedding texts                           │
│    ├── model metadata                                      │
│    ├── FTS5 indexes                                        │
│    └── vector indexes                                      │
│                                                             │
│  Model cache                                                │
│    ├── transcription models                                │
│    └── embedding models                                    │
└─────────────────────────────────────────────────────────────┘
```

---

# 3. Core Architectural Principle

The application logic must not directly depend on:

- Whisper;
- Transformers.js;
- SQLite vector extensions;
- a specific embedding model;
- a specific Bible translation;
- local inference.

Instead, define interfaces around each replaceable capability.

This allows:

```text
Local mode

Transformers.js
+ local SQLite vector index

                 ↓ same application API ↓

Future online mode

VersAI server
+ server transcription
+ server vector retrieval
+ optional reranker
```

---

# 4. Bible Data Model

## 4.1 Canonical Bible structure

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

A translation maps text onto these canonical references.

---

## 4.2 Bible versions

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

`language_tag` should use BCP 47-compatible values:

```text
en
en-GB
fr
es
pt-BR
yo
zh-Hans
```

---

## 4.3 Verse text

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

### raw_text

The exact imported text used for display.

Never destructively alter this.

### normalized_text

Unicode-normalized text used for chunking and embedding.

Normalization may include:

- Unicode normalization;
- whitespace normalization;
- smart quote normalization if desirable;
- normalization of unusual presentation characters.

It should preserve language-specific characters and diacritics.

### search_text

A more aggressively normalized representation used for lexical retrieval.

---

# 5. Bible Import Pipeline

Bible import should be asynchronous and observable.

```text
Import Bible
     ↓
Validate metadata
     ↓
Map book names → canonical books
     ↓
Store raw verses
     ↓
Normalize text
     ↓
Segment verses
     ↓
Generate overlapping chunks
     ↓
Deduplicate canonical texts
     ↓
Build FTS index
     ↓
Generate embeddings using active model
     ↓
Build vector index
     ↓
Mark semantic search READY
     ↓
Generate optional secondary-model indexes in background
```

The Bible itself should become usable for ordinary display immediately after its raw content has been imported.

AI features become available progressively.

Possible states:

```text
IMPORTING
TEXT_READY
LEXICAL_READY
SEMANTIC_INDEXING
SEMANTIC_READY
ERROR
```

---

# 6. Text Segmentation

Do not implement segmentation as a simple ASCII punctuation regex.

Create:

```ts
interface TextSegmenter {
  segment(text: string, languageTag: string): Segment[]
}
```

Use locale-aware sentence segmentation where possible, e.g. `Intl.Segmenter`.

Then apply additional clause-level splitting.

A verse might become:

```text
Verse:
"For God so loved the world, that he gave his only begotten Son,
that whosoever believeth in him should not perish,
but have everlasting life."

Sentence:
A + B + C + D

Phrases:
A
B
C
D
```

---

# 7. Chunk Generation

Generate only useful bounded combinations.

Initial chunk types:

```text
FULL_VERSE
SENTENCE
PHRASE
PHRASE_SPAN
VERSE_SPAN
```

For phrases:

```text
A
B
C
D

A+B
B+C
C+D
```

Avoid:

```text
A+C
A+D
B+D
```

and all arbitrary combinations.

For adjacent verses, initially generate only bounded spans, likely:

```text
verse N + verse N+1
```

Do not precompute arbitrary long verse ranges.

---

# 8. Chunk Schema

Recommended schema:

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

chunk_type = FULL_VERSE

start_segment_index = NULL
end_segment_index   = NULL
```

### Phrase

```text
start_verse_id = John 3:16
end_verse_id   = John 3:16

chunk_type = PHRASE

start_segment_index = 1
end_segment_index   = 1
```

### Adjacent phrase pair

```text
start_verse_id = John 3:16
end_verse_id   = John 3:16

chunk_type = PHRASE_SPAN

start_segment_index = 1
end_segment_index   = 2
```

### Adjacent verses

```text
start_verse_id = John 3:16
end_verse_id   = John 3:17

chunk_type = VERSE_SPAN
```

Using explicit start/end verse IDs is preferable to storing only the first verse plus a count.

---

# 9. Deduplicating Representations

Different chunk-generation strategies may produce identical text.

Example:

```text
Sentence:
A+B

Phrase span:
A+B
```

Do not generate the embedding twice.

Create:

```text
canonical_texts
---------------
id
normalized_text
content_hash
```

`content_hash` should be unique.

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
data_type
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

For the in-memory backend, vector bytes live in a versioned raw sidecar artifact under `userData`; SQLite stores
the index metadata and canonical-text/row-offset mapping. Do not store one SQLite BLOB per vector.

This separates:

```text
WHAT text is embedded
```

from:

```text
WHERE and HOW that text occurs in scripture
```

A canonical string can therefore correspond to multiple structural roles.

---

# 10. Embedding Models

Create a registry rather than hardcoding model-specific behavior.

```text
embedding_models
----------------
id
model_key
display_name
provider
runtime
dimensions
language_capabilities
cross_lingual
model_version
download_state
```

Example manifest:

```ts
interface EmbeddingModelManifest {
  id: string
  displayName: string

  runtime: 'transformers-js'

  source: string

  dimensions: number

  languages: '*' | string[]

  crossLingual: boolean

  tier: 'fast' | 'balanced' | 'accurate'
}
```

Initial library:

```text
@huggingface/transformers
```

Initial candidate benchmark set should include models such as:

```text
all-MiniLM-L6-v2

bge-small-en-v1.5

e5-small-v2

multilingual MiniLM

Nomic Embed

other compact multilingual retrieval models
```

Do not decide the final three based solely on public leaderboards.

Build a VersAI-specific benchmark and select:

```text
Fast
Balanced
Accurate
```

from empirical results.

---

# 11. Active vs Desired Embedding Model

Track separately:

```text
desired_embedding_model
active_embedding_model
```

When the user switches models:

```text
Balanced ACTIVE

User selects Accurate
        ↓
Accurate becomes DESIRED
        ↓
index Bible in background
        ↓
Balanced remains ACTIVE
        ↓
Accurate index READY
        ↓
atomic switch
        ↓
Accurate ACTIVE
```

Semantic search must never mix vectors produced by different models.

On a completely new installation, the fastest compatible model may temporarily provide semantic search while the chosen model indexes.

---

# 12. Vector Storage

Hide vector retrieval behind:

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

Preferred first implementation:

```text
versioned raw sidecar artifact
+
contiguous row-major matrix
+
exact in-memory typed-array search
```

The installed matrix is uncompressed so it can be loaded as a zero-copy typed-array view and can support future
memory mapping. A precomputed download may use transport compression only when measurement justifies it, and
must decode to the same checksummed raw artifact before atomic activation.

Keep `sqlite-vec` as the measured fallback behind `VectorIndex`; do not tightly couple retrieval logic to either
backend.

Exact vector search should be the initial default.

The Bible corpus is small enough that approximate nearest-neighbor indexing is not required for v1.

Benchmark:

```text
exact in-memory typed-array search
vs
sqlite-vec exact vector search
```

Measure:

```text
query latency
startup latency
RAM usage
index size
index creation time
```

If exact typed-array search meets latency and memory requirements, keep it. Do not introduce FAISS, ScANN, or
another ANN/native dependency unless corpus measurements prove exact search insufficient.

---

# 13. Lexical Search

Use SQLite FTS5 initially.

Index:

```text
verse search_text
chunk normalized/search text
```

Create:

```ts
interface LexicalSearchEngine {
  search(query: string, languageTag: string, options: SearchOptions): Promise<LexicalMatch[]>
}
```

This is intentionally abstract because tokenization may eventually require language-specific implementations.

Lexical search is especially useful for near-verbatim quotations.

---

# 14. Reference Parser

Explicit scripture references should bypass semantic retrieval.

Pipeline:

```text
Transcript
    ↓
Localized reference parser
    ↓
CanonicalReference
    ↓
Exact Bible lookup
```

Canonical structure:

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

John chapter 3 verse 16

John three sixteen

John 3 from 16

Romans 8:28 to 31

Romans chapter eight from verse twenty eight

Jean chapitre trois verset seize
```

---

# 15. Localized Book Aliases

Store localized aliases as data.

```text
book_aliases
------------
book_id
language_tag
alias
alias_type
```

Examples:

```text
JOHN | en | John
JOHN | en | Jn

JOHN | fr | Jean
JOHN | es | Juan
```

Allow aliases to be expanded without changing parsing logic.

---

# 16. Spoken Number Parsing

Define:

```ts
interface SpokenNumberParser {
  parse(text: string, languageTag: string): NumberCandidate[]
}
```

The reference parser should combine:

```text
book aliases
+
chapter keywords
+
verse keywords
+
spoken numbers
+
range keywords
```

Range vocabulary is localized.

The parser should eventually support patterns such as:

```text
John chapter 3 from 16 to 18
John 3 16 through 18
John 3 verse 16 onwards
```

Initial support can focus on the highest-frequency forms.

---

# 17. Audio Input

Use:

```text
navigator.mediaDevices.enumerateDevices()
navigator.mediaDevices.getUserMedia()
Web Audio API
AudioWorklet
```

Create:

```ts
interface AudioInput {
  listDevices(): Promise<AudioDevice[]>

  open(deviceId: string): Promise<void>

  start(): Promise<void>

  stop(): Promise<void>

  onAudio(callback: (chunk: AudioChunk) => void): void
}
```

The audio layer should expose PCM independently of transcription.

---

# 18. Audio Configuration

Support configurable browser processing:

```text
echo cancellation
noise suppression
automatic gain control
```

Defaults should favor speech capture.

However, users capturing from:

```text
mixing desks
USB audio interfaces
processed stage feeds
```

must be able to disable these.

---

# 19. Voice Activity Detection

Introduce a dedicated VAD stage.

```text
AudioWorklet
    ↓
VAD
    ↓
speech / non-speech events
```

VAD should not itself determine semantic boundaries.

It supplies timing information to the utterance assembler.

Define:

```ts
interface VoiceActivityDetector {
  process(audio: AudioChunk): VADResult
}
```

---

# 20. Rolling Audio Buffer

Maintain a bounded rolling buffer.

Do not continually transcribe:

```text
A
A+B
A+B+C
A+B+C+D
...
```

forever.

Instead retain a configurable amount of recent audio, for example:

```text
8–15 seconds
```

The exact value should be benchmarked.

This preserves context while bounding inference cost.

---

# 21. Local Transcription

Primary library:

```text
@huggingface/transformers
```

Primary model family:

```text
Whisper-compatible models
```

Create:

```ts
interface TranscriptionEngine {
  load(modelId: string): Promise<void>

  unload(): Promise<void>

  transcribe(audio: Float32Array, options: TranscriptionOptions): Promise<TranscriptHypothesis>
}
```

Normalized result:

```ts
interface TranscriptHypothesis {
  text: string

  words?: TranscriptWord[]

  language?: string

  isFinal: boolean
}

interface TranscriptWord {
  text: string
  startMs: number
  endMs: number
  confidence?: number
}
```

Possible future engines:

```text
Transformers.js Whisper
whisper.cpp
Remote VersAI transcription service
```

---

# 22. Transcription Model Registry

Model metadata:

```ts
interface TranscriptionModelManifest {
  id: string
  displayName: string

  source: string
  runtime: 'transformers-js'

  languages: '*' | string[]

  supportsLanguageDetection: boolean
  supportsWordTimestamps: boolean

  tier: 'fast' | 'balanced' | 'accurate'

  approximateSizeBytes: number
}
```

User-facing options should primarily expose:

```text
Fast
Balanced
Accurate
```

Advanced settings may expose actual model names.

---

# 23. Transcript Stabilization

Because overlapping retranscription may revise recent words, create a dedicated:

```text
TranscriptStabilizer
```

Successive hypotheses might be:

```text
"For God so loved the"

"For God so loved the world that"

"For God so loved the world that he gave"
```

The stabilizer identifies:

```text
committed text
+
provisional tail
```

Possible strategy:

- retain prior hypotheses;
- find stable common prefixes;
- commit tokens once sufficiently old or repeated;
- allow recent tokens to change;
- expose both stable and provisional text downstream.

Structure:

```ts
interface StabilizedTranscript {
  committedText: string
  provisionalText: string
  words: StabilizedWord[]
}
```

Search can use provisional words, but potentially weight them less.

---

# 24. Adaptive Pause Handling

Do not use fixed short/long pauses as hard semantic boundaries.

Instead maintain speaker-specific pause statistics.

Signals include:

```text
VAD pause duration
word timestamps
recent speaking cadence
STT punctuation
elapsed time
word count
```

Maintain a rolling pause baseline.

Conceptually:

```text
recent normal pause duration
       ↓
adaptive short pause
adaptive long pause
```

Pause duration becomes one feature rather than the state machine itself.

---

# 25. Utterance Assembler

Create:

```ts
interface UtteranceAssembler {
  update(transcript: StabilizedTranscript, timing: SpeechTimingState): UtteranceState
}
```

Maintain at least:

```text
current utterance

recent phrase/window

rolling context
```

Do not clear all context simply because a single long pause occurs.

Long pauses should gradually reset the current utterance while retaining a bounded recent context if useful.

---

# 26. Search Triggering

Do not search only on pauses.

Trigger retrieval when any appropriate condition occurs, for example:

```text
N meaningful new words

OR

short adaptive pause

OR

final STT segment

OR

maximum search interval reached
```

Then throttle searches to avoid excessive embedding inference.

Example target behavior:

```text
new meaningful text available
+
at least ~250–750 ms since last retrieval
→ search
```

Exact numbers should be established through profiling.

---

# 27. Query Windows

Every retrieval cycle may construct several query representations.

Example:

```text
recent phrase:
"for good to those who love God"

current utterance:
"all things work together for good to those who love God"

rolling context:
"the Bible tells us all things work together for good..."
```

Initially query perhaps:

```text
1. current utterance
2. rolling recent context
```

Add shorter windows only if benchmarks show benefit.

Too many query windows unnecessarily multiply inference cost.

---

# 28. Retrieval Engine

For each search cycle:

```text
Query
  ↓
┌───────────────────────────────┐
│ Reference parser              │
│                               │
│ Lexical search                │
│                               │
│ Semantic vector retrieval     │
└───────────────────────────────┘
          ↓
Candidate fusion
```

Reference matches should have extremely high confidence because they are deterministic.

Lexical and semantic matches should be normalized before fusion.

---

# 29. Semantic Retrieval

Pipeline:

```text
query text
   ↓
active embedding model
   ↓
normalized vector
   ↓
vector search
   ↓
top K chunk matches
   ↓
map chunks → canonical references
```

Each vector hit contains:

```text
chunk
chunk type
verse/span
similarity
```

Multiple matching chunks for the same verse should be collapsed.

---

# 30. Lexical + Semantic Fusion

Initially use a simple rank-fusion strategy rather than trying to directly add incompatible raw scores.

Candidate signals:

```text
semantic rank
lexical rank
reference parser confidence
chunk type
query window
```

Reciprocal Rank Fusion is a reasonable simple starting point.

Later, learn/calibrate weights from benchmark data.

---

# 31. Candidate Deduplication

Canonical Bible reference is the primary deduplication key.

Matches against:

```text
John 3:16 phrase
John 3:16 sentence
John 3:16 full verse
John 3:16 lexical result
```

should collapse to one primary candidate:

```text
John 3:16
```

while preserving supporting evidence internally.

Structure:

```ts
interface VerseCandidate {
  reference: CanonicalReference

  evidences: RetrievalEvidence[]

  currentScore: number
}
```

---

# 32. Dynamic Verse Range Suggestions

Do not index all possible verse ranges.

Instead:

```text
retrieve strong atomic hits
       ↓
group by book/chapter
       ↓
detect adjacency
       ↓
generate nearby candidate spans
       ↓
rerank dynamically
```

Example:

```text
Romans 8:28
Romans 8:29
Romans 8:30
```

may generate:

```text
Romans 8:28–29
Romans 8:28–30
```

Dynamic range candidates should initially be bounded, e.g. maximum:

```text
2–5 verses
```

Candidate range text can be concatenated and embedded on demand.

Cache dynamically generated range embeddings for the duration of the session if repeatedly needed.

---

# 33. Translation Search Strategy

Distinguish:

```text
display_translation
search_translation(s)
```

Initial default:

```text
search current display translation
```

Later:

```text
search multiple installed translations
    ↓
collapse results by canonical reference
```

Cross-translation agreement can become a ranking signal.

Example:

```text
KJV → John 3:16
NIV → John 3:16
French LSG → John 3:16
```

strongly reinforces:

```text
JOHN 3:16
```

The displayed scripture can still come from whichever translation the user selected.

---

# 34. Multilingual Embeddings

Embedding model compatibility should be enforced.

Do not generate an index for a Bible language unsupported by the model.

Prefer multilingual models for installations where multilingual use is enabled.

A cross-lingual embedding model allows:

```text
French transcript
     ↓
English Bible embedding
     ↓
same semantic space
```

but native-language retrieval may still outperform direct cross-language matching.

Eventually support:

```text
spoken French
    ↓
search French Bible
    ↓
canonical reference
    ↓
display English Bible
```

---

# 35. Language State

Separate:

```text
UI language

spoken language

Bible language

embedding model language capability
```

Do not couple them.

Speech settings:

```text
Auto Detect
English
French
Spanish
...
```

If the user explicitly selects a language, avoid constantly overriding it with automatic detection.

Automatic language detection should be temporally smoothed rather than decided independently per short segment.

---

# 36. Suggestion Temporal Ranking

Each canonical reference gets persistent state.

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

A simple exponentially weighted score may initially be sufficient:

```text
newSmoothedScore =
    alpha × newScore
  + (1-alpha) × oldScore
```

Exact weighting should be tuned empirically.

---

# 37. Hysteresis

Use separate thresholds for:

```text
promotion
```

and:

```text
removal
```

Conceptually:

```text
show candidate above 0.75

once visible,
allow it to remain until below 0.60
```

Actual values must be calibrated per embedding model.

Raw cosine thresholds should not be assumed comparable between models.

---

# 38. Suggestion Presentation State

Do not directly bind visible cards to retrieval state.

Create a presentation lifecycle:

```text
hidden
visible
grace_period
interacting
recent
```

Rules:

### Minimum dwell

Once shown, keep a card visible for a minimum amount of time.

### Retrieval refresh

If subsequent searches support the same verse, refresh its freshness state.

### Decay

If support stops, begin card decay.

### Hover/focus protection

If the operator:

```text
hovers
focuses
clicks
opens context menu
```

the card must not disappear.

### Recent suggestions

Maintain a small recent-history escape hatch for accidentally missed results.

---

# 39. Suggestion Progress Bar

Retain the existing subtle disappearing progress bar.

Change its meaning from:

```text
fixed countdown since appearance
```

to:

```text
freshness / decay indicator
```

Behavior:

```text
suggestion appears
      ↓
minimum dwell
      ↓
support declines
      ↓
progress bar begins draining
      ↓
new supporting result arrives
      ↓
decay is cancelled/refreshed
```

Avoid abrupt visual resets.

The bar should smoothly communicate that a suggestion is becoming stale.

Hover or keyboard interaction pauses decay.

---

# 40. Rank Stability

Avoid cards continuously swapping positions.

Visible candidates receive a small incumbency advantage.

A new candidate must meaningfully outperform an existing one before displacing it.

This should reduce:

```text
A B C
↓
B A C
↓
A C B
```

visual jitter.

---

# 41. Semantic Text Search

The manual semantic search feature should reuse the exact same retrieval infrastructure.

User enters:

```text
"God works difficult situations for good"
```

Pipeline:

```text
text
 ↓
ReferenceParser
LexicalSearch
SemanticSearch
 ↓
CandidateFusion
 ↓
results
```

Difference from live suggestions:

```text
no temporal smoothing

no VAD

no utterance assembly

no suggestion decay
```

Manual search results remain static until the query changes.

---

# 42. Search Filters

Semantic search should eventually support filters such as:

```text
Bible translation
book
Old/New Testament
maximum number of results
minimum calibrated confidence
```

For live suggestions, keep filters minimal to preserve operator simplicity.

---

# 43. Similarity Threshold UX

Do not expose raw cosine values as the normal user setting.

Expose:

```text
Suggestion sensitivity

Low
Normal
High
```

Map those internally to model-specific calibrated thresholds.

Advanced settings may expose numerical thresholds for testing/debugging.

---

# 44. Model Download UX

Model states:

```text
NOT_INSTALLED
DOWNLOADING
INSTALLED
LOADING
READY
ERROR
```

Show:

```text
model name
tier
download size
supported languages
estimated hardware class
```

Users can install multiple models but only one transcription model and one embedding model need be active at once.

---

# 45. Model Cache

Create a common model-management subsystem:

```ts
interface ModelManager {
  install(modelId: string): Promise<void>

  uninstall(modelId: string): Promise<void>

  getStatus(modelId: string): ModelStatus

  load(modelId: string): Promise<void>

  unload(modelId: string): Promise<void>
}
```

Both transcription and embedding models should use the same high-level management concepts.

---

# 46. Background Jobs

Long-running operations must not block the renderer.

Tasks include:

```text
Bible import
text segmentation
embedding generation
vector indexing
model download
model verification
```

Use worker threads / dedicated processes as appropriate.

The UI should receive progress events.

Example:

```text
Indexing NIV using Balanced Semantic Model

18,420 / 31,102 verses
59%
```

---

# 47. Crash/Resume Behavior

Indexing should be resumable.

Do not restart an entire Bible embedding process after application termination.

Track:

```text
model
Bible version
index state
last processed batch
```

Batch commits.

On restart:

```text
detect incomplete index
    ↓
resume
```

---

# 48. Index Versioning

Every generated index must be tied to:

```text
Bible version/content hash
embedding model
model version
normalization version
chunking algorithm version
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

If chunking logic changes, VersAI knows the old index is stale.

---

# 49. Schema Migration Strategy

Use explicit SQLite migrations.

Avoid deleting old indexes immediately when upgrading.

Possible flow:

```text
old index remains active
    ↓
new index builds
    ↓
new index validated
    ↓
atomic switch
    ↓
old index removed
```

This is especially important once users depend on live suggestions during services.

---

# 50. Performance Targets

Define concrete service-level targets before optimization.

Initial suggested targets:

### Audio → transcript update

Target perceived latency:

```text
< 1 second where hardware allows
```

### Transcript update → search results

Target:

```text
< 150–300 ms
```

for semantic + lexical retrieval on normal hardware.

### UI update

Target:

```text
effectively immediate after retrieval
```

### Bible semantic search

Target:

```text
< 250 ms
```

for typical query.

Actual achievable numbers should be benchmarked across:

```text
low-end laptop
mid-range laptop
modern high-end laptop
```

---

# 51. Benchmark Corpus

Build a VersAI-specific retrieval benchmark.

Categories:

### Exact quotations

```text
"For God so loved the world..."
→ John 3:16
```

### Paraphrases

```text
"God gave His Son because He loved humanity."
→ John 3:16
```

### Concepts

```text
"We shouldn't worry about tomorrow."
→ Matthew 6:34
```

### Sermon language

```text
"God can turn difficult circumstances toward His purpose."
→ Romans 8:28
```

### Cross-verse ideas

```text
"Nothing in creation can separate us from God's love."
→ Romans 8:38–39
```

### Noisy transcription

Include:

```text
misheard words
missing words
incorrect homophones
broken phrase boundaries
```

### Multilingual queries

Where translations/models support them.

---

# 52. Retrieval Metrics

Track:

```text
Recall@1
Recall@3
Recall@5
MRR
false suggestion rate
```

For live speech also measure:

```text
time-to-first-correct-suggestion

suggestion stability

number of incorrect visible cards

average visible lifetime

rank jitter
```

The live metrics are at least as important as static retrieval accuracy.

---

# 53. End-to-End Audio Benchmark

Record realistic speech samples.

Run:

```text
audio recording
    ↓
transcription model
    ↓
stabilizer
    ↓
retrieval
    ↓
suggestions
```

Do not benchmark embeddings only against perfect text.

Compare combinations such as:

```text
Fast STT + Fast embedding

Fast STT + Accurate embedding

Accurate STT + Fast embedding

Accurate STT + Accurate embedding
```

This determines where extra compute actually provides the most benefit.

---

# 54. Logging and Diagnostics

Provide structured internal events:

```text
audio event
VAD event
transcript hypothesis
stabilized transcript
query generated
semantic matches
lexical matches
reference matches
candidate fusion
candidate promotion/removal
```

A development/debug panel should make these observable.

Do not expose all of this in production UI by default.

---

# 55. Privacy

Local mode:

```text
microphone audio stays on device
transcription stays on device
Bible search stays on device
```

Make this explicit to users.

Do not retain raw microphone recordings unless the user explicitly enables recording.

Diagnostic logging should avoid storing full transcript content unless debug logging is enabled.

---

# 56. Future Online Provider Interface

Design now, implement later:

```ts
interface LiveSuggestionProvider {
  start(config: SuggestionSessionConfig): Promise<void>;

  pushAudio(chunk: AudioChunk): Promise<void>;

  onTranscript(callback: ...): void;

  onSuggestions(callback: ...): void;

  stop(): Promise<void>;
}
```

Implementations:

```text
LocalSuggestionProvider
RemoteSuggestionProvider
```

Remote mode may send audio to the VersAI backend and receive streamed suggestion events.

The UI should not care which provider is active.

---

# 57. Future LLM Reranking

Not required for v1.

Possible later pipeline:

```text
semantic + lexical retrieval
      ↓
top 10–20 candidates
      ↓
small reranker / LLM
      ↓
top candidates
```

Only add this if benchmarked improvements justify:

```text
latency
memory
compute
complexity
```

For local use, a compact cross-encoder may ultimately be more appropriate than a general LLM.

---

# 58. Proposed Implementation Phases

## Phase 1 — Database and Bible Import

Implement:

- canonical Bible schema;
- Bible versions;
- verses;
- Unicode normalization;
- locale-aware segmentation;
- chunks;
- canonical text deduplication;
- import state;
- resumable background jobs.

Deliverable:

```text
Bible can be imported,
displayed,
normalized,
segmented,
and inspected.
```

---

## Phase 2 — Embedding Infrastructure

Implement:

- model manifests;
- ModelManager;
- Transformers.js embedding runtime;
- primary model selection;
- embedding generation;
- vector-index abstraction;
- versioned raw vector artifact plus SQLite metadata/row mapping;
- exact in-memory typed-array implementation;
- optional `sqlite-vec` fallback only if benchmark-required;
- index versioning;
- resumable indexing.

Deliverable:

```text
Imported Bible can be semantically indexed.
```

---

## Phase 3 — Manual Semantic Search

Implement:

- query embedding;
- vector search;
- result mapping;
- FTS5 search;
- hybrid fusion;
- translation filters;
- search UI.

Deliverable:

```text
User can type:
"God works everything for good"

and receive useful scripture results.
```

This phase validates retrieval independently of audio.

---

## Phase 4 — Reference Parser

Implement:

- canonical references;
- English book aliases;
- chapter/verse patterns;
- spoken number parsing;
- verse ranges;
- deterministic lookup;
- integration with manual search.

Deliverable:

```text
"Romans chapter eight verse twenty eight"
```

resolves immediately and exactly.

---

## Phase 5 — Audio Capture

Implement:

- microphone enumeration;
- microphone selection;
- permission handling;
- AudioWorklet;
- PCM pipeline;
- input level display;
- configurable browser audio processing.

Deliverable:

```text
VersAI can reliably consume live microphone PCM.
```

---

## Phase 6 — Local Transcription

Implement:

- transcription-model manifests;
- Transformers.js Whisper runtime;
- model downloading/loading;
- rolling audio buffer;
- transcript events;
- timestamps where available.

Deliverable:

```text
Selected microphone produces continuously updating local transcription.
```

---

## Phase 7 — Transcript Stabilization

Implement:

- overlapping retranscription;
- committed/provisional text;
- rolling transcript state;
- word/timestamp retention;
- bounded audio context.

Deliverable:

```text
Later context may revise recent words without destabilizing old transcript state.
```

---

## Phase 8 — VAD and Adaptive Utterances

Implement:

- VAD;
- pause timing;
- adaptive pause baseline;
- utterance assembler;
- query-generation triggers;
- rolling text windows.

Deliverable:

```text
Different speaking styles no longer depend on rigid pause thresholds.
```

---

## Phase 9 — Live Retrieval

Connect:

```text
live transcript
→ reference parser
→ lexical search
→ semantic search
→ candidate fusion
```

Deliverable:

```text
Speaking naturally produces live scripture candidates.
```

---

## Phase 10 — Temporal Ranking

Implement:

- persistent candidate states;
- exponentially smoothed scores;
- promotion thresholds;
- removal thresholds;
- hysteresis;
- candidate deduplication;
- adjacent/range expansion.

Deliverable:

```text
Suggestions remain relevant and don't rapidly flicker.
```

---

## Phase 11 — Suggestion UX

Implement:

- stable suggestion cards;
- freshness progress bar;
- minimum dwell time;
- hover/focus pause;
- rank hysteresis;
- recent suggestions;
- click-to-display;
- keyboard navigation.

Deliverable:

```text
Operator can confidently interact with live suggestions.
```

---

## Phase 12 — Multilingual Foundations

Implement:

- language tags;
- multilingual model metadata;
- localized book aliases;
- language-aware segmentation;
- localized reference parsing framework;
- compatible-model validation.

Initially ship only whichever languages are fully tested.

Deliverable:

```text
Adding another language no longer requires changing core retrieval architecture.
```

---

# 59. MVP Cut Line

For the first genuinely usable release, I would require:

```text
✓ Bible import
✓ normalized/chunked Bible data
✓ one production-quality embedding model
✓ vector retrieval
✓ FTS5 retrieval
✓ semantic text search
✓ English reference parser
✓ local Whisper transcription
✓ microphone selection
✓ rolling transcription context
✓ basic VAD
✓ live semantic/reference/lexical retrieval
✓ temporal suggestion smoothing
✓ stable card UX
✓ progress-bar decay
```

I would postpone:

```text
multiple search translations simultaneously
cross-language retrieval
custom third-party models
whisper.cpp backend
remote/server mode
LLM reranking
automatic model benchmarking
adaptive per-speaker learned profiles
advanced passage-range reranking
```

The abstractions should support them, but they should not delay the first polished local release.

---

# 60. Recommended Initial Technology Stack

```text
Desktop
Electron
React / existing VersAI UI stack

Audio
navigator.mediaDevices
Web Audio API
AudioWorklet

Local model inference
@huggingface/transformers

Transcription
Whisper-family ONNX models

Embeddings
Sentence-transformer / retrieval models via Transformers.js

Storage
SQLite relational metadata + versioned raw vector sidecar

Lexical search
SQLite FTS5

Vector search
exact in-memory typed-array search first
sqlite-vec only if benchmark-required
behind VectorIndex

Background work
Worker threads / dedicated inference workers

Localization
BCP 47 language tags
Intl.Segmenter
standard UI i18n framework
```

---

# 61. Important Internal Interfaces

The following interfaces should be considered first-class architectural boundaries:

```text
AudioInput

VoiceActivityDetector

TranscriptionEngine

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
```

Avoid introducing an abstraction merely because it appears on this list; some can initially be lightweight classes. The key goal is to prevent model/runtime/storage details from bleeding into the UI and retrieval logic.

---

# 62. First Development Milestone

The first milestone I would target is deliberately **not live transcription**.

Build this end-to-end first:

```text
Import Bible
      ↓
normalize
      ↓
segment
      ↓
generate chunks
      ↓
embed
      ↓
SQLite vector index
      ↓
FTS5
      ↓
reference parser
      ↓
text box
      ↓
hybrid search results
```

Once that retrieval subsystem is excellent, microphone transcription simply becomes another producer of text queries.

This lets you independently tune:

```text
Bible representation
embedding model
chunk strategy
hybrid ranking
thresholds
range handling
```

without audio/transcription noise obscuring retrieval problems.

Only after that should the second milestone be:

```text
microphone
→ transcription
→ same RetrievalEngine
```

That separation will make development and benchmarking substantially easier.

---

# 63. Definition of Success for v1

The first live-suggestion release is successful if an operator can:

1. import an installed Bible;
2. download an appropriate local AI model profile;
3. select a microphone;
4. start Live Suggestions;
5. hear a preacher quote, paraphrase, or explicitly reference scripture;
6. receive the expected verse among the first few suggestions quickly enough to be useful;
7. click or keyboard-select that suggestion without UI movement interfering;
8. search scripture semantically using ordinary natural-language text;
9. perform the entire workflow without an internet connection.

Most importantly, the system should feel like an **assistant that quietly anticipates the operator**, rather than a stream of unstable AI guesses.

That should be the quality bar for the first production version of VersAI Live Suggestions.
