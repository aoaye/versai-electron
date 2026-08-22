# VersAI AI-Assisted Authoring Ideas and Local SLM Architecture

**Status:** Epic 37 scoped; later intelligence and image-generation ideas remain shelved

**Recorded:** 2026-08-18

**Scoped:** 2026-08-20

**Purpose:** Preserve the authoring ideas, define a safe reusable local language-model boundary, and
prevent early experiments from coupling product features to one model or runtime.

## 1. Decision summary

The first AI-assisted authoring feature should combine **Smart Lyric Formatting** and the **Lyric
Structure Assistant** in one reviewed proposal workflow. These are one concern: turn user-supplied
lyric text into sections, repeats, projection-friendly lines, and semantic slide groups without
silently changing the words.

The model should not edit the song directly. It proposes a versioned structural patch referencing
stable source positions. Deterministic code validates content conservation, the operator reviews a
diff, and accepted changes go through the ordinary song-editor command/undo path.

Build this on a reusable **local structured-generation service**, not on a Qwen- or Llama-specific
call inside the editor. The service can later support bounded classification, extraction, tagging,
topic consolidation, and summarization tasks, but each capability still needs its own evaluation and
minimum model tier.

Automatic background generation remains shelved. A local-media recommendation and readability coach
should precede it. If image generation is later adopted, it uses the same model-management,
scheduling, provenance, and resource-governance infrastructure but a separate image model/runtime.

## 2. Placement in the product architecture

The relevant layers have different responsibilities:

| Layer                  | Owner                 | Responsibility                                                                                                                                 |
| ---------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Live tracking          | Epic 31 / VRS-163–171 | Derive and follow song position during a service. It consumes trusted lyric structure but does not author songs.                               |
| Canonical song editing | Epic 32 / VRS-172–173 | Persist song versions, sections, arrangements, lyric lines, chords, and ordinary manual edits. Remains fully offline and Core Free without AI. |
| AI-assisted authoring  | Epic 37 / VRS-209–215 | Produce optional reviewed proposals over the canonical editor model. AI is an accelerator, never the source of truth.                          |
| Service intelligence   | Epic 38 / VRS-218–227 | Reuse the structured-generation platform for bounded topic consolidation, extraction, and reviewed notes over factual service evidence.        |

VRS-072's original one-line scope was superseded on 2026-08-20 by VRS-211, the reviewed
structure-and-formatting feature described here. It targets VRS-173's editor commands and VRS-172's
canonical song model rather than inventing a temporary AI-only song format.

## 3. First delivery: reviewed lyric structure and formatting

### 3.1 User workflow

1. The operator pastes or selects lyrics they are authorized to use.
2. The operator chooses **Structure lyrics**. Structure-only is the default and safest mode.
3. VersAI proposes:
   - verse, chorus, bridge, tag, intro, and outro boundaries;
   - repeated-section definitions and arrangement occurrences;
   - projection-friendly line breaks;
   - semantic slide groups;
   - warnings for ambiguous, duplicate, unusually long, or apparently incomplete content.
4. VersAI shows the original and proposal with structural/diff annotations.
5. The operator can **Accept**, **Edit**, **Reformat**, or **Revert**.
6. Acceptance becomes one normal editor command/transaction and is fully undoable.

The proposal must not fetch, complete, or reconstruct missing copyrighted lyrics from model memory or
the internet. The model receives only the text and context the operator explicitly selected.

### 3.2 Structure-only invariant

The default mode may change layout whitespace and structure but must preserve every non-layout source
atom in the same order. It must not insert, remove, replace, translate, modernize, or correct words or
punctuation.

Do not ask the model to return rewritten lyric strings. Give every source line/token/span a stable ID
and require schema-constrained output that refers to those IDs:

```ts
interface LyricFormattingProposal {
  schemaVersion: 1
  sourceHash: string
  taskVersion: string
  sections: Array<{
    proposedType: 'verse' | 'chorus' | 'bridge' | 'tag' | 'intro' | 'outro' | 'unknown'
    label?: string
    sourceSpanIds: string[]
    slides: Array<{
      sourceSpanIds: string[]
      splitOffsets?: number[]
    }>
    repeatsDefinitionId?: string
  }>
  warnings: Array<{
    code: string
    sourceSpanIds: string[]
    explanation: string
  }>
}
```

