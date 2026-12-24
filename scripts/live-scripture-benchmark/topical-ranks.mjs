import { createHash } from 'node:crypto'
import { VECTOR_ARTIFACT_HEADER_BYTES } from '../../src/main/retrieval/vectorArtifactFormat.ts'
import { INT8_QUANT_SCALE } from '../../src/shared/retrieval/quantize.ts'
import { env, pipeline } from '@huggingface/transformers'
import fs from 'node:fs'
import path from 'node:path'
import { applyEmbeddingPrefix } from '../../src/shared/retrieval/prefixes.ts'
import { quantizeInt8, l2Normalize } from '../../src/shared/retrieval/quantize.ts'
import fixtures from './fixtures/operator-topical.v1.json' with { type: 'json' }
env.allowRemoteModels = false
env.localModelPath = path.resolve('resources/models/retrieval') + '/'
const embed = await pipeline('feature-extraction', 'Xenova/bge-small-en-v1.5', {
  dtype: 'q8',
  device: 'cpu'
})
const rows = JSON.parse(fs.readFileSync('src/db/data/canonical-verses.json')).sort(
  (a, b) => a.ordinal - b.ordinal
)
const bytes = fs.readFileSync(env.localModelPath + 'balanced-bge-small-en-web-384-int8.bin')
if (
  createHash('sha256').update(bytes).digest('hex') !==
  'caa81676ddd94f6d473f76725d4f0230f33a2649f4d2ce35156984fc2516073e'
)
  throw Error('Unexpected WEB matrix')
const matrix = new Int8Array(bytes.subarray(VECTOR_ARTIFACT_HEADER_BYTES))
if (matrix.length !== 384 * rows.length) throw Error('Incorrect row count')
for (const { query, expected, kind } of fixtures) {
  if (kind === 'reference') continue
  const q = quantizeInt8(
    l2Normalize(
      (
        await embed([applyEmbeddingPrefix(query, 'query', 'bge-query')], {
          pooling: 'mean',
          normalize: true
        })
      ).data
    )
  )
  const ranked = rows
    .map(({ id }, i) => {
      let dot = 0
      for (let j = 0; j < 384; j++) dot += q[j] * matrix[384 * i + j]
      return { id, score: dot / INT8_QUANT_SCALE ** 2 }
    })
    .sort((a, b) => b.score - a.score)
  console.log(
    query,
    ranked.flatMap(({ id, score }, i) =>
      i < (kind === 'target' ? 5 : 1) || expected.includes(id) ? [[i + 1, id, score]] : []
    )
  )
}
await embed.dispose()
