# VersAI AI Platform — Overarching Feature Architecture & Data Model

## 1. Purpose

VersAI should evolve beyond a collection of isolated AI features into a unified **AI-assisted live presentation, service intelligence, and ministry knowledge platform**.

The product should understand a service at multiple levels:

- what is currently being spoken or sung;
- what content should be presented;
- what has happened throughout the service;
- who participated;
- what topics, scriptures, songs, and presentations were involved;
- how services relate to each other over time;
- what useful knowledge can be extracted from the organisation’s accumulated service history.

The AI architecture should therefore be designed as a layered system rather than as independent feature implementations.

At a high level:

```text
                       VersAI AI PLATFORM

                 ┌────────────────────────┐
                 │   KNOWLEDGE & ASSISTANT │
                 │                        │
                 │ Archive                │
                 │ Graph                  │
                 │ Search                 │
                 │ AI Assistant           │
                 │ Insights               │
                 └───────────▲────────────┘
                             │
                 ┌───────────┴────────────┐
                 │  SERVICE INTELLIGENCE  │
                 │                        │
                 │ Topics                 │
                 │ Service state          │
                 │ Timeline               │
                 │ Notes                  │
                 │ Speaker adaptation     │
                 │ Planning context       │
                 └───────────▲────────────┘
                             │
                 ┌───────────┴────────────┐
                 │   LIVE AI ENGINES      │
                 │                        │
                 │ Transcription          │
                 │ Scripture retrieval    │
                 │ Lyric tracking         │
                 │ Audio analysis         │
                 │ Presentation tracking  │
                 └───────────▲────────────┘
                             │
                        LIVE SERVICE
```

The lower layers should remain fast and largely deterministic.

The higher layers can increasingly rely on semantic models, local SLMs, cloud LLMs, graph analysis, and longer-term reasoning.

---

# 2. Broad AI Feature Classes

VersAI AI features can be grouped into five broad classes:

1. **Live Perception & Understanding**
2. **Presentation Intelligence & Automation**
3. **Service Intelligence**
4. **AI-Assisted Content Authoring**
5. **Knowledge, Archive & Organisational Intelligence**

These categories should define both product organization and technical architecture.

---

# 3. Live Perception & Understanding

This class contains the AI systems that interpret what is happening during a service in real time.

These engines produce structured observations rather than directly controlling the presentation.

## 3.1 Live Transcription

Capture microphone or mixer audio and produce a continuously evolving transcript.

Capabilities:

- local transcription;
- remote/server transcription;
- partial and committed transcript events;
- word or segment timestamps;
- language detection;
- multilingual transcription;
- transcription context/prompting;
- church-specific vocabulary;
- current-song vocabulary;
- current-scripture vocabulary;
- transcript correction through overlapping context.

The transcript should be visible to the operator and also act as input to higher-level AI systems.

---

## 3.2 Transcript Stabilization

Local and remote ASR systems may revise recent text as additional context becomes available.

VersAI should distinguish:

```text
committed transcript
+
provisional transcript
```

A dedicated transcript stabilizer should reconcile overlapping hypotheses and retain a stable historical transcript while permitting recent words to change.

---

## 3.3 Voice Activity & Speech Timing

Voice Activity Detection should distinguish:

```text
speech
silence
non-speech audio
```

This supports:

- adaptive transcription windows;
- speaker pause modelling;
- utterance segmentation;
- service-state recognition;
- clip boundary detection.

Pause thresholds should adapt to the speaker rather than relying on rigid global durations.

---

## 3.4 Speaker Diarization

Post-service or optionally during live processing:

```text
Speaker 1
Speaker 2
Speaker 3
```

should be identified as separate speech streams.

Diarization asks:

> Who spoke when?

It does not initially require identifying the actual person.

This becomes the basis for speaker-level transcript segmentation.

---

## 3.5 Speaker Recognition

