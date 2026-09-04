/**
 * Bounded archive ingest job host (VRS-269).
 * Idempotent drain, checkpoint/resume, live yield, low-disk fail-closed.
 */

import {
  activateArchiveGeneration,
  buildArchiveGeneration,
  cancelArchiveIngestJob,
  enqueueArchiveIngestJob,
  getArchivedService,
  getArchiveIngestJob,
  listArchiveIngestJobs,
  reconcileArchiveIndexOrphans,
  updateArchiveIngestJob,
  upsertArchivedService,
  ArchiveIngestError,
  type BuildArchiveGenerationOptions
} from '../../db/repositories/serviceArchiveRepository'
import type { ArchivedService } from '../../shared/serviceArchive'
import {
  emptyIngestCheckpoint,
  type ArchiveIngestJobRecord,
  type ArchiveSourceDocument,
  type ArchiveSourceKey
} from '../../shared/serviceArchive/ingestTypes'
import { hashArchiveText } from '../../shared/serviceArchive/chunker'
import { assertArchiveDiskSpace, ArchiveLowDiskError } from './diskGuard'
import { shouldYieldArchiveIngest } from './liveWorkload'

const controllersByJob = new Map<string, AbortController>()
let drainChain: Promise<void> = Promise.resolve()
let draining = false
let autoDrain = true

/** Document loader injectable for tests / host wiring. */
type DocumentLoader = (
  serviceRunId: string,
  sourceKey: ArchiveSourceKey
) => Promise<ArchiveSourceDocument[]>

let documentLoader: DocumentLoader = async () => []

export function setArchiveDocumentLoader(loader: DocumentLoader): void {
  documentLoader = loader
}

export function setArchiveAutoDrain(enabled: boolean): void {
  autoDrain = enabled
}

function beginJobController(jobId: string): AbortController {
  const previous = controllersByJob.get(jobId)
  previous?.abort()
  const controller = new AbortController()
  controllersByJob.set(jobId, controller)
  return controller
}

function clearJobController(jobId: string, controller: AbortController): void {
  if (controllersByJob.get(jobId) === controller) {
    controllersByJob.delete(jobId)
  }
}

export function enqueueArchiveIngest(input: {
  serviceRunId: string
  sourceKey: ArchiveSourceKey
  sourceHash?: string
  documents?: readonly ArchiveSourceDocument[]
  deletionGeneration?: number
}): ArchiveIngestJobRecord {
  const archive = getArchivedService(input.serviceRunId)
  const deletionGeneration = input.deletionGeneration ?? archive?.deletionGeneration ?? 0
  const sourceHash =
    input.sourceHash ??
    (input.documents
      ? hashArchiveText(input.documents.map((d) => `${d.sourceRecordId}:${d.sourceHash}`).join('|'))
      : hashArchiveText(`${input.serviceRunId}:${input.sourceKey}:${deletionGeneration}`))

  const job = enqueueArchiveIngestJob({
    serviceRunId: input.serviceRunId,
    sourceKey: input.sourceKey,
    deletionGeneration,
    sourceHash
  })

  if (autoDrain) {
    scheduleArchiveIngestDrain()
  }
  return job
}

export function projectArchivedService(archive: ArchivedService): ArchivedService {
  return upsertArchivedService(archive)
}

export function cancelArchiveIngest(jobId: string): ArchiveIngestJobRecord | null {
  const controller = controllersByJob.get(jobId)
  controller?.abort()
  controllersByJob.delete(jobId)
  return cancelArchiveIngestJob(jobId)
}

export function getArchiveIngestStatus(jobId: string): ArchiveIngestJobRecord | null {
  return getArchiveIngestJob(jobId)
}

export function reconcileArchiveIngest(): ReturnType<typeof reconcileArchiveIndexOrphans> {
  const result = reconcileArchiveIndexOrphans()
  if (autoDrain) {
    scheduleArchiveIngestDrain()
  }
  return result
}

export function scheduleArchiveIngestDrain(): void {
  drainChain = drainChain
    .then(async () => {
      try {
        await drainArchiveIngestQueue()
      } catch {
        // Never block Live / callers.
      }
    })
    .catch(() => undefined)
}

export async function flushArchiveIngest(): Promise<void> {
  await drainChain
}

export async function drainArchiveIngestQueue(): Promise<void> {
  if (draining) return
  draining = true
  try {
    for (;;) {
      if (shouldYieldArchiveIngest()) {
        // Pause running-capable work; leave pending jobs for later resume.
        const running = listArchiveIngestJobs({ status: 'running' })
        for (const job of running) {
          updateArchiveIngestJob(job.id, {
            status: 'paused',
            checkpoint: { ...job.checkpoint, lastError: 'yield_live' }
          })
        }
        return
      }

      const next =
        listArchiveIngestJobs({ status: 'paused' })[0] ??
        listArchiveIngestJobs({ status: 'pending' })[0]
      if (!next) return

      await processArchiveIngestJob(next.id)
    }
  } finally {
    draining = false
  }
}

