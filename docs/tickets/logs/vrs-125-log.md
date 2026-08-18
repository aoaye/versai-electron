# VRS-125 — Build the retrieval benchmark and select the baseline architecture

**Ticket:** VRS-125
**Epic:** 27 — Scripture Retrieval Platform
**Branch:** `vrs-125`

## Design Review

**Verdict:** Proceed as one ticket. The work is a harness plus recorded architecture decisions, not an operator feature. Scope stays `FULL_VERSE` only; chunk-type selection remains VRS-126 / VRS-131.

### Blast radius

| Area                                                      | Impact                                                                                                          |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/shared/retrieval/*`                                  | New shared types, metrics, prefix/quantize/exact-search primitives                                              |
| `src/main/retrieval/fullVerseSource.ts`                   | New production `FULL_VERSE` adapter; imports VRS-109 `normalizeVerseText` / `toSearchText` / `segmentSentences` |
| `src/main/retrieval/embeddingEngine.ts`                   | New `EmbeddingEngine` interface + deterministic hash engine for tests                                           |
| `src/main/retrieval/benchmark/*`                          | Dataset load, noisy degradation, harness, cost/transport measurement                                            |
| `src/main/retrieval/data/*`                               | Human-authored query dataset + smoke corpus                                                                     |
| `scripts/retrieval-benchmark/`                            | Nested optional-ML CLI for the full covering matrix; not imported by the app                                    |
| `tests/unit/retrieval/`                                   | Fast smoke subset imported by `npm test`                                                                        |
| `package.json`                                            | `benchmark:retrieval` script only                                                                               |
| `.gitignore`, `electron-builder.yml`, `eslint.config.mjs` | Ignore corpora/results; exclude nested package from the shipped app                                             |

**Unchanged:** renderer, IPC, `src/ai/index.ts` (empty stub stays empty), SQLite schema, VRS-128 `VectorIndex` production backend, VRS-127 model manager UX. No root `@huggingface/transformers` dependency.

**Existing callers:** none. Retrieval code does not exist yet. VRS-126/127/128/131 are the consumers of the interfaces named below.

### Duplication check

- Segmenter and normalisation already live in `src/shared/textSegmenter.ts` and `src/shared/textNormalization.ts`. The `FULL_VERSE` source and query prep import them; they are not copied.
- No vector index, embedding runtime, or retrieval metrics exist. `exactSearch` here is the measurement prototype VRS-128 will wrap behind `VectorIndex`; it is not a second production backend.
- `EmbeddingEngine` is the interface VRS-127 will implement for ONNX/Transformers.js. This ticket ships the contract plus a test-only hash engine; the optional transformers adapter stays in `scripts/retrieval-benchmark/` until VRS-127.
- Do not copy chunking into the test tree. Tests import `buildFullVerseChunks`.

### Interface proposal

- `ChunkType` currently `'FULL_VERSE'` (VRS-126 extends the union).
- `VerseRecord` → `RetrievalChunk` via `buildFullVerseChunks(verses)` in production retrieval code.
- `EmbeddingEngine`: `id`, `dimension`, `embed(texts, role)`, optional `truncate(vector, dim)`.
- `applyEmbeddingPrefix(text, role, convention)` with document-side convention fixed per index.
- `exactCosineTopK` over a row-major typed-array matrix (float32 and int8).
- `quantizeInt8` / `dequantizeInt8`; MRL truncate-then-renormalize.
- Dataset row: `id`, `query`, `expected` canonical ids (`JHN.3.16`), `class`, `language`, `surface`, optional `wordingSource`, `provenance`.
- Harness report: per-class Recall@1/3/5, MRR, precision@k / false-positive rate, plus chunk count, vector bytes, build time, p50/p95 latency, RSS.
- Collapse-by-canonical-id (max cosine) so a two-pivot index is measurable without a second architecture.

### Edge cases and failure modes

- Empty corpus / empty query / missing expected ids: reportable, not thrown as a silent 0.
- Multi-verse gold: recalled if any expected id is in top-k; MRR uses the best rank; a separate all-expected flag is recorded for VRS-131.
- Noisy degrader must be deterministic (seeded) so the smoke subset is stable in CI.
- Cross-translation: query wording from KJV against a WEB-only pivot.
- Cross-lingual: Spanish queries against an English pivot; recorded even if v1 ASR is English-only (VRS-134).
- Paraphrase-heavy pivot cannot ship The Message; arm is a documented synthetic amplifier over WEB plus human-authored gold expansions.
- Missing optional ML models: full-matrix rows skip with `skipped-missing-model`; smoke tests never download models.
- Quantization/MRL change score calibration; report recall cost, do not assume MTEB.
- Exact-search latency measured at FULL_VERSE scale (including a 31k-row synthetic matrix) against §61 150–300 ms, independent of embed quality.
- Vector storage must not be reported as scaling with translation count; footprint projection is pivots × vector bytes, with text/FTS called out separately.

### Test plan

- **Unit (CI):** dataset schema (≥40 per class after noisy expansion); degrader output; metrics against a known ranking; `buildFullVerseChunks` uses production segmenter/normaliser; prefix application; int8/MRL invertibility; exact search ranking; harness smoke on the hash engine with a tiny committed corpus (exact quote ranks gold); no copied chunker in `tests/`.
- **Not in CI:** covering model matrix (`npm run benchmark:retrieval`), corpus download, EmbeddingGemma/MRL if the optional runtime is present.
- **No e2e / component tests:** no operator surface.

### Scope check

One concern: baseline architecture via a reusable `FULL_VERSE` harness. Not too large if the matrix is covering rather than a full cartesian product (same lesson as VRS-134).

## Measurements (2026-08-18)

**Hardware:** x86_64 Linux, CPU ONNX (`dtype: q8` for Transformers.js). Same class of machine as VRS-134 (no NVIDIA GPU).

**Corpus:** committed public-domain WEB + KJV gold verses plus WEB distractors (1,200 verses) for MiniLM / E5 / BGE / hash. EmbeddingGemma used gold verses plus 150 distractors (327 chunks) so the 300M model could finish; Gemma quality is therefore slightly easier than the 1,200-row arms and is labelled as such.

**Queries:** 260 human-authored rows (40+ per clean class, 40 KJV-worded cross-translation, 20 Spanish) plus deterministic noisy variants of every clean row (480 noisy). English-only configs drop Spanish.

**Exact search scale (synthetic unit vectors, not embed time):**

| Index                | p50     | p95         | Bytes   |
| -------------------- | ------- | ----------- | ------- |
| 31,000 × 128 int8    | 7.1 ms  | **12.0 ms** | 3.97 MB |
| 31,000 × 384 float32 | 33.3 ms | **34.1 ms** | 47.6 MB |

Both are inside the §61 150–300 ms retrieval window before any embedding cost.

### Pivot philosophy (MiniLM-L6-v2, WEB/KJV/PARA, 384d float32, 1,200 chunks)

Recall@1:

| Pivot                          | Exact | Paraphrase | Conceptual | Sermon | Noisy |
| ------------------------------ | ----- | ---------- | ---------- | ------ | ----- |
| WEB (dynamic, PD)              | 0.838 | 0.500      | 0.525      | 0.425  | 0.675 |
| KJV (formal, PD)               | 0.925 | 0.575      | 0.375      | 0.350  | 0.658 |
| PARA (synthetic amplified WEB) | 0.850 | 0.525      | 0.550      | 0.350  | 0.646 |
| WEB+KJV                        | 0.938 | 0.625      | 0.525      | 0.425  | 0.704 |

KJV’s exact-quote win is partly the 40 KJV-worded rows inside `exact_quotation`. Conceptual and sermon (the live-shaped classes) favour WEB. PARA’s conceptual bump is small and it loses on noisy/sermon. Two pivots help exact (+0.10) and noisy (+0.03) at 2× vector bytes.

**Cross-translation (KJV wording, WEB-only MiniLM pivot):** exact R@1 **0.850**, noisy **0.825**. The storage claim holds: one modern pivot retrieves out-of-pivot wording.

**Cross-lingual (Spanish queries, English WEB):** multilingual-e5-small paraphrase/noisy R@1 **0.650**. EmbeddingGemma-300M at 512d (the Accurate pick) paraphrase **0.900** / noisy **0.850**. MiniLM and BGE are English-only.

### Model quality (WEB pivot unless noted)

| Config                 | Exact R@1 | Paraphrase | Conceptual | Sermon | Noisy     | Query p95 |
| ---------------------- | --------- | ---------- | ---------- | ------ | --------- | --------- |
| MiniLM 384f32          | 0.838     | 0.500      | 0.525      | 0.425  | 0.675     | 5.3 ms    |
| MiniLM 384 int8        | 0.838     | 0.525      | 0.525      | 0.425  | 0.679     | 4.1 ms    |
| MiniLM 256 trunc       | 0.838     | 0.475      | 0.450      | 0.400  | 0.646     | 4.0 ms    |
| MiniLM 128 trunc       | 0.838     | 0.475      | 0.400      | 0.400  | 0.588     | 3.8 ms    |
| BGE-small-en           | **0.925** | **0.650**  | **0.575**  | 0.450  | **0.717** | 10.7 ms   |
| E5-small asym          | 0.863     | 0.550      | 0.325      | 0.250  | 0.600     | 9.3 ms    |
| Gemma 768 (327 chunks) | 0.950     | 0.850      | 0.600      | 0.450  | 0.792     | 340 ms    |
| Gemma 512 MRL          | 0.938     | 0.825      | 0.625      | 0.425  | 0.767     | 380 ms    |
| Gemma 256 MRL          | 0.875     | 0.675      | 0.500      | 0.300  | 0.679     | 278 ms    |
| Gemma 128 MRL int8     | 0.812     | 0.525      | 0.350      | 0.250  | 0.567     | 191 ms    |

Gemma query p50/p95 is dominated by **300M encode time**, not cosine. MiniLM/BGE p95 is encode + search on 1,200 rows.

### Prefixes

Document-side held as E5 `passage:` where prefixed. Query `e5-asymmetric` and `e5-symmetric` both emit `query:` on the query side, so they do not differ when the document convention is fixed; the useful contrast is **unprefixed MiniLM vs MiniLM with `query:`/`passage:` on typed queries**:

- Typed exact R@1 0.838 → **0.887** with E5-style prefixes.
- Spoken sermon 0.425 → 0.450; noisy 0.675 → 0.667.

BGE’s own query instruction is the best small-model typed/paraphrase result. E5 spoken quality is the weakest of the neural models (sermon 0.250). **Do not mix BGE instructions with E5 prefixes.**

### Quantization and transport

MiniLM int8 vs float32: exact R@1 unchanged at 0.838; noisy 0.675 → 0.679. **int8 recall cost is ~0** on this corpus.

Gzip transport (`measureGzipTransport`; `decodeMs` is gunzip only):

| Artifact                        | Raw         | Gzip        | Ratio     | Decode  | Peak temp   |
| ------------------------------- | ----------- | ----------- | --------- | ------- | ----------- |
| MiniLM 384 float32 (1,200 rows) | 1,843,200 B | 1,706,555 B | **1.08**  | 6.9 ms  | 5,392,955 B |
| Gemma 128 int8 (327 rows)       | 41,856 B    | 27,988 B    | **1.495** | 0.37 ms | 111,700 B   |
| Hash 32 float32 (probe)         | 153,600 B   | 49,990 B    | 3.07      | 0.60 ms | 357,190 B   |

Threshold in code is ratio ≥ 1.4 and decode &lt; 200 ms. Gemma 128 int8 would qualify; MiniLM/BGE 384 float32 would not. We still **do not adopt transport compression**, because the chosen shipped matrices are MiniLM/BGE **384 int8** (same poor gzip family as the 1.08 float32 row) and Gemma **≥256**. Installed artifacts stay raw.

### Footprint at 100 installed translations, 1 English pivot

| Matrix                            | Semantic bytes | ×100 translations? |
| --------------------------------- | -------------- | ------------------ |
| 31,098 × 384 int8 (Fast/Balanced) | **11.4 MiB**   | no, still 11.4 MiB |
| 31,098 × 512 int8 (Accurate)      | **15.2 MiB**   | no                 |
| 31,098 × 768 float32              | 90.8 MiB       | no                 |

Text + FTS5 still grow with installed translations; that cost is the text itself.

MiniLM index build 3.8 s / 1,200 verses ⇒ ~99 s for a full WEB on this CPU. Gemma ~56 ms/verse ⇒ ~29 min on-device. Precomputed pivot artifacts matter for Accurate.

## Baseline decisions

1. **Pivot set.** One designated English pivot: **World English Bible (WEB)**. Formal KJV is worse on conceptual/sermon; the synthetic paraphrase-heavy amplifier is not worth the extra gloss. Two pivots (WEB+KJV) are a small recall win at 2× bytes — rejected for v1. Cross-translation R@1 0.85 on KJV wording against WEB. Projected semantic footprint at 100 translations / 5 languages: **11.4 MiB** (384d int8) plus text/FTS.

   1a. **Precomputed artifacts: yes**, per (WEB × model × dimension × int8/float32). Fast, Balanced, and Accurate each get a raw checksummed matrix. **Transport compression is not adopted.** Installed files stay raw.

   1b. **Cross-lingual.** EmbeddingGemma (Accurate) Spanish-vs-English R@1 **0.90** paraphrase / **0.85** noisy. `multilingual-e5-small` 0.65. MiniLM and BGE are English-only. v1 still ships **one English pivot** because v1 ASR is English (VRS-134). Epic 30 can reuse the Gemma index rather than one pivot per spoken language.

2. **Exact in-memory search meets §61** for a `FULL_VERSE` index (12 ms p95 at 31k × 128 int8; 34 ms p95 at 31k × 384 float32). **VRS-128 does not need `sqlite-vec`.** Gemma’s 340 ms p95 is encode time, not search.

3. **int8 is safe.** MiniLM 384d int8 vs float32 exact R@1 0.838 vs 0.838. Downstream evaluation may use int8.

4. **Shortlist, dimension, prefixes.**

   | Tier     | Model                                     | Dim                             | Quant       | Prefix                                                                  | Cross-lingual |
   | -------- | ----------------------------------------- | ------------------------------- | ----------- | ----------------------------------------------------------------------- | ------------- |
   | Fast     | `Xenova/all-MiniLM-L6-v2`                 | 384 (do not truncate)           | int8        | none                                                                    | no            |
   | Balanced | `Xenova/bge-small-en-v1.5`                | 384                             | int8        | BGE query instruction; documents bare                                   | no            |
   | Accurate | `onnx-community/embeddinggemma-300m-ONNX` | **512 MRL** (768 if RAM allows) | int8 at 512 | none in this run; VRS-127 should apply Gemma’s documented task prefixes | yes           |

   E5-small is **not** a tier: it is slower than MiniLM, worse on sermon/conceptual, and kept only as the measured cross-lingual reference for Epic 30. Document-side convention is family-specific and must not be mixed. Live path should default Fast or Balanced; Accurate encode p50 ~160 ms crowds the live 150–300 ms budget on CPU.

## Implementation notes (diverged from the ticket plan)

- Covering matrix, not a full cartesian product.
- Paraphrase-heavy pivot is a documented synthetic amplifier over WEB (AMP/MSG cannot be shipped).
- Gemma quality measured on 327 chunks; MiniLM/BGE/E5 on 1,200.
- Optional ML stays in `scripts/retrieval-benchmark/`; CI uses `HashEmbeddingEngine`.

## Implementation Review

### Iteration 1 — 2026-08-18 — CHANGES_REQUIRED

Independent [Bugbot](ee22c500-fcd7-4438-8937-9219ef7b65df) and [seven-dimension review](e223d967-1ead-4022-ac48-16b40b78bedd).

| Reviewer         | Result                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Bugbot           | No bugs.                                                                                                                                    |
| Seven dimensions | Overall **CHANGES_REQUIRED** on Correctness: the log omitted peak temporary space, and `decodeMs` timed gzip+gunzip instead of gunzip-only. |

Fixes: `measureGzipTransport` times gunzip only; the log transport table includes peak temporary bytes; transport remeasured.

### Iteration 2 — 2026-08-18 — PASS with one Bugbot medium

Independent [Bugbot](e0e591bc-9428-458b-9d86-7bb5c9771f71) and [seven-dimension review](876c77cc-7d01-4045-9d25-720ce187f14e).

| Reviewer         | Result                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seven dimensions | Overall **PASS**. Residuals (unused `segmentWords` result; E5 asym vs sym query prefixes identical when documents stay `passage:`) were not blocking.       |
| Bugbot           | Medium: CLI `footprint.semanticBytes` used the 1,200-row MiniLM matrix bytes, not `31,098 × 384` int8. The log already had the correct 11.4 MiB projection. |

Fixes: CLI projects `PROTESTANT_FULL_VERSE_COUNT * 384 * 1`; `prepareQueryText` keeps `segmentWords` on the query path with an explicit void; unit test asserts Fast/Balanced bytes are 11,941,632 and not `1200 * 384`.

### Iteration 3 — 2026-08-18 — PASS

Independent [Bugbot](31254750-c432-4e11-8626-358b2f992566), [Security Review](f12c8063-0aaa-4390-a349-b6d3ffbc4455), and [seven-dimension review](7fcc7bb5-b0ff-423d-aff3-3364eab783d2).

| Reviewer         | Result                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bugbot           | No bugs.                                                                                                                                                      |
| Security         | No medium+ issues. Offline harness; no IPC/preload; nested CLI excluded from electron-builder; optional ML stays out of the app root.                         |
| Seven dimensions | Overall **PASS**. Quality gates: `npm run typecheck` 0 errors, `npm run lint` 0 warnings, 99 suites / 594 tests. Footprint projection is `31,098 × 384` int8. |

Residuals left unfixed: E5 asymmetric vs symmetric query prefixes are identical when documents stay `passage:`; on-disk older matrix JSON still has the subsampled footprint field; empty-corpus and int8 harness paths have no dedicated tests.

## Completion Summary

VRS-125 ships a reusable `FULL_VERSE` retrieval harness and the four architecture decisions later tickets branch on. There is no operator surface: `src/main/index.ts` does not import retrieval, and `scripts/retrieval-benchmark/` is excluded from electron-builder. Optional `@huggingface/transformers` lives only in that nested package. CI uses `HashEmbeddingEngine`; `npm test` never downloads models.

Production modules: shared metrics, prefixes, int8/MRL quantization, brute-force cosine search, and canonical USX ids under `src/shared/retrieval/`; `buildFullVerseChunks` / `prepareQueryText` import the VRS-109 segmenter and normaliser; the harness reports per-class Recall@1/3/5, MRR, precision, and FPR plus chunk count, vector bytes, build time, p50/p95, RSS, and gzip transport (gunzip-only `decodeMs` and peak temporary bytes). The committed dataset is 260 human-authored queries (40+ per clean class, 40 KJV-worded, 20 Spanish) with deterministic noisy variants. The paraphrase-heavy pivot is a synthetic amplifier over WEB because AMP/MSG cannot ship.

Covering-matrix measurements on CPU ONNX (`dtype: q8`) selected:

1. One designated English **WEB** pivot. KJV loses on conceptual/sermon; PARA is not worth the gloss; WEB+KJV is a small win at 2× bytes. Cross-translation KJV wording vs WEB MiniLM R@1 **0.85**. Semantic footprint at 100 translations stays **11.4 MiB** (31,098 × 384 int8), not ×100. Precomputed raw artifacts **yes**; transport compression **no**. Gemma Spanish-vs-English R@1 paraphrase **0.90** / noisy **0.85**; v1 still one English pivot because v1 ASR is English (VRS-134).
2. Exact in-memory search meets §61 (31k × 128 int8 p95 **12 ms**; 31k × 384 float32 p95 **34 ms**). **VRS-128 does not implement `sqlite-vec`.**
3. int8 is safe (MiniLM 384 exact R@1 0.838 vs 0.838).
4. Fast `Xenova/all-MiniLM-L6-v2` 384 int8 unprefixed; Balanced `Xenova/bge-small-en-v1.5` 384 int8 with BGE query instruction; Accurate `onnx-community/embeddinggemma-300m-ONNX` **512 MRL** int8. E5 is not a tier.

Divergences from the ticket plan: covering matrix rather than a full cartesian product; Gemma quality on 327 chunks (gold + 150 distractors) because the 300M model OOM’d the 1,200-row fp32 pass; transport decode timing was corrected after implementation review iteration 1; CLI footprint projection was corrected after iteration 2 so it uses the protestant verse count rather than the subsampled corpus.

Issues: first full-matrix run OOM’d e5 fp32 (~449 MB); switching Transformers.js to `dtype: 'q8'` unblocked it. Empty-corpus and harness-int8 paths remain unit-test gaps for VRS-128 to inherit.
