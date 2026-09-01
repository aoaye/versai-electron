import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadFixtures, runHarness } from '../../../scripts/structured-generation-spike/src/harness'
import { parseMatrixEntry } from '../../../scripts/structured-generation-spike/src/schema'

const spikeRoot = join(__dirname, '../../../scripts/structured-generation-spike')

describe('structured-generation-spike harness (VRS-209)', () => {
  it('runs fake matrix entries against task fixtures', async () => {
    const matrix = JSON.parse(
      readFileSync(join(spikeRoot, 'configs/covering-matrix.json'), 'utf8')
    ) as unknown[]
    const entry = parseMatrixEntry(matrix[0])
    const fixtures = loadFixtures(join(spikeRoot, 'fixtures'))
    const metrics = await runHarness(entry, fixtures)
    expect(metrics.status).toBe('ok')
    expect(metrics.schemaValidRate).toBeGreaterThan(0)
    expect(metrics.taskValidRate).toBeGreaterThan(0)
    expect(metrics.latencyMs.p95).toBeGreaterThan(0)
  })

  it('rejects adversarial fixtures via task validators', async () => {
    const matrix = JSON.parse(
      readFileSync(join(spikeRoot, 'configs/covering-matrix.json'), 'utf8')
    ) as unknown[]
    const entry = parseMatrixEntry(matrix[0])
    const fixtures = loadFixtures(join(spikeRoot, 'fixtures'))
    const metrics = await runHarness(entry, fixtures, { includeAdversarial: true })
    const adversarialRuns = metrics.taskRuns.filter((r) => r.fixtureId.includes(':'))
    expect(adversarialRuns.some((r) => !r.taskValid)).toBe(true)
  })

  it('skips real runtimes when models are absent', async () => {
    const entry = parseMatrixEntry({
      id: 'missing-onnx',
      modelId: 'qwen3-1.7b',
      runtime: 'transformers-js-onnx',
      quantization: 'Q4_K_M',
      sourceRevision: 'Qwen/Qwen3-1.7B',
      licence: 'Apache-2.0',
      fixtureGlob: 'fixtures/tasks/*.json'
    })
    const fixtures = loadFixtures(join(spikeRoot, 'fixtures'))
    const metrics = await runHarness(entry, fixtures)
    expect(metrics.status).toBe('skipped-missing-model')
  })
})
