# VRS-125 retrieval benchmark

Harness for the scripture retrieval baseline. **Production chunking lives in `src/main/retrieval/`.** This folder is the optional-ML CLI and downloaded corpora. It is excluded from the shipped app.

## Commands (from repo root)

```bash
# Fast covering matrix with the hash engine only
npm run benchmark:retrieval -- --smoke

# Full covering matrix (downloads ONNX models if @huggingface/transformers is installed here)
npm run benchmark:retrieval
```

Install the optional runtime once:

```bash
cd scripts/retrieval-benchmark
npm install
npm install @huggingface/transformers   # optional
```

`npm test` at the repo root runs the smoke subset only. It never downloads models.

## What the matrix decides

Recorded in `docs/tickets/logs/vrs-125-log.md`:

1. Pivot set (WEB vs KJV vs paraphrase-heavy proxy; one vs two pivots)
2. Whether exact in-memory cosine meets §61 for a `FULL_VERSE` index
3. int8 recall cost
4. Fast / Balanced / Accurate shortlist, dimension, and prefix convention

Chunk-type selection is VRS-126 / VRS-131, using this same harness.
