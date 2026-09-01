# VRS-209 structured-generation spike

Throwaway benchmark for local SLM/runtime selection. **Not imported by production `src/`.**

## Tasks

| Task                   | Schema                                                     |
| ---------------------- | ---------------------------------------------------------- |
| lyric-formatting       | `src/shared/structuredGeneration/tasks/lyricFormatting.ts` |
| slide-grouping         | slideGrouping                                              |
| anomaly-classification | anomalyClassification                                      |
| taxonomy-suggestion    | taxonomySuggestion                                         |

Validators and task contracts live in `src/shared/structuredGeneration/` for VRS-210.

## Run (CI / smoke)

```bash
npm run spike:structured-generation -- --matrix configs/covering-matrix.json --runtime fake
```

## Run (manual model measurement)

Install optional deps per runtime, then:

```bash
npm run spike:structured-generation -- --matrix configs/covering-matrix.json --runtime transformers-js-onnx
npm run spike:structured-generation -- --matrix configs/covering-matrix.json --runtime llama-cpp-gguf
```

Results write to `results/` (gitignored). Update `src/shared/structuredGeneration/manifests/decision-manifest.v1.json` after manual runs.

## Exports for VRS-210

- `src/shared/structuredGeneration/manifests/model-candidates.v1.json`
- `src/shared/structuredGeneration/manifests/thresholds.v1.json`
- `src/shared/structuredGeneration/manifests/decision-manifest.v1.json`
- `fixtures/tasks/*.json`
