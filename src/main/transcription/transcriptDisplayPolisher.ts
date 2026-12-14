import type { StructuredGenerationModelSnapshot } from '../../shared/structuredGeneration/ipcTypes'
import { isSlmRuntimeInstalledAndActive } from '../../shared/structuredGeneration/modelCapabilities'
import {
  createTranscriptDisplayPolishInput,
  type TranscriptDisplayPolishProposal
} from '../../shared/structuredGeneration/tasks/transcriptDisplayPolish'
import type {
  InferencePriority,
  StructuredGenerationResult,
  StructuredTaskId
} from '../../shared/structuredGeneration/types'
import {
  isHighOrUltraPerformanceMode,
  normalizePerformanceMode,
  type SystemPerformanceMode
} from '../../shared/transcription'
import type { StabilizedTranscriptSnapshot } from '../../shared/transcriptStabilization'
import { validateDisplayPolishDiff } from '../../shared/transcription/transcriptPolishDiffGuard'
import { getAppSettings } from '../store'
import {
  listStructuredGenerationModels,
  runStructuredGenerationTask
} from '../structuredGeneration/driver'
import { getTranscriptStabilizer, type TranscriptStabilizer } from './transcriptStabilizer'

export interface TranscriptDisplayPolisherOptions {
  getPerformanceMode?: () => SystemPerformanceMode
  listModels?: () => Promise<StructuredGenerationModelSnapshot>
  runTask?: (
    taskId: StructuredTaskId,
    input: unknown,
    priority: InferencePriority
  ) => Promise<StructuredGenerationResult<unknown>>
  stabilizer?: TranscriptStabilizer
  onPolishedSnapshot?: (snapshot: StabilizedTranscriptSnapshot) => void
}

export function extractCommittedDelta(previousCommitted: string, committedText: string): string {
  const prev = previousCommitted.trim()
  const curr = committedText.trim()
  if (!curr) return ''
  if (!prev) return curr
  if (curr.startsWith(prev)) {
    return curr.slice(prev.length).trim()
  }
  const lowerPrev = prev.toLowerCase()
  const lowerCurr = curr.toLowerCase()
  if (lowerCurr.startsWith(lowerPrev)) {
    return curr.slice(prev.length).trim()
  }
  return ''
}

export class TranscriptDisplayPolisher {
  private readonly getPerformanceMode: () => SystemPerformanceMode
  private readonly listModels: () => Promise<StructuredGenerationModelSnapshot>
  private readonly runTask: (
    taskId: StructuredTaskId,
    input: unknown,
    priority: InferencePriority
  ) => Promise<StructuredGenerationResult<unknown>>
  private readonly getStabilizer: () => TranscriptStabilizer
  private onPolishedSnapshot?: (snapshot: StabilizedTranscriptSnapshot) => void

  constructor(options: TranscriptDisplayPolisherOptions = {}) {
    this.getPerformanceMode =
      options.getPerformanceMode ??
      (() => normalizePerformanceMode(getAppSettings().performanceMode, 'basic'))
    this.listModels = options.listModels ?? listStructuredGenerationModels
    this.runTask = options.runTask ?? runStructuredGenerationTask
    this.getStabilizer = () => options.stabilizer ?? getTranscriptStabilizer()
    this.onPolishedSnapshot = options.onPolishedSnapshot
  }

  setPolishedListener(cb: (snapshot: StabilizedTranscriptSnapshot) => void): void {
    this.onPolishedSnapshot = cb
  }

  async polishRevision(
    snapshot: StabilizedTranscriptSnapshot
  ): Promise<StabilizedTranscriptSnapshot | null> {
    if (!snapshot.revision) return null
    if (!isHighOrUltraPerformanceMode(normalizePerformanceMode(this.getPerformanceMode()))) {
      return null
    }

    const delta = extractCommittedDelta(
      snapshot.revision.previousCommitted,
      snapshot.revision.committedText
    )
    if (!delta || delta.split(/\s+/).filter(Boolean).length < 2) {
      return null
    }

    try {
      const models = await this.listModels()
      if (!isSlmRuntimeInstalledAndActive(models)) {
        return null
      }

      const input = createTranscriptDisplayPolishInput(delta)
      const result = (await this.runTask(
        'transcript-display-polish',
        input,
        'live-advisory'
      )) as StructuredGenerationResult<TranscriptDisplayPolishProposal>

      if (!result.ok || !result.output?.polishedText) {
        return null
      }

      const polishedText = result.output.polishedText.trim()
      if (!validateDisplayPolishDiff(delta, polishedText).ok) {
        return null
      }

      const updated = this.getStabilizer().applyDisplayPolish(
        delta,
        polishedText,
        snapshot.revision
      )
      if (updated) {
        this.onPolishedSnapshot?.(updated)
      }
      return updated
    } catch {
      return null
    }
  }
}

let singleton: TranscriptDisplayPolisher | null = null

export function getTranscriptDisplayPolisher(): TranscriptDisplayPolisher {
  if (!singleton) {
    singleton = new TranscriptDisplayPolisher()
  }
  return singleton
}

export function setTranscriptDisplayPolisherForTests(next: TranscriptDisplayPolisher | null): void {
  singleton = next
}
