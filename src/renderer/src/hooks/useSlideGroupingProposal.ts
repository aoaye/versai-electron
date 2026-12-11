import { resolveGeneratedPlainTextDisplayFit } from '../utils/generatedPlainTextSlidesWithDisplayFit'
import { useSettingsStore } from '../stores/settingsStore'
import { useCallback, useMemo, useState } from 'react'
import type { SongEditorDocument } from '../../../shared/songModel'
import {
  applySlideGroupingProposal,
  buildDefaultProjectionSlideGroups,
  buildSourceDocumentFromSongEditor,
  evaluateSlideGroupingProposal,
  songEditorSourceFingerprint
} from '../../../shared/songModel'
import type { SlideGroupingProposal } from '../../../shared/structuredGeneration/tasks/slideGrouping'
import { validateSlideGroupingProposal } from '../../../shared/structuredGeneration/tasks/slideGrouping'
import type { SourceDocument } from '../../../shared/structuredGeneration/sourceSpans'
import type { EvaluateSlideGroupingProposalResult } from '../../../shared/songModel/evaluateSlideGroupingProposal'

export type SlideGroupingReviewPhase = 'idle' | 'running' | 'review' | 'error'

export interface SlideGroupingProposalState {
  phase: SlideGroupingReviewPhase
  sourceDocument: SourceDocument | null
  sourceFingerprint: string | null
  proposal: SlideGroupingProposal | null
  validationErrors: string[]
  runErrors: string[]
  evaluation: EvaluateSlideGroupingProposalResult | null
  isStale: boolean
}

const initialState: SlideGroupingProposalState = {
  phase: 'idle',
  sourceDocument: null,
  sourceFingerprint: null,
  proposal: null,
  validationErrors: [],
  runErrors: [],
  evaluation: null,
  isStale: false
}

export function useSlideGroupingProposal(document: SongEditorDocument): {
  state: SlideGroupingProposalState
  canCoach: boolean
  runCoach: () => Promise<void>
  reformat: () => Promise<void>
  revert: () => void
  buildApplyResult: () => ReturnType<typeof applySlideGroupingProposal> | null
} {
  const [state, setState] = useState<SlideGroupingProposalState>(initialState)

  const liveFingerprint = useMemo(() => songEditorSourceFingerprint(document), [document])
  const isStale =
    state.sourceFingerprint !== null &&
    state.sourceFingerprint !== liveFingerprint &&
    state.proposal !== null

  const mergedState = useMemo(
    () => ({
      ...state,
      isStale
    }),
    [state, isStale]
  )

  const canCoach = document.structure.lines.some((line) => line.displayText.trim().length > 0)

  const runCoach = useCallback(async () => {
    const sourceDocument = buildSourceDocumentFromSongEditor(document)
    if (sourceDocument.atoms.length === 0) {
      setState({
        ...initialState,
        phase: 'error',
        runErrors: ['Add lyric lines before coaching projection']
      })
      return
    }

    setState({
      phase: 'running',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      proposal: null,
      validationErrors: [],
      runErrors: [],
      evaluation: null,
      isStale: false
    })

    const response = await window.api.structuredGeneration.run({
      taskId: 'slide-grouping',
      input: { document: sourceDocument },
      priority: 'interactive'
    })

    if (!response.success || !response.data?.ok || !response.data.output) {
      setState((current) => ({
        ...current,
        phase: 'error',
        runErrors: [
          response.success
            ? (response.data?.errors.join('; ') ?? 'Structured generation failed')
            : (response.error?.message ?? 'Structured generation unavailable')
        ]
      }))
      return
    }

    const proposal = response.data.output as SlideGroupingProposal
    const validation = validateSlideGroupingProposal({ document: sourceDocument }, proposal)
    if (!validation.ok || !validation.value) {
      setState({
        phase: 'error',
        sourceDocument,
        sourceFingerprint: sourceDocument.hash,
        proposal,
        validationErrors: validation.errors,
        runErrors: validation.errors,
        evaluation: null,
        isStale: false
      })
      return
    }

    const settings = useSettingsStore.getState()
    const fit = resolveGeneratedPlainTextDisplayFit({
      templates: settings.displayTemplates,
      assignments: settings.displayTemplateAssignments,
      defaultPresentationFont: settings.defaultPresentationFont,
      contentType: 'song'
    })
    if (!fit) {
      setState((current) => ({
        ...current,
        phase: 'error',
        runErrors: [
          'Select a song display template with a measurable text region before coaching projection.'
        ]
      }))
      return
    }
    const evaluation = await evaluateSlideGroupingProposal({
      source: sourceDocument,
      proposal: validation.value,
      measurer: fit.measurer,
      region: fit.region,
      box: fit.box,
      currentProjectionSlideGroups:
        document.structure.projectionSlideGroups ??
        buildDefaultProjectionSlideGroups(sourceDocument)
    })

    if (!evaluation.ok) {
      setState({
        phase: 'error',
        sourceDocument,
        sourceFingerprint: sourceDocument.hash,
        proposal: validation.value,
        validationErrors: [],
        runErrors: evaluation.rejectReasons,
        evaluation,
        isStale: false
      })
      return
    }

    setState({
      phase: 'review',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      proposal: validation.value,
      validationErrors: [],
      runErrors: [],
      evaluation,
      isStale: false
    })
  }, [document])

  const revert = useCallback(() => {
    setState(initialState)
  }, [])

  const buildApplyResult = useCallback(() => {
    if (!state.proposal || !state.sourceDocument || isStale || !state.evaluation?.ok) return null
    const validation = validateSlideGroupingProposal(
      { document: state.sourceDocument },
      state.proposal
    )
    if (!validation.ok || !validation.value)
      return { ok: false as const, errors: validation.errors }
    return applySlideGroupingProposal(document.structure, state.sourceDocument, validation.value)
  }, [document.structure, isStale, state.evaluation?.ok, state.proposal, state.sourceDocument])

  return {
    state: mergedState,
    canCoach,
    runCoach,
    reformat: runCoach,
    revert,
    buildApplyResult
  }
}
