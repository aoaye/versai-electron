import { useCallback, useMemo, useState } from 'react'
import type { SongEditorDocument } from '../../../shared/songModel'
import {
  buildSourceDocumentFromSongEditor,
  mergeAnomalyClassification,
  songEditorSourceFingerprint
} from '../../../shared/songModel'
import type {
  AnomalyReviewScanResult,
  SongAnomalyFinding,
  VersionSuggestionFinding
} from '../../../shared/songModel/anomalyReviewTypes'
import type { AnomalyClassificationProposal } from '../../../shared/structuredGeneration/tasks/anomalyClassification'
import { validateAnomalyClassificationProposal } from '../../../shared/structuredGeneration/tasks/anomalyClassification'
import type { SourceDocument } from '../../../shared/structuredGeneration/sourceSpans'

export type AnomalyReviewPhase = 'idle' | 'running' | 'review' | 'error' | 'clear'

export interface AnomalyReviewState {
  phase: AnomalyReviewPhase
  sourceDocument: SourceDocument | null
  sourceFingerprint: string | null
  scan: AnomalyReviewScanResult | null
  anomalies: SongAnomalyFinding[]
  versionSuggestions: VersionSuggestionFinding[]
  runErrors: string[]
  compareTarget: VersionSuggestionFinding | null
  isStale: boolean
}

const initialState: AnomalyReviewState = {
  phase: 'idle',
  sourceDocument: null,
  sourceFingerprint: null,
  scan: null,
  anomalies: [],
  versionSuggestions: [],
  runErrors: [],
  compareTarget: null,
  isStale: false
}

export function useAnomalyReview(document: SongEditorDocument): {
  state: AnomalyReviewState
  canScan: boolean
  runScan: () => Promise<void>
  dismissFinding: (findingKey: string) => Promise<void>
  markIntentional: (findingKey: string) => Promise<void>
  openComparison: (suggestion: VersionSuggestionFinding) => void
  closeComparison: () => void
  revert: () => void
} {
  const [state, setState] = useState<AnomalyReviewState>(initialState)
  const liveFingerprint = useMemo(() => songEditorSourceFingerprint(document), [document])
  const isStale =
    state.sourceFingerprint !== null &&
    state.sourceFingerprint !== liveFingerprint &&
    state.phase === 'review'

  const mergedState = useMemo(() => ({ ...state, isStale }), [state, isStale])
  const canScan =
    Boolean(document.songId) &&
    document.structure.lines.some((line) => line.displayText.trim().length > 0)

  const runScan = useCallback(async () => {
    if (!document.songId) {
      setState({
        ...initialState,
        phase: 'error',
        runErrors: ['Save the song before running anomaly checks']
      })
      return
    }

    const sourceDocument = buildSourceDocumentFromSongEditor(document)
    setState({
      phase: 'running',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      scan: null,
      anomalies: [],
      versionSuggestions: [],
      runErrors: [],
      compareTarget: null,
      isStale: false
    })

    const scanRes = await window.api.songs.scanAnomalies({
      songId: document.songId,
      structure: document.structure
    })
    if (!scanRes.success || !scanRes.data) {
      setState((current) => ({
        ...current,
        phase: 'error',
        runErrors: [
          scanRes.success ? 'Anomaly scan failed' : (scanRes.error?.message ?? 'Unavailable')
        ]
      }))
      return
    }

    let anomalies = scanRes.data.anomalies
    const ambiguous = anomalies.filter((entry) => entry.ambiguous)
    if (ambiguous.length > 0) {
      const response = await window.api.structuredGeneration.run({
        taskId: 'anomaly-classification',
        input: {
          document: sourceDocument,
          ambiguousCandidates: ambiguous.map((entry) => ({
            code: entry.code,
            sourceSpanIds: entry.evidence.sourceSpanIds,
            hint: entry.explanation
          }))
        },
        priority: 'interactive'
      })
      if (response.success && response.data?.ok && response.data.output) {
        const proposal = response.data.output as AnomalyClassificationProposal
        const validation = validateAnomalyClassificationProposal(
          {
            document: sourceDocument,
            ambiguousCandidates: ambiguous.map((entry) => ({
              code: entry.code,
              sourceSpanIds: entry.evidence.sourceSpanIds,
              hint: entry.explanation
            }))
          },
          proposal
        )
        if (validation.ok && validation.value) {
          anomalies = mergeAnomalyClassification(anomalies, validation.value.anomalies)
        }
      }
    }

    const totalFindings = anomalies.length + scanRes.data.versionSuggestions.length
    setState({
      phase: totalFindings > 0 ? 'review' : 'clear',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      scan: scanRes.data,
      anomalies,
      versionSuggestions: scanRes.data.versionSuggestions,
      runErrors:
        totalFindings > 0
          ? []
          : ['No anomalies or version suggestions found for the current song.'],
      compareTarget: null,
      isStale: false
    })
  }, [document])

  const recordDecision = useCallback(
    async (findingKey: string, decision: 'dismissed' | 'intentional') => {
      if (!document.songId || !state.scan) return
      await window.api.songs.recordAnomalyReview({
        songId: document.songId,
        songVersionId: document.structure.version.id,
        findingKey,
        sourceHash: state.scan.sourceHash,
        decision
      })
      setState((current) => ({
        ...current,
        anomalies: current.anomalies.filter((entry) => entry.findingKey !== findingKey),
        versionSuggestions: current.versionSuggestions.filter(
          (entry) => entry.findingKey !== findingKey
        ),
        phase:
          current.anomalies.filter((entry) => entry.findingKey !== findingKey).length +
            current.versionSuggestions.filter((entry) => entry.findingKey !== findingKey).length >
          0
            ? 'review'
            : 'clear'
      }))
    },
    [document.songId, document.structure.version.id, state.scan]
  )

  return {
    state: mergedState,
    canScan,
    runScan,
    dismissFinding: (findingKey) => recordDecision(findingKey, 'dismissed'),
    markIntentional: (findingKey) => recordDecision(findingKey, 'intentional'),
    openComparison: (suggestion) =>
      setState((current) => ({ ...current, compareTarget: suggestion })),
    closeComparison: () => setState((current) => ({ ...current, compareTarget: null })),
    revert: () => setState(initialState)
  }
}