Speaker embeddings can be extracted from sufficiently clean speech segments.

These embeddings enable organisation-level matching:

```text
Unknown Speaker 3
        ↓
speaker similarity
        ↓
Possible match:
Pastor David
```

The system should distinguish:

- speaker diarization;
- speaker verification;
- confirmed speaker identity.

Identity merging should generally require user confirmation.

---

## 3.6 Audio Fingerprinting

Audio fingerprints provide a separate identity signal from speaker recognition.

They answer:

> Is this the same underlying recording?

Use cases include:

- detecting replayed sermon recordings;
- identifying reused audio;
- detecting duplicate media;
- linking services containing the same recorded content.

The system should distinguish:

```text
same person
same recording
same spoken content
```

as three separate relationships.

---

## 3.7 Musical Audio Analysis

Live music can produce additional observations beyond transcription.

Possible features include:

- chroma/HPCP;
- key estimation;
- tempo;
- beat positions;
- onset detection;
- musical section similarity;
- transposition-aware matching;
- sequence alignment against reference recordings.

These signals primarily support worship-song tracking when lyrics alone become ambiguous.

---

# 4. Presentation Intelligence & Automation

This class converts live observations into useful presentation actions.

Its guiding principle should be:

> AI anticipates; the operator remains authoritative.

Automation should be configurable.

---

## 4.1 Live Scripture Suggestions

Transcribed speech is matched against installed Bible content through:

- deterministic reference parsing;
- lexical search;
- semantic vector search;
- adjacent-passage detection;
- candidate fusion;
- temporal smoothing.

The operator receives stable scripture suggestions that can be quickly displayed.

---

## 4.2 Semantic Scripture Search

The same indexing and retrieval infrastructure supports manual natural-language search.

Example:

```text
"God working difficult circumstances for good"
```

returns semantically relevant scriptures.

This becomes a foundational retrieval engine for many other Bible-specific features.

---

## 4.3 Adaptive Lyric Following

VersAI tracks the live position within a song.

The internal model should understand:

```text
song
→ section
→ slide
→ lyric line
```

rather than treating lyrics as one fixed linear slide sequence.

The tracker combines:

- STT lexical matching;
- semantic similarity;
- current song structure;
- prior position;
- repeat likelihood;
- global reacquisition;
- optional musical audio features.

---

## 4.4 Ad-Lib Awareness

Spontaneous ad libs should be treated as a normal song state.

Possible states:

```text
TRACKING
AD_LIB
INSTRUMENTAL
UNCERTAIN
REACQUIRING
```

When an ad lib occurs, VersAI should retain its last confident section state rather than incorrectly forcing the audio onto the nearest known lyric.

---

## 4.5 Instrumental Tracking

During instrumental passages, transcription may provide no useful information.

Musical features can maintain section-level understanding.

For example:

```text
Section: BRIDGE
Confidence: High

Exact lyric line: Unknown
Mode: INSTRUMENTAL
```

This enables lyric following even when vocals temporarily stop.

---

## 4.6 Predictive Slide Queue

Rather than merely displaying the current slide, VersAI can predict likely upcoming presentation states.

For worship:

```text
Repeat Chorus
Bridge
Verse 2
Outro
```

For scripture:

```text
continue reading
expand passage
related passage
```

For presentations:

```text
next likely slide
relevant previously used slide
```

---

## 4.7 Automation Modes

Presentation automation should support graduated trust.

Possible modes:

```text
Suggestions Only
Auto-select
Auto-display
```

A human operator action should always override AI state.

Manual navigation should temporarily re-anchor the corresponding AI tracker.

---

# 5. Service Intelligence

The Service Intelligence layer maintains a persistent understanding of what is happening across the entire service.

This is the bridge between real-time AI and the long-term knowledge system.

