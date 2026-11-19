/**
 * Shared read-only loader for Service Review and Archive Service Detail (CLN-14).
 * Purely reads review IPC channels; never writes to any Live, Preview, slide, or
 * presentation store.
 */

import type { ServiceTimelineSegment } from '../../../shared/serviceUnderstanding/timeline/types'
import type { AlignmentPair } from '../../../shared/serviceUnderstanding/planActual/types'
import type { TopicOccurrence } from '../../../shared/serviceUnderstanding/topic/types'
import type { FactOccurrence } from '../../../shared/serviceUnderstanding/facts/types'
import type { NoteVersion } from '../../../shared/serviceUnderstanding/notes/types'
import type { TranscriptSegment, TranscriptSession } from '../../../shared/serviceTranscript'
import type { VersaiSpeakerReviewBundle } from '../../../shared/ipc/versaiApi'

export const BOUNDED_PAGE = 200

export async function listAllBounded<T>(
  fetchPage: (afterSequence?: number) => Promise<T[]>,
  getCursor: (item: T, loadedCount: number) => number | undefined
): Promise<T[]> {
  const out: T[] = []
  let after: number | undefined
  for (let guard = 0; guard < 50; guard += 1) {
    const page = await fetchPage(after)
    if (page.length === 0) break
    out.push(...page)
    if (page.length < BOUNDED_PAGE) break
    const cursor = getCursor(page[page.length - 1]!, out.length)
    if (cursor === undefined) break
    after = cursor
  }
  return out
}

export function sequenceCursor<T extends { sequence?: number }>(
  item: T,
  loadedCount: number
): number {
  return typeof item.sequence === 'number' ? item.sequence : loadedCount
}

export interface ServiceReviewRunData {
  timelineSegments: ServiceTimelineSegment[]
  alignmentPairs: AlignmentPair[]
  topicOccurrences: TopicOccurrence[]
  factOccurrences: FactOccurrence[]
  noteCurrent: NoteVersion | null
  noteAccepted: NoteVersion | null
  transcriptSession: TranscriptSession | null
  transcriptSegments: TranscriptSegment[]
}

export interface LoadServiceReviewRunDataOptions {
  includeSpeakerBundle?: boolean
}

export async function loadServiceReviewRunData(
  runId: string,
  options?: LoadServiceReviewRunDataOptions
): Promise<ServiceReviewRunData & { speakerBundle: VersaiSpeakerReviewBundle | null }> {
  const timelineApi = window.api?.serviceTimeline
  const alignmentApi = window.api?.servicePlanAlignment
  const topicApi = window.api?.serviceTopicDetection
  const factsApi = window.api?.serviceFacts
  const notesApi = window.api?.serviceNotes
  const transcriptApi = window.api?.serviceTranscript

  const [timelineRes, noteCurrentRes, noteAcceptedRes, transcriptSessionRes] = await Promise.all([
    timelineApi?.getCurrent(runId),
    notesApi?.getCurrent(runId),
    notesApi?.getAccepted(runId),
    transcriptApi?.getSessionForRun(runId)
  ])

  let timelineSegments: ServiceTimelineSegment[] = []
  if (timelineRes?.success && timelineRes.data) {
    timelineSegments = await listAllBounded(
      async (afterSequence) => {
        const res = await timelineApi!.listSegments(timelineRes.data!.id, {
          afterSequence,
          limit: BOUNDED_PAGE
        })
        return res.success && res.data ? res.data : []
      },
      (_item, loadedCount) => loadedCount
    )
  }

  let alignmentPairs: AlignmentPair[] = []
  const alignmentRes = await alignmentApi?.getCurrent(runId)
  if (alignmentRes?.success && alignmentRes.data) {
    alignmentPairs = await listAllBounded(async (afterSequence) => {
      const res = await alignmentApi!.listPairs(alignmentRes.data!.id, {
        afterSequence,
        limit: BOUNDED_PAGE
      })
      return res.success && res.data ? res.data : []
    }, sequenceCursor)
  }

  let topicOccurrences: TopicOccurrence[] = []
  const topicRes = await topicApi?.getCurrent(runId)
  if (topicRes?.success && topicRes.data) {
    topicOccurrences = await listAllBounded(async (afterSequence) => {
      const res = await topicApi!.listOccurrences(topicRes.data!.id, {
        afterSequence,
        limit: BOUNDED_PAGE
      })
      return res.success && res.data ? res.data : []
    }, sequenceCursor)
  }

  let factOccurrences: FactOccurrence[] = []
  const factsRes = await factsApi?.getCurrent(runId)
  if (factsRes?.success && factsRes.data) {
    factOccurrences = await listAllBounded(async (afterSequence) => {
      const res = await factsApi!.listOccurrences(factsRes.data!.id, {
        afterSequence,
        limit: BOUNDED_PAGE
      })
      return res.success && res.data ? res.data : []
    }, sequenceCursor)
  }

  const transcriptSession =
    transcriptSessionRes?.success && transcriptSessionRes.data ? transcriptSessionRes.data : null
  let transcriptSegments: TranscriptSegment[] = []
  if (transcriptSession && transcriptApi) {
    transcriptSegments = await listAllBounded(async (afterSequence) => {
      const res = await transcriptApi.listSegments(transcriptSession.id, {
        afterSequence,
        limit: BOUNDED_PAGE
      })
      return res.success && res.data ? res.data : []
    }, sequenceCursor)
  }

  let speakerBundle: VersaiSpeakerReviewBundle | null = null
  if (options?.includeSpeakerBundle) {
    const identityApi = window.api?.speakerIdentity
    if (identityApi) {
      try {
        const bundleRes = await identityApi.getReviewBundle(runId)
        if (bundleRes?.success && bundleRes.data) {
          speakerBundle = bundleRes.data
        }
      } catch {
        speakerBundle = null
      }
    }
  }

  return {
    timelineSegments,
    alignmentPairs,
    topicOccurrences,
    factOccurrences,
    noteCurrent: noteCurrentRes?.success ? (noteCurrentRes.data ?? null) : null,
    noteAccepted: noteAcceptedRes?.success ? (noteAcceptedRes.data ?? null) : null,
    transcriptSession,
    transcriptSegments,
    speakerBundle
  }
}