A deterministic `validateLyricFormattingProposal` then proves:

- the source hash and task/schema versions match;
- every source atom appears exactly once unless it is an explicitly referenced repeat occurrence;
- order is preserved inside each definition/occurrence;
- split offsets fall on valid Unicode grapheme boundaries;
- no output text exists that cannot be reconstructed from the selected source;
- all section/slide references resolve into the canonical VRS-172/VRS-173 model.

Invalid proposals are rejected and shown as an actionable failure. They are never partially applied.

### 3.3 Editing versus formatting

Structure-only formatting and copy-editing must remain separate capabilities:

- **Structure-only:** rearranges boundaries and labels; conservation validation is mandatory.
- **Copy-edit proposal:** may suggest spelling, punctuation, capitalization, or wording changes, but
  every change is an explicit patch in a full text diff and requires separate opt-in.
- **Lyric completion/generation:** out of scope. VersAI does not generate missing verses or retrieve
  copyrighted text from model memory.

The first story should ship Structure-only. Copy-editing can follow only if user testing demonstrates
value and the copyright/provenance policy is explicit.

## 4. Reusable local structured-generation architecture

```mermaid
flowchart LR
    UI["Authoring or intelligence feature"] --> Task["Versioned StructuredTask"]
    Task --> Queue["Inference scheduler and resource governor"]
    Queue --> Host["Isolated local inference host"]
    Host --> Runtime["Runtime adapter: llama.cpp or Transformers.js"]
    Runtime --> Model["Manifest-selected local model"]
    Model --> Schema["Schema-constrained proposal"]
    Schema --> Validator["Task-specific deterministic validator"]
    Validator --> Review["Review, diff, accept, edit, revert"]
    Review --> Commands["Existing domain command and undo path"]
    Validator --> Provenance["Metrics and provenance"]
```

### 4.1 Stable interfaces

Use capability-oriented interfaces rather than exposing raw chat completion throughout the app:

```ts
interface StructuredTask<Input, Output> {
  id: string
  version: string
  schema: JsonSchema
  requiredCapabilities: ModelCapability[]
  buildPrompt(input: Input): StructuredPrompt
  validate(input: Input, output: unknown): ValidationResult<Output>
  limits: TaskLimits
}

interface LocalStructuredGenerationEngine {
  run<Input, Output>(
    task: StructuredTask<Input, Output>,
    input: Input,
    options: { priority: InferencePriority; signal: AbortSignal }
  ): Promise<StructuredGenerationResult<Output>>
}
```

Features own prompts, schemas, validators, fixtures, and acceptance thresholds. The runtime owns model
loading, tokenization, constrained decoding, cancellation, resource budgets, health, and provenance.
No renderer component imports a model SDK or model-specific tokenizer.

### 4.2 Process boundary

Run generative inference outside the renderer and main-process event loop, preferably in a dedicated
utility process or supervised sidecar selected by a cross-platform spike. The host must support:

- explicit start/load/warm/unload lifecycle;
- cancellation and hard task timeouts;
- bounded input, output-token, queue, and context limits;
- crash detection and restart without affecting presentation output;
- no arbitrary filesystem or network access from task prompts;
- validated length-prefixed or local IPC messages rather than an unrestricted local HTTP endpoint;
- signed/checksummed model manifests and exact model/quantization/runtime provenance.

The initial runtime comparison should include:

- **llama.cpp/GGUF:** mature cross-platform local inference and JSON-schema/grammar-constrained output;
- **Transformers.js/ONNX:** closer to the existing JavaScript stack and capable of local Qwen3
  generation, but packaging, sustained performance, cancellation, and Electron process placement must
  be measured.

The interface, fixtures, and validation gates must be identical across runtimes. Runtime names must
not leak into task code.

### 4.3 Scheduling and resource governance

One scheduler coordinates ASR, embeddings, structured generation, and any future image generation.
Suggested priority order:

1. presentation/output commands and rendering — never queued behind AI;
2. live audio capture and transcription;
3. live lyric/scripture advisory inference;
4. interactive authoring requested by the operator;
5. post-service analysis and indexing;
6. background/image generation.