> **Scoped 2026-08-22 → Epic 38 / VRS-218–VRS-227.** The first delivery covers retained transcript
> evidence, replay/evaluation, service-phase recognition, a correctable actual timeline, planned-versus-
> actual alignment, temporal sermon topics, evidence-linked facts/moments, reviewed hierarchical notes,
> a Service Review workspace, and a combined release gate. Speaker diarization, recognition, and
> adaptation remain a later identity-aware epic; cross-service search and the knowledge graph consume
> Epic 38 outputs later.

---

## 5.1 Service State Recognition

VersAI should infer high-level service phases such as:

```text
PRE_SERVICE
WORSHIP
PRAYER
ANNOUNCEMENTS
OFFERING
SERMON
COMMUNION
MINISTRY
OTHER
```

Different AI systems can then change priority automatically.

Example:

```text
WORSHIP

Lyric tracking          HIGH
Music analysis          HIGH
Scripture suggestions   LOW
```

versus:

```text
SERMON

Scripture suggestions   HIGH
Topic tracking          HIGH
Lyric tracking          OFF
```

Initial classification can use rules and embeddings.

A local SLM or remote LLM can later resolve ambiguous states.

---

## 5.2 Sermon Topic Detection

VersAI should maintain evolving topic state across longer transcript windows.

Possible signals:

```text
recent transcript embeddings
known topic taxonomy
scripture usage
repeated terminology
LLM/SLM consolidation
```

Topics should be temporally scoped.

Example:

```text
18:05–26:40
Faith

26:40–33:10
Patience

33:10–41:20
God's promises
```

---

## 5.3 Service Timeline

Because VersAI receives timestamped events, it can build an automatic service timeline.

Example:

```text
10:02–10:09 Worship
10:09–10:15 Prayer
10:15–10:18 Scripture Reading
10:18–10:54 Sermon
10:54–11:04 Ministry
```

The timeline should combine:

- system events;
- operator actions;
- service-state inference;
- song events;
- scripture events;
- speaker events;
- presentation events.

---

## 5.4 Automatic Notes

Recorded or live transcripts can be periodically summarized.

Notes should include:

- key sermon points;
- topics;
- referenced scriptures;
- action items;
- service observations;
- key quotes.

Summarization should be hierarchical.

Example:

```text
5-minute transcript chunks
        ↓
chunk summaries
        ↓
sermon summary
        ↓
service notes
```

Scripture lists and other factual entities should preferably come from VersAI’s structured event history rather than from LLM generation.

---

## 5.5 Speaker Adaptation

VersAI should learn measurable speaker-specific patterns over time.

Examples:

- speaking rate;
- pause distribution;
- language use;
- preferred Bible translation;
- commonly referenced books;
- quotation style;
- sermon duration;
- frequently discussed topics.

These should primarily be statistical observations rather than generated personality descriptions.

They can improve:

- pause detection;
- transcription context;
- scripture retrieval priors;
- translation selection;
- service-state inference.

---

## 5.6 Service Plan Awareness

A service can have both:

```text
planned structure
```

and:

```text
actual structure
```

VersAI should understand both.

This enables:

- plan-aware presentation assistance;
- recognition of deviations;
- automatic timeline comparison;
- later organisational analytics.

---

# 6. AI-Assisted Content Authoring

This class helps users prepare content before or after services.

These workflows are generally less latency-sensitive and therefore can use local SLMs or cloud LLMs more freely.

---

## 6.1 Automatic Lyric Formatting

Users can paste raw lyric text and ask VersAI to structure it.

The AI can infer:

- line breaks;
- rhyme-aware grouping;
- repeated phrases;
- verses;
- choruses;
- bridges;
- tags;
- projection-friendly slide boundaries.

The generated output remains fully editable.

Required actions:

```text
Accept
Edit
Reformat
Revert
```

AI formatting must not silently rewrite lyrics.

A deterministic validator should confirm that input text was only rearranged unless the user explicitly requested editing.

---

## 6.2 Presentation Assistant

The assistant can help construct or modify presentation content using current context.

