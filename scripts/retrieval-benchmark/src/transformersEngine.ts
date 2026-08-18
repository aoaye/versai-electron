import type { EmbeddingEngine } from '../../../src/main/retrieval/embeddingEngine'
import type { EmbeddingRole } from '../../../src/shared/retrieval/types'

interface FeatureExtractionOutput {
  data: Float32Array | number[]
  dims: number[]
}

function vectorsFromOutput(output: FeatureExtractionOutput, expectedRows: number): Float32Array[] {
  const data = output.data instanceof Float32Array ? output.data : Float32Array.from(output.data)
  if (expectedRows === 1 && output.dims.length === 1) {
    return [data]
  }
  const rows = output.dims[0] ?? expectedRows
  const cols = output.dims[1] ?? Math.floor(data.length / rows)
  const vectors: Float32Array[] = []
  for (let i = 0; i < rows; i += 1) {
    vectors.push(data.slice(i * cols, (i + 1) * cols))
  }
  return vectors
}

interface FeatureExtractionPipeline {
  (
    texts: string[],
    options: { pooling: 'mean'; normalize: boolean }
  ): Promise<FeatureExtractionOutput>
}

export async function createTransformersEngine(modelId: string): Promise<EmbeddingEngine> {
  let pipeline: (
    task: string,
    model: string,
    options?: { dtype?: string }
  ) => Promise<FeatureExtractionPipeline>
  try {
    const transformers = (await import('@huggingface/transformers')) as {
      pipeline: (
        task: string,
        model: string,
        options?: { dtype?: string }
      ) => Promise<FeatureExtractionPipeline>
    }
    pipeline = transformers.pipeline
  } catch {
    throw new Error('skipped-missing-model: @huggingface/transformers is not installed')
  }

  const extractor = await pipeline('feature-extraction', modelId, { dtype: 'q8' })

  return {
    id: modelId,
    nativeDimension: modelId.includes('embeddinggemma') ? 768 : 384,
    crossLingual: modelId.includes('e5') || modelId.includes('embeddinggemma'),
    async embed(texts: readonly string[], role: EmbeddingRole): Promise<Float32Array[]> {
      void role
      const batchSize = 32
      const vectors: Float32Array[] = []
      for (let start = 0; start < texts.length; start += batchSize) {
        const batch = texts.slice(start, start + batchSize)
        const output = await extractor([...batch], { pooling: 'mean', normalize: true })
        vectors.push(...vectorsFromOutput(output, batch.length))
      }
      return vectors
    }
  }
}
