# VRS-125 retrieval benchmark

Isolated covering-matrix CLI for the scripture retrieval baseline. **Production chunking and
metrics live under `src/main/retrieval/` and `src/shared/retrieval/`.** This folder is only the
optional-ML runner, Hugging Face cache, and gitignored result files. `electron-builder.yml`
excludes `scripts/retrieval-benchmark/**` from the shipped app. Do not import it from
`src/main/index.ts`, the renderer, or preload.

The architecture this harness exists to decide is recorded in
`docs/tickets/logs/vrs-125-log.md`. This README is how to **re-run**, **read**, and **extend**
those measurements. Chunk-type selection is VRS-126 / VRS-131, using the same harness.

## What was decided (read this first)

### Model tiers — use these in VRS-127

Live suggestions should default **Fast**. Typed / manual search should default **Balanced**.
Accurate is opt-in quality and the cross-lingual escape, not a live default: Gemma encode p50 is
~160 ms and p95 ~340 ms on CPU, which already crowds the §61 150–300 ms retrieval window before
ASR time is added.

| Tier     | Model                                     | Dim                   | Quant | Query prefix                                                       | Cross-lingual | Role                                      |
| -------- | ----------------------------------------- | --------------------- | ----- | ------------------------------------------------------------------ | ------------- | ----------------------------------------- |
| Fast     | `Xenova/all-MiniLM-L6-v2`                 | 384 (do not truncate) | int8  | none                                                               | no            | Live path. Encode ~5 ms on this host.     |
| Balanced | `Xenova/bge-small-en-v1.5`                | 384                   | int8  | `Represent this sentence for searching relevant passages: …`       | no            | Typed / manual default. Best small model. |
| Accurate | `onnx-community/embeddinggemma-300m-ONNX` | **512 MRL**           | int8  | none in this run; VRS-127 should apply Gemma’s documented prefixes | **yes**       | Optional quality / Epic 30 multilingual.  |

**Not a tier:** `Xenova/multilingual-e5-small`. It is slower than MiniLM, worse on sermon /
conceptual queries (sermon R@1 0.250), and kept only as the measured cross-lingual reference.

Do not mix BGE instructions with E5 `query:` / `passage:` prefixes. Document-side convention is
family-specific and must be stored on the index.

### Pivot, index, quantization

- One designated English pivot: **World English Bible (WEB)**. Not KJV, not a paraphrase-heavy
  amplifier, not WEB+KJV (small recall win at 2× bytes).
- Semantic storage scales with **pivots**, not installed translations. At 100 translations the
  Fast/Balanced matrix is still **11.4 MiB** (`31,098 × 384` int8). Text + FTS5 still grow with
  the library.
- Ship **precomputed raw** artifacts per (WEB × model × dimension × int8). **No gzip transport
  envelope** — MiniLM/BGE 384 float32 gzip ratio was 1.08, below the code threshold of 1.4.
- Exact in-memory cosine meets §61 for a `FULL_VERSE` index (31k × 128 int8 p95 **12 ms**; 31k ×
  384 float32 p95 **34 ms**). **VRS-128 does not implement `sqlite-vec`.**
- int8 recall cost is ~0 on this corpus (MiniLM 384 exact R@1 0.838 vs 0.838).

### Multilingual

**Yes — measured, then deferred for v1.**

The ticket required a cross-lingual arm for any multilingual shortlist, even though v1 ASR is
English-only (VRS-134). The dataset has **20 human-authored Spanish queries** (plus their noisy
variants) against an **English WEB** pivot. Configs whose id contains `cross-lingual` run only
those rows; English-only configs drop them.

| Model                         | Spanish paraphrase R@1 | Spanish noisy R@1 | Notes                                      |
| ----------------------------- | ---------------------- | ----------------- | ------------------------------------------ |
| EmbeddingGemma-300M @ 512 MRL | **0.90**               | **0.85**          | Accurate pick; shared vector space is real |
| multilingual-e5-small         | 0.65                   | 0.65              | Measured reference, not a shipped tier     |
| MiniLM-L6 / BGE-small         | —                      | —                 | English-only; not scored as cross-lingual  |