Authoring tasks may wait, pause, or cancel when a service run starts or live inference exceeds its
budget. The governor monitors queue depth, wall time, CPU/GPU utilization where available, resident
memory, model residency, and recent failures, but monitoring is not the safety mechanism by itself:
hard concurrency, memory, duration, token, and process-isolation limits are required.

Avoid keeping every model resident. The scheduler should understand model families and switch at safe
boundaries, with pinning only for the live workload. Model eviction must never unload an active ASR or
embedding model mid-operation.

### 4.4 Model management and provenance

Generalize the manifest/download discipline planned for VRS-127 without pretending embedding and
generative models share one engine. A text-generation manifest records:

- model family, exact source revision, licence, and attribution requirements;
- parameter count, context limit, supported languages, and capability tags;
- tokenizer/chat-template revision;
- quantization, file size, checksums, and conversion provenance;
- compatible runtimes/platforms and minimum memory class;
- task evaluation results and the task versions for which the model is approved.

Download models on demand into `userData`; do not silently bundle a large model with the installer.
Install through a temporary path, verify checksums/licence metadata, and activate atomically. Prefer a
vetted VersAI-produced quantized artifact from official weights over arbitrary community conversions.

Every result records model ID/hash, quantization, runtime version, task/prompt/schema version, source
hash, generation parameters, latency, validation outcome, and whether the operator accepted, edited,
or rejected it. Do not persist the raw lyric input twice when a source/version reference is sufficient.

## 5. Small-model candidates

Model choice is a benchmark result, not an architectural decision. The initial comparison should use
non-thinking/instruction mode and short schema-constrained outputs.