Possible requests:

```text
"Find a scripture for this topic."

"Create a slide for this announcement."

"Show the verse he referenced five minutes ago."

"Find the chorus of the current song."

"Bring up slides related to faith."
```

The assistant should orchestrate deterministic VersAI tools rather than relying entirely on model memory.

---

## 6.3 Future Content Generation

Possible later authoring capabilities:

- service-plan generation;
- sermon-note formatting;
- automatic slide suggestions;
- announcement formatting;
- theme-aware media recommendations;
- service recap generation.

---

# 7. Knowledge, Archive & Organisational Intelligence

This is the capstone layer of VersAI.

Each service contributes structured knowledge to a continuously growing organisational data mine.

The accumulated corpus becomes:

- searchable;
- graph-queryable;
- AI-queryable;
- visually explorable;
- suitable for cross-service insights.

---

## 7.1 AI-Searchable Service Archive

Every service may contribute:

```text
recordings
transcripts
speakers
topics
scriptures
songs
presentations
notes
timelines
service plans
AI insights
```

Users should be able to query naturally:

> When did Pastor David teach about faith and Abraham?

> Show all services where Romans 8 was used.

> Find sermons where forgiveness and reconciliation were discussed together.

> Which songs usually accompany services focused on healing?

Search should combine:

```text
structured SQL filters
+
graph traversal
+
lexical retrieval
+
semantic vector search
+
optional LLM synthesis
```

---

## 7.2 Dynamic Knowledge Graph

The accumulated service archive should be represented as a derived knowledge graph.

Possible nodes:

```text
Organisation
Service
Speaker
Topic
Scripture
Song
Sermon
Presentation
Note
Transcript Segment
Service Plan
Media
Insight
```

Possible edges:

```text
SPOKE_AT
DISCUSSED
REFERENCED
QUOTED
DISPLAYED
SANG
PLANNED_FOR
RELATED_TO
FOLLOWED_BY
MENTIONED_IN
OCCURRED_DURING
SUPPORTED_BY
DERIVED_FROM
```

The graph should remain dynamically filterable by:

- organisation;
- location;
- speaker;
- service;
- time range;
- topic;
- scripture;
- song.

---

## 7.3 Mind-Map Style Exploration

The graph should support an interactive visual interface.

Possible modes:

```text
2D mind map
graph network
timeline-linked graph
future 3D exploration
```

Examples:

Selecting a speaker:

```text
                   Faith
                     │
       Prayer ── Pastor A ── Grace
                     │
                Romans 8
```

Selecting a service:

```text
                Sunday Service
                 /     |      \
            Sermon   Worship   Notes
             /  \
         Faith   Healing
         /          \
   Romans 4       Isaiah 53
```

Selecting a topic:

```text
                      Faith
                /       |       \
           Pastor A  Pastor B  Pastor C
                |
             Service
                |
            Romans 4
```

The graph should visually evolve based on selected time periods and filters.

---

## 7.4 AI Presentation / Ministry Assistant

The capstone AI assistant should query the structured knowledge system.

It should not treat the entire archive as raw prompt context.

Example query:

> What has Pastor David taught about faith this year?

Possible execution:

```text
Speaker = Pastor David
        ↓
services this year
        ↓
topic occurrences ≈ Faith
        ↓
relevant transcript chunks
        ↓
scriptures + notes + timelines
        ↓
LLM synthesis
```

Responses should link back to evidence.

---

## 7.5 Bible Study Mode

Bible Study Mode can combine:

- installed Bible text;
- semantic scripture retrieval;
- related passages;
- service archives;
- historical sermon references;
- optional LLM reasoning.

Example:

> How has Romans 8:28 been taught across our organisation?

VersAI could retrieve:

- all relevant services;
- speakers;
- transcript segments;
- related scriptures;
- notes;
- topic relationships.