v1 still ships **one English pivot**, because live queries come from English ASR. Epic 30 can
reuse the Gemma index for a Spanish (or other) utterance against English WEB rather than
embedding one pivot per spoken language. Expanding to Yoruba / others is Epic 30 dataset work,
not a v1 matrix row.

Cross-**translation** (same language, different wording) is separate: 40 KJV-worded English
queries against a WEB-only MiniLM pivot scored exact R@1 **0.85**. That is the storage claim,
not the language claim.

## What the harness actually does

For each covering-matrix config it:

1. Loads committed queries (`src/main/retrieval/data/queries.json`) and expands noisy variants
   deterministically (`degrade.ts`).
2. Builds `FULL_VERSE` chunks through the production adapter (`buildFullVerseChunks`), which
   imports the VRS-109 segmenter and normaliser. Tests must import that module; do not copy
   chunking into `tests/`.
3. Embeds passages and queries through an `EmbeddingEngine` (hash in CI; Transformers.js ONNX
   `dtype: 'q8'` in this folder).
4. Searches with brute-force cosine (`exactCosineTopK`), collapsing duplicate canonical ids.
5. Emits per-class Recall@1/3/5, MRR, precision@k, and false-positive rate (`1 - P@5`), plus
   chunk count, vector bytes, index build ms, p50/p95 query latency, and RSS.
6. Writes JSON under `results/` (gitignored).

It is a **covering matrix**, not a full cartesian product of pivot × model × dim × quant ×
prefix. Gemma quality used gold verses plus 150 distractors (327 chunks) so the 300M model could
finish; MiniLM / BGE / E5 used the 1,200-row committed pivot corpus. Gemma quality is therefore
slightly easier and must be labelled as such.

## Commands (from the repo root)

```bash
# CI / no models. Hash engine only, tiny query slice, smoke corpus.
npm run benchmark:retrieval -- --smoke

# Full covering matrix. Downloads ONNX weights on first run.
npm run benchmark:retrieval

# One or more config ids (comma-separated)
npm run benchmark:retrieval -- --only=minilm-web-384,bge-web
npm run benchmark:retrieval -- --only=e5-cross-lingual,gemma-cross-lingual
```

Install the nested package **once**. Do not add `@huggingface/transformers` to the app root
`package.json`.

```bash
cd scripts/retrieval-benchmark
npm install
npm install @huggingface/transformers   # optional; required for neural rows
```

`npm test` at the repo root runs the smoke subset in `tests/unit/retrieval/benchmark.test.ts`.
It never downloads models and never writes `results/`.

## Reproduce the 2026-08-18 log numbers

Hardware that produced the log: x86_64 Linux, CPU ONNX, no NVIDIA GPU, same class of machine as
VRS-134 (Intel Core Ultra 7 155H, ~14 GiB RAM). Use `dtype: 'q8'` (already set in
`src/transformersEngine.ts`). A first fp32 E5 pass OOM’d at ~449 MB.

1. From a clean checkout of `vrs-125` (or `main` after merge), `npm install` at the repo root.
2. Install the nested optional runtime as above.
3. Run the full matrix. Expect tens of minutes; Gemma is the long pole (~56 ms/verse encode).
   Rows skip with `skipped-missing-model` if Transformers.js or a Hub snapshot is missing —
   that is not a pass.
4. While it runs, `scripts/retrieval-benchmark/results/matrix-partial.json` is rewritten after
   every completed config so a crash does not lose earlier rows.
5. On completion, a stamped file is written:
   `scripts/retrieval-benchmark/results/matrix-<ISO-stamp>.json`
   (colons and dots in the timestamp are replaced with `-`).
6. Stdout prints a compact `{ summary, scale, footprint }` JSON. `summary[].recallAt1` is
   **exact_quotation only**, not the class you probably care about for live search. Read
   `rows[].report.byClass` in the stamped file for paraphrase / conceptual / sermon / noisy.
7. Compare `byClass` and `cost` against the tables in `docs/tickets/logs/vrs-125-log.md`.
   Do not treat an older `matrix-partial.json` or an `--only` rerun as the covering matrix:
   those files omit `scale` / `footprint` and may still carry the subsampled 1,200-row byte
   count in `cost.vectorBytes`.

