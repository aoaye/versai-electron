/**
 * Load review-shaped domain data for a selected archived service (VRS-271).
 *
 * This mirrors the read paths used by `useServiceReviewStore.loadRun` but keeps
 * its state local to the Archive detail pane so opening a hit here never races
 * or overwrites the Service Review workspace's own selection. It NEVER writes
 * to any presentation, output, slide, service-flow, or live store.
 */

import { useCallback, useEffect, useMemo, useReducer } from 'react'
import type { ServiceTimelineSegment } from '../../../../shared/serviceUnderstanding/timeline/types'
import type { AlignmentPair } from '../../../../shared/serviceUnderstanding/planActual/types'
import type { TopicOccurrence } from '../../../../shared/serviceUnderstanding/topic/types'
import type { FactOccurrence } from '../../../../shared/serviceUnderstanding/facts/types'
import type { NoteVersion } from '../../../../shared/serviceUnderstanding/notes/types'
import type { TranscriptSegment, TranscriptSession } from '../../../../shared/serviceTranscript'
import type { VersaiSpeakerReviewBundle } from '../../../../shared/ipc/versaiApi'

const BOUNDED_PAGE = 200

export interface ArchiveDetailData {
  timelineSegments: ServiceTimelineSegment[]
  alignmentPairs: AlignmentPair[]
  topicOccurrences: TopicOccurrence[]
  factOccurrences: FactOccurrence[]
  noteCurrent: NoteVersion | null
  noteAccepted: NoteVersion | null
  transcriptSession: TranscriptSession | null
  transcriptSegments: TranscriptSegment[]
  /** Read-only speaker bundle for Archive detail (VRS-278). `null` when no diarization exists. */
  speakerBundle: VersaiSpeakerReviewBundle | null
}

interface State {
  data: ArchiveDetailData | null
  loading: boolean
  error: string | null
  loadedRunId: string | null
}

type Action =
  | { type: 'start'; runId: string }
  | { type: 'success'; runId: string; data: ArchiveDetailData }
  | { type: 'error'; runId: string; error: string }
  | { type: 'reset' }

const initial: State = { data: null, loading: false, error: null, loadedRunId: null }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'start':
      return { data: null, loading: true, error: null, loadedRunId: action.runId }
    case 'success':
      if (state.loadedRunId !== action.runId) return state
      return {
        data: action.data,
        loading: false,
        error: null,
        loadedRunId: action.runId
      }
    case 'error':
      if (state.loadedRunId !== action.runId) return state
      return { data: null, loading: false, error: action.error, loadedRunId: action.runId }
    case 'reset':
      return initial
    default:
      return state
  }
}

async function listAllBounded<T>(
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

function sequenceCursor<T extends { sequence?: number }>(item: T, loadedCount: number): number {
  return typeof item.sequence === 'number' ? item.sequence : loadedCount
}

export interface UseArchiveDetailData {
  data: ArchiveDetailData | null
  loading: boolean
  error: string | null
  reload: () => void
}

export function useArchiveDetailData(runId: string | null): UseArchiveDetailData {
  const [state, dispatch] = useReducer(reducer, initial)

  const load = useCallback(async (targetRunId: string) => {
    dispatch({ type: 'start', runId: targetRunId })
    try {
      const timelineApi = window.api?.serviceTimeline
      const alignmentApi = window.api?.servicePlanAlignment
      const topicApi = window.api?.serviceTopicDetection
      const factsApi = window.api?.serviceFacts
      const notesApi = window.api?.serviceNotes
      const transcriptApi = window.api?.serviceTranscript

      const [timelineRes, noteCurrentRes, noteAcceptedRes, transcriptSessionRes] =
        await Promise.all([
          timelineApi?.getCurrent(targetRunId),
          notesApi?.getCurrent(targetRunId),
          notesApi?.getAccepted(targetRunId),
          transcriptApi?.getSessionForRun(targetRunId)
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
      const alignmentRes = await alignmentApi?.getCurrent(targetRunId)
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
      const topicRes = await topicApi?.getCurrent(targetRunId)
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
      const factsRes = await factsApi?.getCurrent(targetRunId)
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
        transcriptSessionRes?.success && transcriptSessionRes.data
          ? transcriptSessionRes.data
          : null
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

      // Speaker bundle (VRS-278) — read-only for Archive detail so Archive can
      // mount the Speakers panel without racing the Service Review store.
      let speakerBundle: VersaiSpeakerReviewBundle | null = null
      const identityApi = window.api?.speakerIdentity
      if (identityApi) {
        try {
          const bundleRes = await identityApi.getReviewBundle(targetRunId)
          if (bundleRes?.success && bundleRes.data) speakerBundle = bundleRes.data
        } catch {
          speakerBundle = null
        }
      }

      dispatch({
        type: 'success',
        runId: targetRunId,
        data: {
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
      })
    } catch (err) {
      dispatch({
        type: 'error',
        runId: targetRunId,
        error: err instanceof Error ? err.message : 'Failed to load archive detail'
      })
    }
  }, [])

  useEffect(() => {
    if (runId) void load(runId)
    else dispatch({ type: 'reset' })
  }, [runId, load])

  const reload = useCallback(() => {
    if (runId) void load(runId)
  }, [runId, load])

  return useMemo(
    () => ({ data: state.data, loading: state.loading, error: state.error, reload }),
    [state.data, state.loading, state.error, reload]
  )
}