This makes Bible Study Mode an organisational knowledge feature rather than only a general-purpose Bible chatbot.

---

## 7.6 AI Clip Discovery

Timestamped recordings and transcript segments enable automatic media discovery.

Users could search:

> Find the moment he talked about God's purpose in adversity.

Pipeline:

```text
query
  ↓
semantic transcript retrieval
  ↓
matching timestamp
  ↓
context expansion
  ↓
audio clip
```

AI can also identify candidate clips automatically based on:

- key sermon points;
- memorable quotes;
- major topic transitions;
- scripture quotations;
- ministry moments;
- high-interest segments.

These should be presented as suggested clips for media-team review.

---

## 7.7 Video Matching

If video is available and aligned with the same service clock:

```text
audio timestamp
      ↓
video timestamp
      ↓
matching video clip
```

This enables semantic video search without requiring video understanding for every query.

Audio/transcript timestamps provide the initial indexing layer.

---

## 7.8 Cross-Service Pattern Discovery

As the archive grows, VersAI can derive organisation-level insights.

Examples:

```text
topics frequently discussed together

scriptures frequently paired

songs commonly used around certain themes

speaker-topic affinities

recurring sermon series

evolution of topics over time

frequently revisited passages

similar service structures

planned vs actual service differences
```

These should primarily be graph/data-derived insights.

An LLM may explain the results but should not invent them.

---

## 7.9 Scoped Remaining AI Roadmap

> **Scoped 2026-08-30 → Epics 44–49 / VRS-267–VRS-312.** These epics complete the currently described local AI
> roadmap after Service Understanding. Epic numbers 39–43 are used by the intervening production, distribution,
> scripture-acquisition, planning-integration, and cloud-client roadmaps.

The delivery order is:

```text
Epic 38 reviewed service evidence
        ↓
Epic 44 local archive + cross-service retrieval
        ├──────────────→ Epic 45 speaker perception + reviewed identity
        ↓
Epic 46 derived knowledge graph + statistical insights
        ↓
Epic 47 evidence-linked Ministry Assistant + Bible Study

Epic 44 + retained media ──→ Epic 48 media + clip discovery

Specialist scripture/lyric engines + service state + archive
        └──────────────→ Epic 49 contextual presentation intelligence
```

Architecture decisions:

1. **Archive authority and vectors** — relational retained evidence is authoritative. Canonical embedding vectors and
   their model/content hashes remain persisted and rebuildable. VRS-268 benchmarks exact bounded in-memory matrices,
   SQLite-vector search, and disposable ANN sidecars by scale/platform; a sidecar never becomes the only copy.
2. **Speaker boundary** — diarization starts post-service over explicitly retained recordings and produces anonymous
   clusters. Identity is reviewed. Recognition is a separate opt-in biometric capability with unknown-speaker
   rejection, secure local templates, revocation, complete deletion, and no automatic acceptance.
3. **Graph boundary** — the graph is a versioned, rebuildable projection. Typed edges retain record level, temporal
   scope, method, confidence, and evidence. Relational adjacency is the first storage profile unless measurement
   justifies another engine.
4. **Assistant boundary** — the assistant orchestrates registered read-only archive, graph, and Bible tools rather
   than receiving the whole archive as raw context. Claims bind citations before prose rendering; unsupported,
   contradictory, deleted, or unauthorized evidence produces uncertainty or abstention. It has no write or Live tools.
5. **Media boundary** — transcript/service evidence locates media through measured piecewise clock maps. Suggestions
   are reviewed, edits are non-destructive, rights/consent are explicit, and no clip is uploaded or published
   automatically.
6. **Presentation boundary** — specialist scripture and lyric engines remain authoritative for their domains. General
   contextual cues ship suggestion-only first. Prefetch, Auto-select, and Auto-display are calibrated and capability-
   gated independently, use ordinary commands, fail closed, and always yield to manual action.

