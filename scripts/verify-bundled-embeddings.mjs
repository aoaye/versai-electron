import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { env, pipeline } from '@huggingface/transformers'

env.allowRemoteModels = false
env.localModelPath = fileURLToPath(new URL('../resources/models/retrieval/', import.meta.url))

const extractor = await pipeline('feature-extraction', 'Snowflake/snowflake-arctic-embed-s', {
  dtype: 'q8'
})
try {
  const result = await extractor(['Love your neighbor'], { pooling: 'mean', normalize: true })
  assert.deepEqual(result.dims, [1, 384])
  assert.ok(result.data.every(Number.isFinite))
  assert.ok(Math.abs(Math.hypot(...result.data) - 1) < 0.001)
} finally {
  await extractor.dispose()
}
