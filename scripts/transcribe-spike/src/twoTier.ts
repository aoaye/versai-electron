import type { SpikeConfig, SpikeMetrics } from './schema'
import { runHarness, type HarnessOptions } from './harness'

export async function runTwoTier(
  display: SpikeConfig,
  retrieval: SpikeConfig,
  options?: HarnessOptions
): Promise<SpikeMetrics> {
  const d = await runHarness(display, options)
  const r = await runHarness(retrieval, options)
  return {
    ...d.metrics,
    configId: `two-tier:${display.id}+${retrieval.id}`,
    consumers: {
      display: { latencyMs: d.metrics.latencyMs },
      retrieval: { wer: r.metrics.wer }
    },
    notes: [
      'two-tier consumers measured sequentially in the spike (display then retrieval) to bound RAM; live VRS-137 should run them as concurrent persistent instances if Decision 6 allows',
      ...d.metrics.notes.map((n) => `display: ${n}`),
      ...r.metrics.notes.map((n) => `retrieval: ${n}`)
    ]
  }
}