| Candidate                                                                        | Why test it                                                                                                       | Caution                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B)                             | Apache-2.0, 0.6B parameters, 32K context, broad multilingual support; useful efficiency floor.                    | May be too weak for reliable section/repeat decisions even when JSON is valid.                                                                                                              |
| [Qwen3-1.7B](https://huggingface.co/Qwen/Qwen3-1.7B)                             | Apache-2.0, 1.7B parameters and the same 32K Qwen3 family; stronger candidate for one reusable small local model. | Higher memory/latency; must still beat deterministic and 0.6B baselines on the actual task.                                                                                                 |
| [Qwen3.5-0.8B](https://huggingface.co/Qwen/Qwen3.5-0.8B)                         | Newer 0.8B model with broad language coverage and long context.                                                   | Official card positions this size for prototyping/task-specific work; hybrid multimodal architecture and newer runtime support add packaging risk. Do not select from headline recency.     |
| [Llama 3.2 1B Instruct](https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct) | Established 1B instruction model intended for on-device writing, retrieval, and summarization use cases.          | Gated download and custom Llama 3.2 Community Licence/attribution obligations make redistribution more complex than Apache-2.0 Qwen weights; officially supported language set is narrower. |

Current hypothesis:

- benchmark Qwen3-0.6B as the minimum tier;
- treat Qwen3-1.7B as the leading balanced candidate for lyric structure plus later classification and
  extraction tasks;
- retain Llama 3.2 1B as a quality/runtime comparator, not the default distribution choice;
- do not adopt Qwen3.5-0.8B until its Electron runtime, quantization, structured-output behaviour, and
  sustained resource use pass the same matrix.

Qwen documents Qwen3 support in `llama.cpp`, and `llama.cpp` supports JSON-schema/GBNF-constrained
generation. Transformers.js also documents Qwen3 ONNX generation. Those facts justify a runtime spike;
they do not establish packaged Electron performance or correctness.

## 6. Evaluation gate for lyric formatting

Build a licence-safe fixture corpus from synthetic and user-authored examples covering:

- already structured songs and raw pasted paragraphs;
- repeated and slightly varied choruses;
- unlabeled sections and ambiguous bridges/tags;
- blank lines, CRLF, Unicode, RTL/complex scripts, punctuation, and diacritics;
- long lines, short fragments, spoken interludes, chord-like text, and section markers;
- malformed model output, missing spans, duplicate spans, and out-of-range split offsets.

Report per model/runtime/quantization:

- **100% content-conservation pass rate** for any proposal eligible to apply;
- schema-valid and task-validator-valid rates;
- section classification and boundary accuracy;
- repeat-definition/occurrence accuracy;
- slide-boundary agreement and measured overflow after the deterministic display pipeline;
- operator accept/edit/reject rate in a small review set;
- time to first result, total latency, peak resident memory, model load time, and package/download size;
- cancellation, timeout, crash recovery, and concurrent-ASR impact.

Invalid output may lower proposal availability but must never lower content conservation. If no SLM
beats the deterministic parser enough to justify its footprint, ship the deterministic structure
assistant and keep the SLM optional.

## 7. Reuse for later intelligence

The platform can be reused, but “one small model for everything” should not become a product promise.
Each task declares a capability and evaluation tier:

Epic 38 is the first scoped reuse wave. Its service-phase recognizer starts with deterministic and
embedding evidence; VRS-210 structured generation is reserved for bounded topic consolidation,
ambiguous evidence extraction, and hierarchical reviewed notes in VRS-223–VRS-225.

| Later task                 | Suitable small-model role                                                  | Required deterministic guard                                                                |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Service-state recognition  | Classify among a closed set with evidence spans.                           | Allowed-state schema, temporal smoothing, and confidence/abstention policy.                 |
| Topic/tag suggestions      | Return bounded taxonomy IDs and supporting transcript spans.               | Taxonomy validation, evidence existence, deduplication.                                     |
| Structured note extraction | Extract scriptures, people, decisions, and action items into typed fields. | Entity/reference validation against factual events and source text.                         |
| Summary drafting           | Draft from retrieved factual evidence.                                     | Provenance links, length limits, unsupported-claim review; may require a larger model tier. |
| Query planning             | Select from registered read-only tools and filters.                        | Schema/tool allowlist and execution planner; model never executes arbitrary commands.       |

The 0.6B–1.7B class is plausible for closed classification, extraction, formatting, and prompt planning.
Long-form notes, nuanced theological summaries, or cross-service synthesis may require a larger local
tier or an explicitly consented remote provider. The task registry must be able to say “unsupported on
this installed model” rather than silently lowering quality.

## 8. First-wave and shelved AI-assisted authoring ideas

| Idea                               | Recommended shape                                                                                   | Risk posture / prerequisite                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Lyric structure assistant          | Combined with Smart Lyric Formatting as the first reviewed proposal feature.                        | Scoped in VRS-211; strict content-conservation validator.                                 |
| Projection formatting coach        | Suggest semantic slide groups and explain overflow/readability issues.                              | Scoped in VRS-212; VRS-120/121 measurements remain authoritative.                         |
| Lyric anomaly checker              | Flag inconsistent section labels, suspicious duplicates/variants, long lines, and likely omissions. | Scoped with version assistance in VRS-213; never “repair” missing copyrighted text.       |
| Local background recommender       | Rank existing local media by theme, palette, aspect ratio, safe area, and contrast.                 | Prefer before generation; no new content or remote upload.                                |
| Contrast/readability coach         | Evaluate selected background/template/text combinations and suggest deterministic fixes.            | Low risk; compositor measurements remain authoritative.                                   |
| Song duplicate/version detector    | Suggest near-duplicate songs, chorus variants, and likely alternate versions.                       | Scoped in VRS-213; manual decisions preserve originals and provenance.                    |
| Metadata/tag suggestions           | Propose song themes, scripture/topic tags, media tags, and aliases.                                 | Scoped in VRS-214 with bounded taxonomies and explicit acceptance.                        |
| Accessibility metadata             | Draft image alt text and media descriptions.                                                        | Human review; never infer sensitive identity attributes.                                  |
| Transcription context-pack builder | Derive names, songs, scriptures, and vocabulary from the service plan.                              | Largely owned by VRS-140; deterministic extraction first, SLM only for ambiguous context. |
| Automatic background generation    | Generate draft still assets from an explicit prompt/context selection.                              | Shelved behind the controls in §9; separate image model/runtime.                          |

## 9. Automatic background generation safety boundary

Monitoring alone is insufficient. If this feature is ever unshelved:

- generation begins only from an explicit authoring action, never from transcript/service events;
- it is disabled or cancelled during an active service and has the lowest inference priority;
- the image worker is isolated, cancellable, single-concurrency, and bounded by time, memory, GPU/CPU,
  output resolution/count, temporary space, and library storage quotas;
- remote providers require explicit consent and show exactly which prompt/context will be uploaded;
- lyrics, transcripts, faces, and church/private metadata are excluded unless deliberately selected;
- safety filtering covers sexual, violent, hateful, personally identifying, deceptive, and culturally/
  theologically inappropriate content, with no claim that automated filtering is complete;
- generated files enter a labelled Draft collection with model, prompt, seed, licence, and provenance;
- no generated asset enters Preview or Live automatically;
- the operator previews and accepts the asset, then the normal media/background commands apply it;
- deterministic validation checks aspect ratio, safe areas, text contrast, crop variants, file integrity,
  animation/flashing limits, and output compatibility;
- failure, cancellation, or worker crash leaves the existing background and live outputs untouched.

A text SLM may help structure a safe image prompt, but it does not generate the image. Image generation
requires a separately evaluated diffusion/image model, distribution/licensing decision, and much larger
resource budget.

## 10. Scoped delivery split

1. **Local structured-generation runtime gate — VRS-209/VRS-210**
   - benchmark the model/runtime matrix;
   - implement manifests, isolated inference, schema-constrained generation, scheduling, cancellation,
     provenance, and task registration;
   - select minimum and balanced text-generation tiers.
2. **Reviewed Smart Lyric Formatting + Structure Assistant — VRS-211**
   - supersede VRS-072 with the §3 workflow;
   - depend on the canonical song/editor path rather than create temporary storage;
   - ship Structure-only with deterministic conservation, diff review, normal undo, and the §6 gate.
3. **Low-risk authoring assistants — VRS-212–VRS-214**
   - projection/readability coaching, anomaly/version checks, and bounded metadata/theme suggestions;
   - local background recommendation remains shelved pending evidence of operator value.
4. **Service-intelligence tasks**
   - reuse the same runtime one versioned structured task at a time;
   - classification/extraction before generative summaries.
5. **Automatic background generation — still shelved**
   - remain shelved until resource, privacy, safety, licensing, and review requirements have a separate
     approved ticket and benchmark.

## 11. Explicit non-goals

- No AI dependency for ordinary song/chord editing or presentation.
- No silent song mutation, lyric completion, or model-memory lyric retrieval.
- No raw chat endpoint exposed to renderer features.
- No model chosen solely because it is newest, smallest, or shares a brand with the ASR model.
- No assumption that one SLM tier is adequate for long-form summaries or cross-service synthesis.
- No background/image generation on the live-service critical path.
- No automatic application of generated text or media to Preview or Live.

## 12. References

- `docs/VersAI AI Platform — Overarching Feature Architecture & Data Model.md` §6 — AI-assisted
  authoring, automatic lyric formatting, and future content generation.
- `docs/tickets/vrs-072.md` — current Smart Lyric Parsing placeholder.
- `docs/tickets/vrs-163.md` — derived canonical lyric tracking document.
- `docs/tickets/vrs-172.md` and `docs/tickets/vrs-173.md` — canonical persisted song/chord model and
  ordinary editor/interchange path.
- `docs/tickets/vrs-120.md` and `docs/tickets/vrs-121.md` — measured layout and deterministic pagination.
- `docs/tickets/vrs-127.md` — model-manifest/download precedent for embedding artifacts.
- `docs/tickets/vrs-140.md` — transcription context layers.
- [Qwen3-0.6B official model card](https://huggingface.co/Qwen/Qwen3-0.6B).
- [Qwen3-1.7B official model card](https://huggingface.co/Qwen/Qwen3-1.7B).
- [Qwen3.5-0.8B official model card](https://huggingface.co/Qwen/Qwen3.5-0.8B).
- [Llama 3.2 1B Instruct official model card](https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct).
- [Qwen3 llama.cpp guidance](https://github.com/QwenLM/Qwen3/blob/main/docs/source/run_locally/llama.cpp.md).
- [llama.cpp grammar and JSON-schema constrained output](https://github.com/ggml-org/llama.cpp/blob/master/grammars/README.md).
- [Transformers.js Qwen3 structured/tool generation example](https://github.com/huggingface/transformers.js/blob/main/packages/transformers/docs/source/integrations/vercel-ai-sdk.md).
