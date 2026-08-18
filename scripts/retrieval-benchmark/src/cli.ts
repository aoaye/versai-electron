import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  expandNoisyVariants,
  loadBenchmarkQueries,
  assertDatasetCoverage
} from '../../../src/main/retrieval/benchmark/dataset'
import { runBenchmark, projectFootprint } from '../../../src/main/retrieval/benchmark/harness'
import {
  loadPivotCorpus,
  versesForPivots,
  type PivotId
} from '../../../src/main/retrieval/benchmark/corpus'
import { measureExactSearchScale } from '../../../src/main/retrieval/benchmark/scaleSearch'
import {
  HashEmbeddingEngine,
  type EmbeddingEngine
} from '../../../src/main/retrieval/embeddingEngine'
import {
  PROTESTANT_FULL_VERSE_COUNT,
  type BenchmarkConfig,
  type BenchmarkQuery
} from '../../../src/shared/retrieval/types'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '../../..')
const queryPath = join(repoRoot, 'src/main/retrieval/data/queries.json')
const corpusPath = join(repoRoot, 'src/main/retrieval/data/pivot-corpus.json')
const smokeCorpusPath = join(repoRoot, 'src/main/retrieval/data/smoke-corpus.json')

export interface MatrixRow {
  id: string
  status: 'ok' | 'skipped-missing-model'
  modelId: string
  report?: Awaited<ReturnType<typeof runBenchmark>>
  skipReason?: string
}

export interface CoveringMatrixResult {
  rows: MatrixRow[]
  scale: {
    fullVerse31kInt8_128: ReturnType<typeof measureExactSearchScale>
    fullVerse31kFloat32_384: ReturnType<typeof measureExactSearchScale>
  }
  footprint: ReturnType<typeof projectFootprint>
}

async function resolveEngine(
  modelId: string,
  dimension: number,
  cache: Map<string, EmbeddingEngine>
): Promise<EmbeddingEngine | null> {
  const cached = cache.get(modelId)
  if (cached) {
    return cached
  }
  if (modelId.startsWith('hash')) {
    const engine = new HashEmbeddingEngine({ dimension })
    cache.set(modelId, engine)
    return engine
  }
  try {
    const mod = await import('./transformersEngine.ts')
    const engine = await mod.createTransformersEngine(modelId)
    cache.set(modelId, engine)
    return engine
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (
      message.includes('Cannot find package') ||
      message.includes('skipped-missing-model') ||
      message.includes('Unable to locate file') ||
      message.includes('404')
    ) {
      return null
    }
    throw error
  }
}

function subsetQueries(queries: readonly BenchmarkQuery[], configId: string): BenchmarkQuery[] {
  if (configId.includes('cross-lingual')) {
    return queries.filter((query) => query.language !== 'en')
  }
  const english = queries.filter((query) => query.language === 'en')
  if (configId.includes('typed-only')) {
    return english.filter((query) => query.surface === 'typed')
  }
  if (configId.includes('spoken-only')) {
    return english.filter((query) => query.surface === 'spoken')
  }
  if (configId.includes('cross-translation')) {
    return english.filter((query) => query.wordingSource === 'KJV')
  }
  return english
}