The **canonical** footprint is `footprint.semanticBytes` on a full (non-`--only`) run:
`31,098 × 384 × 1 = 11,941,632` bytes for Fast/Balanced int8. `cost.vectorBytes` inside a row
is the **subsampled corpus used for that quality run**, not the protestant WEB projection.

### Config ids in the covering matrix

Hash rows exist so `--smoke` and missing-model CI still exercise pivot / prefix / cross arms.

| id                                      | Model       | What it isolates                                    |
| --------------------------------------- | ----------- | --------------------------------------------------- |
| `minilm-web-384`                        | MiniLM      | WEB dynamic pivot, 384 float32, unprefixed          |
| `minilm-web-384-int8`                   | MiniLM      | int8 recall cost vs the row above                   |
| `minilm-web-256-trunc` / `128-trunc`    | MiniLM      | truncation is not MRL; do not ship truncated MiniLM |
| `minilm-kjv-384` / `para` / `web-kjv`   | MiniLM      | pivot philosophy                                    |
| `minilm-cross-translation`              | MiniLM      | KJV wording vs WEB-only index                       |
| `minilm-prefix-*-only`                  | MiniLM      | typed vs spoken prefix contrast                     |
| `bge-web`                               | BGE-small   | Balanced candidate                                  |
| `e5-web-asym` / `e5-cross-lingual`      | e5-small    | multilingual reference, not a tier                  |
| `gemma-768` / `512-mrl` / `256` / `128` | Gemma       | Accurate MRL curve (327-chunk corpus)               |
| `gemma-cross-lingual`                   | Gemma @ 512 | Spanish vs English WEB                              |

## How results are stored

Nothing under `results/` is committed. `.gitignore` also drops `corpora/` and `models/` in this
folder. Hugging Face snapshots typically land in the user cache
(`~/.cache/huggingface/`), not in git.

| Path                               | When written                  | Contents                                                                                                       |
| ---------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `results/matrix-partial.json`      | After every successful config | `{ rows }` only. Each `report.queries` is stripped to `[]`.                                                    |
| `results/matrix-<stamp>.json`      | Once, at end of the process   | `{ rows, scale, footprint }`. Same stripped per-query arrays.                                                  |
| stdout                             | End of process                | Compact summary: id, status, exact R@1, chunkCount, p95, plus `scale` and `footprint`                          |
| `docs/tickets/logs/vrs-125-log.md` | Hand-copied after the matrix  | **Canonical decisions.** Re-runs that disagree with the log need a dated log addendum, not a silent overwrite. |

Each `rows[]` entry:

```json
{
  "id": "minilm-web-384",
  "status": "ok",
  "modelId": "Xenova/all-MiniLM-L6-v2",
  "report": {
    "config": { "pivotIds": ["WEB"], "dimension": 384, "quantization": "float32", "...": "..." },
    "cost": {
      "chunkCount": 1200,
      "vectorBytes": 1843200,
      "indexBuildMs": 3800,
      "queryLatencyMsP50": 4.1,
      "queryLatencyMsP95": 5.3,
      "searchRssBytes": 128000000
    },
    "transport": {
      "rawBytes": 1843200,
      "compressedBytes": 1706555,
      "ratio": 1.08,
      "decodeMs": 6.9,
      "peakTemporaryBytes": 5392955,
      "encoding": "gzip"
    },
    "byClass": [{ "class": "exact_quotation", "queryCount": 80, "recallAt1": 0.838, "...": "..." }],
    "queries": []
  }
}
```

`status` is `ok` or `skipped-missing-model`. Transport is only attached for
`minilm-web-384`, `hash-web-32-float32`, and `gemma-128-mrl`. `decodeMs` is **gunzip only**,
not gzip+gunzip. `scale` is a 31,000-row synthetic unit-vector probe (search time, not encode
time). `footprint.translationsDoNotMultiplyVectors` is always `true`.

Per-query rankings are dropped on purpose so result files stay small and do not commit query
text. To inspect a ranking, run `--only=<id>` under a debugger or temporarily stop stripping
`queries` — do not check that dump in.

## Dataset (committed, not under this folder)