Automatic background/image generation remains shelved outside these epics. It requires a separate image runtime,
licensing/resource/safety evaluation, explicit review workflow, and evidence that it provides enough operator value.

---

# 8. Core Data Model Principles

The data model should support all AI layers without making the knowledge graph itself the source of truth.

The core principle is:

> The service event history is authoritative.  
> The graph is a derived interpretation of that history.

---

# 9. Data Levels

Every piece of AI-derived information should belong to one of three conceptual levels.

## 9.1 Level 1 — Raw / Factual

Examples:

```text
recording exists
audio timestamp
transcript text
slide displayed
song played
verse displayed
operator action
speaker assignment
service start time
```

These represent directly observed or user-entered facts.

---

## 9.2 Level 2 — Interpreted

Examples:

```text
topic detected
scripture quotation identified
service phase inferred
speaker cluster identified
ad-lib detected
song section inferred
```

These are AI/system interpretations of factual data.

---

## 9.3 Level 3 — Synthesized

Examples:

```text
sermon summary
service summary
speaker tendencies
cross-service patterns
AI notes
generated insights
suggested graph relationships
```

These depend on lower-level data and should always be regenerable.

---

# 10. Organisation

```text
organisations
-------------
id
name
created_at
```

Future hosted deployments may support organisation-wide synchronization.

---

# 11. Services

`Service` is the primary aggregate for the service archive.

```text
services
--------
id
organisation_id
title
service_type
scheduled_start
actual_start
actual_end
status
location_id
primary_language
created_at
```

Examples:

```text
Sunday Service
Midweek Service
Prayer Meeting
Conference Session
Bible Study
Special Program
```

---

# 12. Service Plans

```text
service_plan_items
------------------
id
service_id
position
item_type
title
planned_start
planned_duration
linked_resource_type
linked_resource_id
notes
```

This represents intended structure.

Actual service events remain separately recorded.

---

# 13. Service Events

The service should be represented as a timestamped event stream.

```text
service_events
--------------
id
service_id
event_type
started_at
ended_at
source
confidence
payload_json
parent_event_id
```

Example event types:

```text
TRANSCRIPT_SEGMENT
SCRIPTURE_DETECTED
SCRIPTURE_DISPLAYED
SONG_STARTED
SONG_SECTION_CHANGED
SONG_ENDED
SLIDE_DISPLAYED
SERVICE_STATE_CHANGED
TOPIC_DETECTED
SPEAKER_CHANGED
OPERATOR_ACTION
NOTE_CREATED
PRESENTATION_STARTED
```

This event stream forms the foundation of the timeline.

---

# 14. Audio Recordings

With user permission, full service recordings should be stored locally.

```text
recordings
----------
id
service_id
path
codec
sample_rate
channels
duration_ms
content_hash
created_at
```

The recording becomes the primary evidence source from which future AI analyses can be regenerated.

Audio should generally be stored in a compressed archival format rather than raw PCM.

---

# 15. Transcript Sessions

```text
transcript_sessions
-------------------
id
service_id
recording_id
started_at
ended_at
language
provider
model
```

---

# 16. Transcript Segments

```text
transcript_segments
-------------------
id
session_id
speaker_occurrence_id
start_ms
end_ms
text
language
confidence
is_final
```

Segments should be individually:

- searchable;
- embeddable;
- linkable;
- time-addressable.

---

# 17. Optional Word-Level Transcript Data

```text
transcript_words
----------------
segment_id
position
text
start_ms
end_ms
confidence
```

Word-level storage is optional.

The audio recording allows word alignment to be regenerated later if required.

Storage cost is relatively insignificant compared with the recording itself.

---

# 18. Speakers

```text
speakers
--------
id
organisation_id
display_name
metadata
```

Speaker identities should be durable organisation-level entities.

---

# 19. Speaker Occurrences

```text
speaker_occurrences
-------------------
id
service_id
local_speaker_label
speaker_id nullable
start_ms
end_ms
confidence
```

