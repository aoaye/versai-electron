import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { getDb } from '../../db/db'
import { serviceRuns } from '../../db/schema'
import { getOpenRun } from '../../db/repositories/serviceEventRepository'
import {
  getSessionForRun,
  listSegments,
  saveTranscriptCleanup
} from '../../db/repositories/transcriptRepository'
import { getTranscriptionHost } from '../transcription/transcriptionHost'
import { isRecordingTranscriptionActive } from '../transcription/serviceRecordingTranscriber'
import {
  createArchiveCleanupHost,
  getStructuredGenerationEngine,
  getStructuredGenerationModelManager
} from './driver'
import type { StructuredGenerationHost } from './host'
import { CLEANUP_MODEL_ID, getStructuredGenerationModelManifest } from './modelManifest'
import { createStructuredGenerationRuntime } from './runtime/createRuntime'
import { cleanupSegment, preserveDelta } from './cleanupChunks'
import { beginCleanup, finishCleanup } from './cleanupJob'

function checkSource(runId: string): void {
  const run = getDb()
    .select({ status: serviceRuns.status })
    .from(serviceRuns)
    .where(eq(serviceRuns.id, runId))
    .get()
  if (run?.status !== 'ENDED') throw Error('Finish the service before cleaning up its transcript.')
}

export async function cleanUpTranscript(
  runId: string,
  sessionId: string,
  progress: (done: number, total: number) => void
): Promise<{ chunks: number; rejected: number; changed: number }> {
  const controller = beginCleanup(sessionId)
  const { signal } = controller
  let off: (() => void) | undefined
  let host: StructuredGenerationHost | undefined
  const stop = (): void => {
    void host?.unload()
  }
  const check = (): void => {
    if (signal.aborted) throw Error('Transcript cleanup stopped. No changes were saved.')
    const { phase } = getTranscriptionHost().getStatus()
    if (phase === 'running' || phase === 'loading' || isRecordingTranscriptionActive())
      throw Error('Finish transcription before cleaning up a transcript.')
  }
  try {
    off = getTranscriptionHost().onStatus(({ phase }) => {
      if (phase === 'running' || phase === 'loading') controller.abort()
    })
    check()
    if ((await getOpenRun())?.status === 'ACTIVE')
      throw Error('Finish the live service before cleaning up a transcript.')
    checkSource(runId)
    const session = await getSessionForRun(runId)
    if (
      session?.id !== sessionId ||
      session.retentionMode !== 'SAVE_LOCAL' ||
      session.status !== 'CLOSED'
    )
      throw Error('Choose a finished, locally saved transcript.')
    const rows = await listSegments(sessionId)
    const obsolete = new Set(rows.map((s) => s.supersedesSegmentId))
    const segments = rows.filter((s) => !obsolete.has(s.id))
    if (!segments.length) throw Error('No transcript to clean up.')
    progress(0, segments.length)
    const manager = await getStructuredGenerationModelManager()
    const path = await manager.verifiedCleanupPath()
    check()
    const engine = await getStructuredGenerationEngine()
    const governor = engine.getGovernor()
    const id = randomUUID()
    governor.registerRunController(id, controller)
    try {
      return await governor.schedule(
        id,
        'background',
        async () => {
          check()
          const worker = createArchiveCleanupHost()
          host = worker
          signal.addEventListener('abort', stop, { once: true })
          const runtime = createStructuredGenerationRuntime(
            getStructuredGenerationModelManifest(CLEANUP_MODEL_ID)!,
            { modelPath: path }
          )
          await worker.ensureLoaded(CLEANUP_MODEL_ID, runtime.id, runtime, path)
          const changes: { id: string; original: string; cleaned: string }[] = []
          let rejected = 0,
            chunks = 0,
            changed = 0
          for (const [index, segment] of segments.entries()) {
            check()
            const result = preserveDelta(segment.text, segments[index + 1]?.text)
              ? { text: segment.text, chunks: 1, rejected: 1 }
              : await cleanupSegment(segment.text, async (user) => {
                  check()
                  return worker.generate({
                    runId: randomUUID(),
                    taskId: 'transcript-display-polish',
                    input: null,
                    prompt: { system: '', user },
                    timeoutMs: 60000,
                    maxOutputTokens: 512,
                    signal
                  })
                })
            changes.push({ id: segment.id, original: segment.text, cleaned: result.text })
            rejected += result.rejected
            chunks += result.chunks
            if (result.text !== segment.text) changed++
            progress(changes.length, segments.length)
          }
          check()
          checkSource(runId)
          saveTranscriptCleanup(runId, sessionId, changes)
          return { rejected, chunks, changed }
        },
        signal
      )
    } finally {
      governor.clearRunController(id)
    }
  } catch (error) {
    if (signal.aborted) throw Error('Transcript cleanup stopped. No changes were saved.')
    throw error
  } finally {
    off?.()
    signal.removeEventListener('abort', stop)
    finishCleanup(controller)
    await host?.unload()
  }
}
