# VRS-268 archive retrieval benchmark

Isolated covering-matrix CLI for cross-service archive indexing / retrieval profile
selection. **Selected profile constants live under**
`src/shared/serviceArchive/archiveRetrievalProfile.ts`. This folder is the offline
harness, fixtures, policy, and gitignored reports. `electron-builder.yml` excludes
`scripts/archive-retrieval-benchmark/**` from the shipped app. Do not import it from
`src/main/index.ts`, the renderer, or preload.

## Decision (read this first)

| Profile              | Verdict | Why                                                         |
| -------------------- | ------- | ----------------------------------------------------------- |
| FTS lexical          | PASS    | small/medium synthetic floors; zero new native deps         |
| Exact bounded matrix | PASS    | shared `exactCosineTopK`; capped rows; not on renderer/Live |
| SQLite vector        | BLOCKED | no sqlite-vec; packaging risk                               |
| Sidecar ANN          | DEFER   | unjustified while exact PASSes; soak outstanding            |

Default: **FTS + exact bounded matrix**. Semantic unavailable → **lexical fallback**.

## Commands (repo root)

```bash
npm run benchmark:archive-retrieval -- --validate-only
npm run benchmark:archive-retrieval:gates
npm run benchmark:archive-retrieval -- --evaluate-gates --out /tmp/archive-retrieval
```

Install the nested package once:

```bash
cd scripts/archive-retrieval-benchmark && npm install
```

## Tests

`npm test` covers adapters + gate evaluate via
`tests/unit/serviceArchive/archiveRetrieval*.test.ts`. CI never downloads models and
never claims packaged OS PASS.
