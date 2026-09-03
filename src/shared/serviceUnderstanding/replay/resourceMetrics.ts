import type { ResourceMetricValues } from './types'

export type ResourceMeasurementMode = 'runtime' | 'disabled'

/**
 * Deterministic CI mode returns null resource observations.
 * Runtime mode samples Node process memory (and optional CPU) — nondeterministic,
 * analogous to lyric processing-latency observations.
 */
export function sampleResourceMetrics(
  mode: ResourceMeasurementMode = 'disabled'
): ResourceMetricValues {
  if (mode === 'disabled') {
    return {
      peakRssMb: null,
      cpuTimeMs: null,
      mode: 'disabled',
      nondeterministic: false
    }
  }

  const memory = process.memoryUsage()
  const peakRssMb = memory.rss / (1024 * 1024)

  let cpuTimeMs: number | null = null
  if (typeof process.cpuUsage === 'function') {
    const cpu = process.cpuUsage()
    cpuTimeMs = (cpu.user + cpu.system) / 1000
  }

  return {
    peakRssMb,
    cpuTimeMs,
    mode: 'runtime',
    nondeterministic: true
  }
}

export function stubResourceMetrics(): ResourceMetricValues {
  return sampleResourceMetrics('disabled')
}

/** Aggregate: max peak RSS across cases; max CPU sample (process-wide, nondeterministic). */
export function aggregateResourceMetrics(values: ResourceMetricValues[]): ResourceMetricValues {
  const modes = new Set(values.map((value) => value.mode))
  if (modes.has('runtime')) {
    const peaks = values
      .map((value) => value.peakRssMb)
      .filter((value): value is number => value !== null)
    const cpus = values
      .map((value) => value.cpuTimeMs)
      .filter((value): value is number => value !== null)
    return {
      peakRssMb: peaks.length === 0 ? null : Math.max(...peaks),
      cpuTimeMs: cpus.length === 0 ? null : Math.max(...cpus),
      mode: 'runtime',
      nondeterministic: true
    }
  }
  return stubResourceMetrics()
}