| File                                        | Role                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| `src/main/retrieval/data/queries.json`      | 260 human-authored rows: 40+ per clean class, 40 KJV-worded, 20 Spanish |
| `src/main/retrieval/data/pivot-corpus.json` | ~1,200 public-domain WEB + KJV verses (gold + distractors)              |
| `src/main/retrieval/data/smoke-corpus.json` | 20 verses for `--smoke` / hash CI                                       |

Noisy variants are **not** stored. `expandNoisyVariants` degrades every clean row with a
seeded transform (`missing_word`, homophone, …) so CI is stable. Gold references are
canonical USX ids (`JHN.3.16`), the same ids VRS-107 uses.

The paraphrase-heavy pivot is a synthetic amplifier over WEB (`amplifier.ts`). AMP/MSG cannot
be shipped.

## Tests vs the full matrix

| Layer        | Command                                  | What it proves                                                                                                                                               |
| ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit (CI)    | `npm test`                               | Dataset coverage, degrader, metrics, production `FULL_VERSE` source, prefixes, int8/MRL, exact search, hash-engine harness, footprint projection, gzip probe |
| Smoke matrix | `npm run benchmark:retrieval -- --smoke` | Hash covering arms end-to-end, including skip/write paths                                                                                                    |
| Full matrix  | `npm run benchmark:retrieval`            | Neural quality, MRL curve, cross-lingual, 31k search scale. **Not CI.**                                                                                      |

Adding a neural model to `npm test` would download Hub weights in CI. Do not do that. If you
need a new behaviour in CI, extend `tests/unit/retrieval/benchmark.test.ts` and import
production modules.

## Extending the matrix

1. Add a config object to the `configs` array in `src/cli.ts`. Give it a stable `id`.
2. If it is multilingual, put `cross-lingual` in the id so `subsetQueries` keeps non-English
   rows.
3. If it is Gemma-class (slow / large), either accept the 327-chunk subset in `versesForConfig`
   or raise RAM and drop that special case — document which corpus you used in the log.
4. Re-run `--only=<id>` first, then a full matrix if the row changes a baseline decision.
5. Append measurements to `docs/tickets/logs/vrs-125-log.md`. Do not silently edit the four
   numbered decisions without a dated note.

VRS-126 should call `runBenchmark` with additional chunk types rather than forking this CLI.
VRS-127 implements `EmbeddingEngine` for the three tiers above. VRS-128 wraps `exactCosineTopK`
behind `VectorIndex` over a raw sidecar matrix.

## Compare local scripture models (VRS-469)

From the repository root with desktop dependencies installed, run

```sh
node --test scripts/retrieval-benchmark/src/tier-runner.test.mjs
python3 scripts/retrieval-benchmark/create-tier-notebook.py
node scripts/retrieval-benchmark/results/tiers.mjs bge --bundled
```

The last command checks the installed repository files and never downloads a
model. For all six candidates, upload the generated private
`scripts/retrieval-benchmark/results/VRS-469.ipynb` to a new Colab CPU
runtime. Run all cells and save the JSON report. Repeating the benchmark cell
retries failed models. Do not publish the notebook. It contains compiled
benchmark helpers and evaluation data. Model downloads total 1.94 GB on
the runtime. Each candidate gets a separate process with two ONNX threads.
The cloud BGE revision has the same ONNX hash as the bundled version but
different tokenizer metadata. Compare the paired ranks before attributing
differences to another model.

The 1,200 WEB rows are a fixed evaluation subset. Each of the 260 original
queries gets one simulated noisy variant. English and Spanish are separate,
and noisy rows are a stress test, not additional independent observations.
Use the English paraphrase group as the primary comparison. A single
English paraphrase changes recall by 2.5 percentage points. Treat close
differences as inconclusive. Use a larger field evaluation before inferring
a 1–2 point advantage. Recall counts any expected verse, MRR uses the
first relevant rank across all rows. Latency covers single-query encoding
and quantization after warmup. Peak RSS includes model loading and
document encoding. The 31,102-row index size is a projection from the
shipped VRSI header. The benchmark does not create a release index or
measure hybrid ranking, live card exposure or device acceleration.