An occurrence may initially remain:

```text
SPEAKER_3
```

before being matched to a known speaker.

---

# 20. Speaker Embeddings

```text
speaker_embeddings
------------------
id
speaker_id nullable
speaker_occurrence_id nullable
model_id
embedding
quality_score
```

Multiple embeddings may contribute to a speaker’s reference profile.

Possible identity merging should be suggested rather than silently assumed.

---

# 21. Speaker Profiles

Derived speaker statistics may include:

```text
speaker_profiles
----------------
speaker_id
preferred_translation_id
average_speaking_rate
pause_profile
language_preferences
updated_at
```

Other behavioural statistics can be maintained separately.

---

# 22. Topics

Topics should be first-class entities.

```text
topics
------
id
canonical_name
description
parent_topic_id
origin
embedding_id
```

Possible origins:

```text
SYSTEM
USER
AI_DISCOVERED
```

---

# 23. Topic Aliases

```text
topic_aliases
-------------
topic_id
language_tag
alias
```

This prevents near-duplicate topic fragmentation.

---

# 24. Topic Occurrences

A topic entity is timeless.

Its occurrence is service-specific.

```text
topic_occurrences
-----------------
id
topic_id
service_id
speaker_id
start_ms
end_ms
confidence
source
```

---

# 25. Scripture Occurrences

Scripture entities remain canonical.

Service-specific usage becomes an occurrence.

```text
scripture_occurrences
---------------------
id
service_id
speaker_id
start_verse_id
end_verse_id
start_ms
end_ms
occurrence_type
confidence
```

Possible types:

```text
EXPLICIT_REFERENCE
QUOTATION
PARAPHRASE
RELATED_SUGGESTION
DISPLAYED
PLANNED
```

A suggestion must never be confused with a scripture actually referenced by the speaker.

---

# 26. Songs

Existing song entities should support:

```text
songs
song_versions
song_sections
lyric_slides
lyric_lines
```

---

# 27. Song Occurrences

```text
song_occurrences
----------------
service_id
song_id
start_ms
end_ms
key
tempo
leader_id
```

Optional:

```text
song_section_occurrences
```

for detailed worship analysis.

---

# 28. Notes

Notes should be independently addressable.

```text
notes
-----
id
service_id
author_id
note_type
content
start_ms
end_ms
linked_entity_type
linked_entity_id
created_at
```

Possible types:

```text
MANUAL
AI_SUMMARY
AI_KEY_POINT
SERMON_NOTE
SERVICE_NOTE
ACTION_ITEM
```

---

# 29. Media Fingerprints

```text
media_fingerprints
------------------
id
recording_id
fingerprint_type
start_ms
end_ms
fingerprint_blob
algorithm_version
```

Possible fingerprints:

```text
CONTENT_HASH
CHROMAPRINT
OTHER_AUDIO_FINGERPRINT
```

Speaker embeddings should remain semantically separate because they identify voices rather than recordings.

---

# 30. AI Insights

AI conclusions should be stored separately from facts.

```text
insights
--------
id
service_id
insight_type
statement
confidence
model_id
created_at
status
```

Example:

```text
"The sermon primarily focused on trusting God during uncertainty."
```

---

# 31. Insight Evidence

```text
insight_evidence
----------------
insight_id
entity_type
entity_id
weight
```

Every important generated insight should be traceable to evidence.

---

# 32. Knowledge Graph Edges

The graph is a derived overlay.

```text
knowledge_edges
---------------
id
source_type
source_id
target_type
target_id
relation_type
confidence
origin
model_id
service_id
created_at
```

Possible origins:

```text
SYSTEM
USER
AI
IMPORTED
```

Examples:

```text
Speaker
SPOKE_AT
Service

Service
DISPLAYED
Romans 8:28

Speaker
DISCUSSED
Faith

Song
USED_DURING
Worship
```

---