export async function processArchiveIngestJob(
  jobId: string,
  options?: Partial<BuildArchiveGenerationOptions> & {
    documents?: readonly ArchiveSourceDocument[]
  }
): Promise<ArchiveIngestJobRecord> {
  const job = getArchiveIngestJob(jobId)
  if (!job) {
    throw new ArchiveIngestError('JOB_MISSING', `Ingest job ${jobId} not found`)
  }
  if (job.status === 'completed' || job.status === 'cancelled') {
    return job
  }

  if (shouldYieldArchiveIngest()) {
    return updateArchiveIngestJob(jobId, {
      status: 'paused',
      checkpoint: { ...job.checkpoint, lastError: 'yield_live' }
    })
  }

  try {
    await assertArchiveDiskSpace()
  } catch (err) {
    if (err instanceof ArchiveLowDiskError) {
      // Fail closed: do not activate a partial generation.
      return updateArchiveIngestJob(jobId, {
        status: 'failed',
        errorMessage: err.message,
        completedAt: new Date(),
        checkpoint: { ...job.checkpoint, lastError: err.code }
      })
    }
    throw err
  }

  const controller = beginJobController(jobId)
  updateArchiveIngestJob(jobId, {
    status: 'running',
    startedAt: job.startedAt ? new Date(job.startedAt) : new Date(),
    checkpoint: { ...job.checkpoint, phase: 'chunk', lastError: null }
  })

  try {
    const documents = options?.documents ?? (await documentLoader(job.serviceRunId, job.sourceKey))

    const built = await buildArchiveGeneration({
      serviceRunId: job.serviceRunId,
      sourceKey: job.sourceKey,
      deletionGeneration: job.deletionGeneration,
      documents,
      surface: options?.surface ?? 'archive_workspace',
      modelId: options?.modelId,
      signal: controller.signal,
      skipExactMatrix: options?.skipExactMatrix
    })

    if (controller.signal.aborted) {
      return updateArchiveIngestJob(jobId, {
        status: 'cancelled',
        completedAt: new Date(),
        generationId: built.skippedUnchanged ? built.generation.id : built.generation.id,
        checkpoint: {
          phase: 'chunk',
          processedSourceRecordIds: documents.map((d) => d.sourceRecordId),
          chunkCount: built.chunksWritten,
          lastError: 'cancelled'
        }
      })
    }

    updateArchiveIngestJob(jobId, {
      checkpoint: {
        phase: 'activate',
        processedSourceRecordIds: documents.map((d) => d.sourceRecordId),
        chunkCount: built.chunksWritten + built.copiedUnaffected,
        lastError: null
      },
      generationId: built.generation.id
    })

    if (!built.skippedUnchanged) {
      // Low-disk re-check before activation — never expose partial ready as active if disk failed mid-build.
      await assertArchiveDiskSpace()
      activateArchiveGeneration(built.generation.id)
    }

    return updateArchiveIngestJob(jobId, {
      status: 'completed',
      completedAt: new Date(),
      generationId: built.generation.id,
      checkpoint: {
        phase: 'done',
        processedSourceRecordIds: documents.map((d) => d.sourceRecordId),
        chunkCount: built.chunksWritten + built.copiedUnaffected,
        lastError: null
      }
    })
  } catch (err) {
    if (
      controller.signal.aborted ||
      (err instanceof ArchiveIngestError && err.code === 'CANCELLED')
    ) {
      return updateArchiveIngestJob(jobId, {
        status: 'cancelled',
        completedAt: new Date(),
        checkpoint: {
          ...emptyIngestCheckpoint(),
          ...getArchiveIngestJob(jobId)?.checkpoint,
          lastError: 'cancelled'
        }
      })
    }
    if (err instanceof ArchiveLowDiskError) {
      return updateArchiveIngestJob(jobId, {
        status: 'failed',
        errorMessage: err.message,
        completedAt: new Date(),
        checkpoint: {
          ...emptyIngestCheckpoint(),
          lastError: err.code
        }
      })
    }
    const message = err instanceof Error ? err.message : String(err)
    return updateArchiveIngestJob(jobId, {
      status: 'failed',
      errorMessage: message,
      completedAt: new Date(),
      checkpoint: {
        ...emptyIngestCheckpoint(),
        lastError: message
      }
    })
  } finally {
    clearJobController(jobId, controller)
  }
}

export function resetArchiveIngestHostForTests(): void {
  for (const controller of controllersByJob.values()) {
    controller.abort()
  }
  controllersByJob.clear()
  drainChain = Promise.resolve()
  draining = false
  autoDrain = true
  documentLoader = async () => []
}
