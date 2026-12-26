/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, stat, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { cpus } from 'node:os'
import { AutoTokenizer, env } from '@huggingface/transformers'
import * as ort from 'onnxruntime-node'
import {
  loadBenchmarkQueries,
  expandNoisyVariants,
  assertDatasetCoverage
} from '../../../src/main/retrieval/benchmark/dataset'
import { loadPivotCorpus } from '../../../src/main/retrieval/benchmark/corpus'
import { aggregateByClass, percentile, scoreQuery } from '../../../src/shared/retrieval/metrics'
import { exactCosineTopK } from '../../../src/shared/retrieval/exactSearch'
import { l2Normalize, quantizeInt8 } from '../../../src/shared/retrieval/quantize'
import { applyEmbeddingPrefix } from '../../../src/shared/retrieval/prefixes'
import specs from './tier-candidates.json'

export async function verify(path, expected) {
  const { size } = await stat(path)
  if (size !== expected.size) throw new Error('Size mismatch for ' + path)
  const sha = createHash('sha256')
  const blob = createHash('sha1').update('blob ' + size + '\0')
  for await (const chunk of createReadStream(path)) {
    sha.update(chunk)
    blob.update(chunk)
  }
  const sha256 = sha.digest('hex')
  if ((expected.digest.length === 64 ? sha256 : blob.digest('hex')) !== expected.digest)
    throw new Error('Digest mismatch for ' + path)
  return { size, sha256 }
}

async function prepare(spec, dir, bundled) {
  const files = {}
  for (const [file, expected] of Object.entries(spec.files)) {
    const path = join(dir, file)
    try {
      files[file] = await verify(path, expected)
    } catch (error) {
      if (bundled || error.code !== 'ENOENT') throw error
      await mkdir(dirname(path), { recursive: true })
      const temp = path + '.' + process.pid + '.pending'
      try {
        const response = await fetch(
          'https://huggingface.co/' + spec.repo + '/resolve/' + spec.revision + '/' + file,
          { signal: AbortSignal.timeout(240000) }
        )
        if (!response.ok) throw new Error(file + ' HTTP ' + response.status)
        await pipeline(response.body, createWriteStream(temp, { flags: 'wx' }))
        files[file] = await verify(temp, expected)
        await rename(temp, path)
      } finally {
        await rm(temp, { force: true })
      }
    }
  }
  return files
}

export function prefix(spec, role, text) {
  if (spec.prefix === 'query') return role === 'query' ? 'query: ' + text : text
  if (spec.prefix === 'instruct')
    return role === 'query'
      ? 'Instruct: Given a spoken sermon excerpt or paraphrase, retrieve the relevant Bible verse\nQuery:' +
          text
      : text
  return applyEmbeddingPrefix(text, role, spec.prefix)
}

export function pool(output, mask, mode, dim, width = dim) {
  if (!Number.isInteger(width) || width <= 0 || width > dim) throw new Error('Invalid index width')
  const [batch, length] = mask.dims
  const projected = mode === 'sentence_embedding'
  const shape = projected ? [batch, dim] : [batch, length, dim]
  if (!output || output.dims.join() !== shape.join()) throw new Error('Expected output ' + shape)
  return Array.from({ length: batch }, (_, row) => {
    const v = new Float32Array(dim)
    let count = 0
    for (let t = 0; t < (projected ? 1 : length); t++) {
      if (!projected && !mask.data[row * length + t]) continue
      const start = (projected ? row : row * length + t) * dim
      for (let j = 0; j < dim; j++) {
        const x = output.data[start + j]
        v[j] = mode === 'mean' ? v[j] + x : x
      }
      count++
      if (mode === 'cls') break
    }
    if (!count || !v.every(Number.isFinite) || !v.some(Boolean)) throw new Error('Invalid vector')
    const truncated = v.subarray(0, width)
    if (!truncated.some(Boolean)) throw new Error('Empty truncated vector')
    return quantizeInt8(l2Normalize(truncated))
  })
}