# 33. Temporal Relationships

Many graph relationships should not be treated as permanent static facts.

For example:

```text
Pastor A → DISCUSSED → Faith
```

is better understood as an aggregation over multiple topic occurrences.

Graph edge strength can be derived using:

```text
frequency
duration
recency
confidence
```

This allows graph visualizations to change naturally based on time filters.

---

# 34. Embeddable Content

Multiple content types may require semantic indexing.

```text
embeddable_content
------------------
id
entity_type
entity_id
text
content_hash
embedding_model_id
vector
```

Potential embeddable entities:

```text
scripture chunks
transcript chunks
notes
topics
sermon summaries
service summaries
```

A service-level embedding should generally come from a concise derived representation rather than concatenating the full transcript.

---

# 35. Provenance

AI-derived entities should carry provenance.

Conceptually:

```ts
interface Provenance {
  origin: 'user' | 'system' | 'ai' | 'import'

  modelId?: string
  confidence?: number

  derivedFrom?: EntityRef[]
}
```

This enables future re-analysis.

For example:

```text
Reprocess all 2026 services using Topic Model v3
```

without replacing user-created facts.

---

# 36. Privacy & Visibility

The capstone knowledge system contains substantially more information than live scripture suggestions alone.

Entities may require visibility policies such as:

```text
PRIVATE
TEAM
ORGANISATION
PUBLIC
```

Potentially protected entities include:

```text
recordings
transcripts
notes
speaker profiles
insights
services
```

Graph traversal must respect permission boundaries.

Private relationships must not leak merely because a visible entity connects to them.

---

# 37. Local and Organisation-Level Knowledge

The same model should support:

```text
LOCAL SERVICE ARCHIVE
        ↓
optional sync
        ↓
ORGANISATION KNOWLEDGE BASE
```

Stable UUID-based entity IDs should therefore be preferred for entities that may eventually synchronize.

A local installation may know:

```text
30 services
```

while the organisation’s hosted graph may eventually contain:

```text
thousands of services
hundreds of speakers
years of sermon history
multiple church locations
```

---

# 38. Post-Service Analysis Pipeline

Heavy AI work should generally not run in the live-service critical path.

After a service:

```text
recording
   ↓
high-quality retranscription
   ↓
word alignment
   ↓
speaker diarization
   ↓
speaker embeddings
   ↓
audio fingerprints
   ↓
topic segmentation
   ↓
summary generation
   ↓
clip candidates
   ↓
knowledge graph updates
```

The original audio makes future reprocessing possible.

---

# 39. Local SLM / Remote LLM Role

A generative model should not become the central controller of VersAI.

Use deterministic and retrieval systems where possible.

The SLM/LLM should primarily handle:

```text
summarization
intent understanding
topic consolidation
complex natural-language queries
AI assistant responses
content formatting
cross-service synthesis
```

It should generally operate over structured and retrieved evidence.

---

# 40. AI Query Planner

Natural-language questions over the organisational archive should be decomposed into appropriate tools.

Example:

> Find services where Pastor James discussed forgiveness while teaching from the Gospels.

Potential execution:

```text
Speaker filter
+
time/service filter
+
topic semantic match
+
scripture structured filter
+
transcript vector search
+
graph traversal
        ↓
ranked evidence
        ↓
LLM synthesis
```

This is more powerful and reliable than treating the archive as ordinary RAG alone.

---

# 41. Product Principle

The overarching VersAI AI philosophy should be:

> Observe reliably.  
> Store evidence.  
> Interpret cautiously.  
> Keep AI claims traceable.  
> Allow humans to override.  
> Recompute intelligence as models improve.

The product’s long-term value comes not only from assisting one live service, but from gradually building an interconnected, queryable memory of the organisation’s services, speakers, teaching, worship, scriptures, plans, and media.

That accumulated knowledge graph and its AI interface should become the capstone intelligence layer of VersAI.
