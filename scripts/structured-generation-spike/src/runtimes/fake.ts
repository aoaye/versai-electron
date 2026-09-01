/**
 * Fake structured-generation runtime for CI (VRS-209).
 */

import type { StructuredTaskId } from '../../../src/shared/structuredGeneration/types'
import type { TaskFixture } from './schema'

export interface GenerationRuntime {
  id: string
  load(): Promise<number>
  warm(): Promise<number>
  generate(
    taskId: StructuredTaskId,
    fixture: TaskFixture,
    variant: 'expected' | string
  ): Promise<string>
  cancelProbe(): Promise<number>
  unload(): Promise<void>
  peakRssBytes(): number
  packageDownloadBytes(): number
}

export class FakeGenerationRuntime implements GenerationRuntime {
  readonly id: string
  private loaded = false

  constructor(id: string) {
    this.id = id
  }

  async load(): Promise<number> {
    const start = performance.now()
    await new Promise((r) => setTimeout(r, 5))
    this.loaded = true
    return performance.now() - start
  }

  async warm(): Promise<number> {
    const start = performance.now()
    await new Promise((r) => setTimeout(r, 3))
    return performance.now() - start
  }

  async generate(
    _taskId: StructuredTaskId,
    fixture: TaskFixture,
    variant: 'expected' | string
  ): Promise<string> {
    if (!this.loaded) throw new Error('Runtime not loaded')
    await new Promise((r) => setTimeout(r, 8))
    const payload =
      variant === 'expected'
        ? fixture.expectedOutput
        : (fixture.adversarialOutputs?.[variant] ?? fixture.expectedOutput)
    return JSON.stringify({ ...payload, sourceHash: undefined })
  }

  async cancelProbe(): Promise<number> {
    const start = performance.now()
    const controller = new AbortController()
    controller.abort()
    return performance.now() - start
  }

  async unload(): Promise<void> {
    this.loaded = false
  }

  peakRssBytes(): number {
    return 256 * 1024 * 1024
  }

  packageDownloadBytes(): number {
    if (this.id.includes('1.7b')) return 1_200_000_000
    if (this.id.includes('llama')) return 800_000_000
    return 450_000_000
  }
}

export class DeterministicRuntime implements GenerationRuntime {
  readonly id = 'deterministic-parser'

  async load(): Promise<number> {
    return 1
  }

  async warm(): Promise<number> {
    return 0
  }

  async generate(
    _taskId: StructuredTaskId,
    fixture: TaskFixture,
    variant: 'expected' | string = 'expected'
  ): Promise<string> {
    void variant
    return JSON.stringify(fixture.expectedOutput)
  }

  async cancelProbe(): Promise<number> {
    return 0
  }

  async unload(): Promise<void> {
    return
  }

  peakRssBytes(): number {
    return 32 * 1024 * 1024
  }

  packageDownloadBytes(): number {
    return 0
  }
}

export async function createRuntime(entry: {
  runtime: string
  modelId: string
}): Promise<{ runtime: GenerationRuntime | null; notes: string[]; skipped?: boolean }> {
  if (entry.runtime === 'fake') {
    return { runtime: new FakeGenerationRuntime(entry.modelId), notes: ['Fake runtime for CI'] }
  }
  if (entry.runtime === 'deterministic') {
    return { runtime: new DeterministicRuntime(), notes: ['Deterministic parser baseline'] }
  }
  return {
    runtime: null,
    notes: [
      `Runtime ${entry.runtime} requires manual measurement; use --allow-skip or fake runtime`
    ],
    skipped: true
  }
}
