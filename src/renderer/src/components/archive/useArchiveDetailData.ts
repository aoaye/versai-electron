/**
 * Load review-shaped domain data for a selected archived service (VRS-271).
 *
 * Delegates to the shared `loadServiceReviewRunData` loader while keeping its
 * state local to the Archive detail pane so opening a hit here never races or
 * overwrites the Service Review workspace's own selection. It NEVER writes to
 * any presentation, output, slide, service-flow, or live store.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import type { VersaiSpeakerReviewBundle } from '../../../../shared/ipc/versaiApi'
import {
  loadServiceReviewRunData,
  type ServiceReviewRunData
} from '../../stores/loadServiceReviewRunData'

export interface ArchiveDetailData extends ServiceReviewRunData {
  /** Read-only speaker bundle for Archive detail (VRS-278). `null` when no diarization exists. */
  speakerBundle: VersaiSpeakerReviewBundle | null
}

interface State {
  data: ArchiveDetailData | null
  loading: boolean
  error: string | null
  loadedRunId: string | null
  requestSeq: number
}

type Action =
  | { type: 'start'; runId: string; seq: number }
  | { type: 'success'; runId: string; seq: number; data: ArchiveDetailData }
  | { type: 'error'; runId: string; seq: number; error: string }
  | { type: 'reset' }

const initial: State = { data: null, loading: false, error: null, loadedRunId: null, requestSeq: 0 }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'start':
      return {
        data: state.loadedRunId === action.runId ? state.data : null,
        loading: true,
        error: null,
        loadedRunId: action.runId,
        requestSeq: action.seq
      }
    case 'success':
      if (state.loadedRunId !== action.runId || state.requestSeq !== action.seq) return state
      return {
        data: action.data,
        loading: false,
        error: null,
        loadedRunId: action.runId,
        requestSeq: action.seq
      }
    case 'error':
      if (state.loadedRunId !== action.runId || state.requestSeq !== action.seq) return state
      return {
        data: null,
        loading: false,
        error: action.error,
        loadedRunId: action.runId,
        requestSeq: action.seq
      }
    case 'reset':
      return initial
    default:
      return state
  }
}

export interface UseArchiveDetailData {
  data: ArchiveDetailData | null
  loading: boolean
  error: string | null
  reload: () => void
}

export function useArchiveDetailData(runId: string | null): UseArchiveDetailData {
  const [state, dispatch] = useReducer(reducer, initial)
  const seqRef = useRef(0)

  const load = useCallback(async (targetRunId: string) => {
    const seq = ++seqRef.current
    dispatch({ type: 'start', runId: targetRunId, seq })
    try {
      const data = await loadServiceReviewRunData(targetRunId, { includeSpeakerBundle: true })
      dispatch({ type: 'success', runId: targetRunId, seq, data })
    } catch (err) {
      dispatch({
        type: 'error',
        runId: targetRunId,
        seq,
        error: err instanceof Error ? err.message : 'Failed to load archive detail'
      })
    }
  }, [])

  useEffect(() => {
    if (runId) void load(runId)
    else {
      seqRef.current += 1
      dispatch({ type: 'reset' })
    }
  }, [runId, load])

  const reload = useCallback(() => {
    if (runId) void load(runId)
  }, [runId, load])

  return useMemo(
    () => ({
      data: state.loadedRunId === runId ? state.data : null,
      loading: state.loading,
      error: state.loadedRunId === runId ? state.error : null,
      reload
    }),
    [state.loadedRunId, runId, state.data, state.loading, state.error, reload]
  )
}
