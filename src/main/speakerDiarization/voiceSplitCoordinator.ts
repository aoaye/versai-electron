import type { VoiceSplitWorkerInput } from './utilityProtocol'
import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import type { VoiceSplitRequest, VoiceSplitPreview } from '../../shared/ipc/versaiApi'
import type { ServiceRecordingMetadata } from '../../shared/serviceRecording'
import { mappingsForRecording, resolveAudioSeekSeconds } from '../../shared/serviceClockMapping'
import {
  getVoiceSplitSnapshot,
  applyVoiceSplitSnapshot,
  type VoiceSplitSnapshot
} from '../../db/repositories/diarizationRepository'
import * as clockMappingRepository from '../../db/repositories/clockMappingRepository'
import { getAppSettings } from '../store'
import { getRecordingsDir } from '../recording/recordingService'
import { shouldYieldArchiveIngest } from '../serviceArchive/liveWorkload'
import { resolveVerifiedSpeakerPack } from './speakerPack'
import { hasClusterCentroidFile } from './clusterCentroidStore'
import { LiveSplitInterrupted, runVoiceSplitWorker } from './sherpaSpeakerDiarizationAdapter'
import type { WorshipTimeSpan } from './worshipSpanGuard'

class ReviewError extends Error {}
const changed = 'Speaker evidence changed or is protected. Refresh the service and try again.'
const expired = 'This preview has expired. Preview the split again.'
interface Job {
  request: VoiceSplitRequest
  controller: AbortController
  timer: NodeJS.Timeout
  authorized: () => boolean
  plan?: { previewId: string; stamp: string; moveIds: string[] }
}

function safeError(error: unknown): Error {
  if (error instanceof LiveSplitInterrupted)
    return new ReviewError(
      'Voice comparison stopped for live operation. Try again after the service.'
    )
  return error instanceof ReviewError
    ? error
    : new Error(
        'Could not verify the saved audio and speaker analysis. Refresh the service and try again.'
      )
}

export class VoiceSplitCoordinator {
  private active?: Job
  constructor(
    private recording: (id: string) => ServiceRecordingMetadata | null,
    private worship: (id: string) => Promise<WorshipTimeSpan[]>
  ) {}

  invalidate(serviceRunId?: string): boolean {
    const job = this.active
    if (!job || (serviceRunId && job.request.serviceRunId !== serviceRunId)) return false
    this.active = undefined
    clearTimeout(job.timer)
    job.controller.abort()
    return true
  }

  cancel(requestId: string): boolean {
    return this.active?.request.requestId === requestId && this.invalidate()
  }

  private check(job: Job): void {
    if (this.active !== job || !job.authorized()) throw new ReviewError(expired)
    if (getAppSettings().speakerDetectionEnabled !== true)
      throw new ReviewError('Enable speaker detection to preview a split.')
    if (shouldYieldArchiveIngest())
      throw new ReviewError('Try again when live operation has ended.')
  }