export async function runCoveringMatrix(options?: {
  smoke?: boolean
  only?: string
  resultsDir?: string
}): Promise<CoveringMatrixResult> {
  const smoke = options?.smoke ?? false
  const clean = loadBenchmarkQueries(queryPath)
  const queries = expandNoisyVariants(clean)
  if (!smoke) {
    assertDatasetCoverage(queries)
  }
  const corpus = loadPivotCorpus(smoke ? smokeCorpusPath : corpusPath)
  const selectedQueries = smoke
    ? queries.filter(
        (query) =>
          ['eq-001', 'pq-001', 'cq-001', 'sq-001', 'mv-001'].includes(query.id) ||
          query.sourceId === 'eq-001'
      )
    : queries

  const configs: Array<BenchmarkConfig & { pivots: readonly PivotId[] }> = [
    {
      id: 'hash-web-32-float32',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-web-32-int8',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'int8',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-kjv-32',
      pivotIds: ['KJV'],
      pivots: ['KJV'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-para-32',
      pivotIds: ['PARA'],
      pivots: ['PARA'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-web-kjv-32',
      pivotIds: ['WEB', 'KJV'],
      pivots: ['WEB', 'KJV'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-prefix-asym-typed-only',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-asymmetric'
    },
    {
      id: 'hash-prefix-sym-query-spoken-only',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-symmetric'
    },
    {
      id: 'hash-cross-translation',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'hash-cross-lingual',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'hash-32',
      dimension: 32,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-web-384',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-web-384-int8',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'int8',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-web-128-trunc',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 128,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-web-256-trunc',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 256,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-kjv-384',
      pivotIds: ['KJV'],
      pivots: ['KJV'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-para-384',
      pivotIds: ['PARA'],
      pivots: ['PARA'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-web-kjv-384',
      pivotIds: ['WEB', 'KJV'],
      pivots: ['WEB', 'KJV'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-cross-translation',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'minilm-prefix-asym-typed-only',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-asymmetric'
    },
    {
      id: 'minilm-prefix-sym-query-spoken-only',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/all-MiniLM-L6-v2',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-symmetric'
    },
    {
      id: 'e5-web-asym',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/multilingual-e5-small',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-asymmetric'
    },
    {
      id: 'e5-cross-lingual',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/multilingual-e5-small',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-asymmetric'
    },
    {
      id: 'e5-prefix-sym-query-spoken-only',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/multilingual-e5-small',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'e5-asymmetric',
      queryPrefix: 'e5-symmetric'
    },
    {
      id: 'bge-web',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'Xenova/bge-small-en-v1.5',
      dimension: 384,
      quantization: 'float32',
      documentPrefix: 'bge-query',
      queryPrefix: 'bge-query'
    },
    {
      id: 'gemma-768',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'onnx-community/embeddinggemma-300m-ONNX',
      dimension: 768,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'gemma-512-mrl',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'onnx-community/embeddinggemma-300m-ONNX',
      dimension: 512,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'gemma-cross-lingual',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'onnx-community/embeddinggemma-300m-ONNX',
      dimension: 512,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'gemma-256-mrl',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'onnx-community/embeddinggemma-300m-ONNX',
      dimension: 256,
      quantization: 'float32',
      documentPrefix: 'none',
      queryPrefix: 'none'
    },
    {
      id: 'gemma-128-mrl',
      pivotIds: ['WEB'],
      pivots: ['WEB'],
      modelId: 'onnx-community/embeddinggemma-300m-ONNX',
      dimension: 128,
      quantization: 'int8',
      documentPrefix: 'none',
      queryPrefix: 'none'
    }
  ]

  const onlyIds = options?.only
    ?.split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  const runConfigs = smoke
    ? configs.filter((config) => config.modelId.startsWith('hash')).slice(0, 8)
    : onlyIds && onlyIds.length > 0
      ? configs.filter((config) => onlyIds.includes(config.id))
      : configs
  const rows: MatrixRow[] = []
  const engineCache = new Map<string, EmbeddingEngine>()
  const resultsDir = options?.resultsDir ?? join(repoRoot, 'scripts/retrieval-benchmark/results')
  mkdirSync(resultsDir, { recursive: true })
  const goldIds = new Set(selectedQueries.flatMap((query) => query.expected))

  function versesForConfig(
    configId: string,
    pivotIds: readonly PivotId[]
  ): ReturnType<typeof versesForPivots> {
    if (!configId.startsWith('gemma')) {
      return versesForPivots(corpus, pivotIds)
    }
    const required = corpus.filter((row) => goldIds.has(row.canonicalVerseId))
    const extra = corpus.filter((row) => !goldIds.has(row.canonicalVerseId)).slice(0, 150)
    return versesForPivots([...required, ...extra], pivotIds)
  }

  for (const config of runConfigs) {
    let engine: EmbeddingEngine | null = null
    try {
      engine = await resolveEngine(config.modelId, config.dimension, engineCache)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      rows.push({
        id: config.id,
        status: 'skipped-missing-model',
        modelId: config.modelId,
        skipReason: message.slice(0, 300)
      })
      continue
    }
    if (!engine) {
      rows.push({
        id: config.id,
        status: 'skipped-missing-model',
        modelId: config.modelId,
        skipReason: 'Optional transformers runtime or model weights are not installed'
      })
      continue
    }
    console.error(`running ${config.id} (${config.modelId})`)
    const fullReport = await runBenchmark({
      config,
      verses: versesForConfig(config.id, config.pivots),
      queries: subsetQueries(selectedQueries, config.id),
      engine,
      includeTransport:
        config.id === 'minilm-web-384' ||
        config.id === 'hash-web-32-float32' ||
        config.id === 'gemma-128-mrl'
    })
    const report = { ...fullReport, queries: [] }
    rows.push({ id: config.id, status: 'ok', modelId: config.modelId, report })
    writeFileSync(join(resultsDir, 'matrix-partial.json'), JSON.stringify({ rows }, null, 2))
  }

  const int8Scale = measureExactSearchScale({
    rowCount: 31_000,
    dimension: 128,
    quantization: 'int8',
    queries: smoke ? 3 : 25
  })
  const floatScale = measureExactSearchScale({
    rowCount: 31_000,
    dimension: 384,
    quantization: 'float32',
    queries: smoke ? 3 : 15
  })

  const result: CoveringMatrixResult = {
    rows,
    scale: {
      fullVerse31kInt8_128: int8Scale,
      fullVerse31kFloat32_384: floatScale
    },
    footprint: projectFootprint({
      vectorBytesPerPivot: PROTESTANT_FULL_VERSE_COUNT * 384 * 1,
      pivotCount: 1,
      installedTranslations: 100
    })
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  writeFileSync(join(resultsDir, `matrix-${stamp}.json`), JSON.stringify(result, null, 2))
  return result
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const smoke = process.argv.includes('--smoke')
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='))
  const only = onlyArg?.slice('--only='.length)
  runCoveringMatrix({ smoke, only })
    .then((result) => {
      const summary = result.rows.map((row) => ({
        id: row.id,
        status: row.status,
        recallAt1: row.report?.byClass.find((item) => item.class === 'exact_quotation')?.recallAt1,
        chunkCount: row.report?.cost.chunkCount,
        p95: row.report?.cost.queryLatencyMsP95
      }))
      console.log(
        JSON.stringify({ summary, scale: result.scale, footprint: result.footprint }, null, 2)
      )
    })
    .catch((error: unknown) => {
      console.error(error)
      process.exitCode = 1
    })
}