async function run(name, bundled) {
  if (!Object.hasOwn(specs, name) || (bundled && name !== 'bge'))
    throw new Error('Invalid candidate')
  const spec = { ...specs[name] }
  const data = 'src/main/retrieval/data/'
  const queries = expandNoisyVariants(loadBenchmarkQueries(data + 'queries.json'))
  assertDatasetCoverage(queries)
  const corpus = loadPivotCorpus(data + 'pivot-corpus.json')
  const rows = corpus.map(({ canonicalVerseId }) => ({
    chunkId: canonicalVerseId,
    canonicalVerseId
  }))
  const ids = new Set(rows.map((r) => r.chunkId))
  if (
    ids.size !== 1200 ||
    rows.length !== ids.size ||
    queries.length !== 520 ||
    queries.some((q) => q.expected.some((id) => !ids.has(id)))
  )
    throw new Error('Incomplete evaluation set')
  const dir = resolve(
    bundled ? 'resources/models/retrieval' : 'scripts/retrieval-benchmark/models/' + spec.revision,
    spec.repo
  )
  if (bundled) spec.files = spec.bundled
  const files = await prepare(spec, dir, bundled)
  env.allowRemoteModels = false
  const tokenizer = await AutoTokenizer.from_pretrained(dir, { local_files_only: true })
  const session = await ort.InferenceSession.create(join(dir, 'onnx/model_quantized.onnx'), {
    executionProviders: ['cpu'],
    intraOpNumThreads: 2,
    interOpNumThreads: 1
  })
  const width = spec.mrl ?? spec.dim
  async function embed(texts, role) {
    const tokens = tokenizer(
      texts.map((s) => prefix(spec, role, s)),
      { padding: true, truncation: true, max_length: 512 }
    )
    const inputs = {}
    for (const key of session.inputNames) {
      const field = tokens[key]
      if (!field) throw new Error('Missing input ' + key)
      inputs[key] = new ort.Tensor(field.type, field.data, field.dims)
    }
    const result = await session.run(inputs)
    const out =
      spec.pool === 'sentence_embedding'
        ? result.sentence_embedding
        : (result.last_hidden_state ?? result.token_embeddings)
    return pool(out, tokens.attention_mask, spec.pool, spec.dim, width)
  }
  const index = { dimension: width, rows, int8: new Int8Array(rows.length * width) }
  for (let i = 0; i < rows.length; i += 8) {
    const vectors = await embed(
      corpus.slice(i, i + 8).map((r) => r.web),
      'passage'
    )
    vectors.forEach((v, j) => index.int8.set(v, (i + j) * width))
  }
  const metrics = [],
    times = []
  await embed([queries[0].query], 'query')
  for (const q of queries) {
    const start = performance.now()
    const [v] = await embed([q.query], 'query')
    times.push(performance.now() - start)
    const hits = exactCosineTopK(index, v, rows.length)
    metrics.push(scoreQuery(q.id, q.class, q.language, q.surface, q.expected, hits))
  }
  const modelBytes = Object.values(files).reduce((n, f) => n + f.size, 0)
  return {
    name,
    repo: spec.repo,
    revision: bundled ? 'bundled' : spec.revision,
    files,
    modelBytes,
    width,
    projectedIndexBytes: 64 + 31102 * width,
    evaluationRows: rows.length,
    cpu: cpus()[0].model,
    peakRssKiB: process.resourceUsage().maxRSS,
    p50Ms: percentile(times, 50),
    p95Ms: percentile(times, 95),
    en: aggregateByClass(metrics.filter((m) => m.language === 'en')),
    es: aggregateByClass(metrics.filter((m) => m.language === 'es')),
    ranks: metrics.map((m) => [m.queryId, m.mrr ? Math.round(1 / m.mrr) : null])
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.argv[2], process.argv[3] === '--bundled')
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