  private async evidence(job: Job): Promise<{
    snapshot: VoiceSplitSnapshot
    stamp: string
    audio: Omit<VoiceSplitWorkerInput, 'modelPaths'>
  }> {
    this.check(job)
    const { serviceRunId, diarizationRunId } = job.request
    const [spans, mappings] = await Promise.all([
      this.worship(serviceRunId),
      clockMappingRepository.listByRun(serviceRunId)
    ])
    this.check(job)
    let snapshot: VoiceSplitSnapshot
    try {
      snapshot = getVoiceSplitSnapshot(job.request)
    } catch {
      throw new ReviewError(changed)
    }
    if (hasClusterCentroidFile(diarizationRunId))
      throw new ReviewError('This analysis has saved voice profiles. Use a manual correction.')
    const meta = this.recording(serviceRunId)
    if (!meta || meta.recordingId !== snapshot.recordingId)
      throw new ReviewError('The original saved recording is required.')
    const recordingsDir = getRecordingsDir()
    const { fileName, sampleRate, serviceTimeOriginUs, sampleCount } = meta
    const stat = lstatSync(join(recordingsDir, fileName))
    if (!stat.isFile()) throw new ReviewError(changed)
    const clockMappingSegments = mappingsForRecording(mappings, meta)
    const seek = (targetServiceUs: number): number | null =>
      resolveAudioSeekSeconds({
        targetServiceUs,
        sampleRate,
        serviceTimeOriginUs,
        clockMappingSegments
      })
    const turns = snapshot.turns.flatMap(({ id, startServiceUs, endServiceUs }) => {
      if (
        startServiceUs < serviceTimeOriginUs ||
        spans.some((s) => s.startServiceUs < endServiceUs && startServiceUs < s.endServiceUs)
      )
        return []
      const startSeconds = seek(startServiceUs)
      const endSeconds = seek(endServiceUs)
      if (
        startSeconds == null ||
        endSeconds == null ||
        endSeconds > sampleCount / sampleRate ||
        Math.round(endSeconds * sampleRate) - Math.round(startSeconds * sampleRate) <
          1.5 * sampleRate ||
        meta.discontinuities.some(
          (d) => d.atSample > startSeconds * sampleRate && d.atSample < endSeconds * sampleRate
        )
      )
        return []
      return [{ id, startSeconds, endSeconds }]
    })
    const stamp = JSON.stringify([
      snapshot,
      recordingsDir,
      meta,
      stat.dev,
      stat.ino,
      stat.size,
      stat.ctimeMs,
      stat.mtimeMs,
      spans,
      turns
    ])
    return { snapshot, stamp, audio: { recordingsDir, fileName, turns } }
  }

  async preview(request: VoiceSplitRequest, authorized: () => boolean): Promise<VoiceSplitPreview> {
    this.invalidate()
    const job: Job = {
      request,
      authorized,
      controller: new AbortController(),
      timer: setTimeout(() => this.cancel(request.requestId), 180000)
    }
    job.timer.unref()
    this.active = job
    try {
      const { snapshot, stamp, audio } = await this.evidence(job)
      if (audio.turns.length < 4 || audio.turns.length > 128)
        throw new ReviewError(
          'A split needs 4 to 128 clear speech segments of at least 1.5 seconds each.'
        )
      const modelPaths = await resolveVerifiedSpeakerPack(app.getPath('userData'))
      this.check(job)
      if (!modelPaths) throw new ReviewError('Install the speaker pack in Audio & recording.')
      const groups = await runVoiceSplitWorker({ ...audio, modelPaths }, job.controller.signal)
      this.check(job)
      const ids = new Set(audio.turns.map((t) => t.id))
      if (
        groups.length !== 2 ||
        groups.some((g) => g.length < 2 || g.some((id) => !ids.delete(id))) ||
        ids.size
      )
        throw new ReviewError(
          'Could not distinguish two consistent voices. Try a manual correction.'
        )
      if ((await this.evidence(job)).stamp !== stamp) throw new ReviewError(changed)
      this.check(job)
      const previewId = randomUUID()
      const turns = new Map(audio.turns.map((t) => [t.id, t]))
      const examples = groups.map((group) => {
        const longest = group
          .map((id) => turns.get(id)!)
          .reduce((a, b) =>
            a.endSeconds - a.startSeconds >= b.endSeconds - b.startSeconds ? a : b
          )
        return {
          count: group.length,
          startSeconds: longest.startSeconds,
          endSeconds: Math.min(longest.endSeconds, longest.startSeconds + 5)
        }
      })
      job.plan = { previewId, stamp, moveIds: groups[1]! }
      return {
        previewId,
        groups: examples,
        excludedCount: snapshot.excludedCount + snapshot.turns.length - audio.turns.length
      }
    } catch (error) {
      if (this.active === job) this.invalidate()
      throw safeError(error)
    }
  }

  async apply(previewId: string, authorized: () => boolean): Promise<boolean> {
    const job = this.active
    const plan = job?.plan
    if (!job || !plan || plan.previewId !== previewId) throw new ReviewError(expired)
    job.plan = undefined
    try {
      const current = await this.evidence(job)
      this.check(job)
      if (!authorized() || plan.stamp !== current.stamp) throw new ReviewError(changed)
      applyVoiceSplitSnapshot(current.snapshot, plan.moveIds)
      return true
    } catch (error) {
      throw safeError(error)
    } finally {
      if (this.active === job) this.invalidate()
    }
  }
}
