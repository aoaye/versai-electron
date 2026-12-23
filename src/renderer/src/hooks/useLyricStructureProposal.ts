import { useCallback, useMemo, useState } from 'react'
import type { SongEditorDocument } from '../../../shared/songModel'
import {
  applyLyricFormattingProposal,
  buildSourceDocumentFromSongEditor,
  songEditorSourceFingerprint
} from '../../../shared/songModel'
import type { LyricFormattingProposal } from '../../../shared/structuredGeneration/tasks/lyricFormatting'
import { validateLyricFormattingProposal } from '../../../shared/structuredGeneration/tasks/lyricFormatting'
import type { SourceDocument } from '../../../shared/structuredGeneration/sourceSpans'

export type LyricStructureReviewPhase = 'idle' | 'running' | 'review' | 'error'

export interface LyricStructureProposalState {
  phase: LyricStructureReviewPhase
  sourceDocument: SourceDocument | null
  sourceFingerprint: string | null
  proposal: LyricFormattingProposal | null
  validationErrors: string[]
  runErrors: string[]
  isStale: boolean
}

const initialState: LyricStructureProposalState = {
  phase: 'idle',
  sourceDocument: null,
  sourceFingerprint: null,
  proposal: null,
  validationErrors: [],
  runErrors: [],
  isStale: false
}

export function useLyricStructureProposal(document: SongEditorDocument): {
  state: LyricStructureProposalState
  canStructure: boolean
  runStructure: () => Promise<void>
  reformat: () => Promise<void>
  revert: () => void
  updateProposal: (proposal: LyricFormattingProposal) => void
  buildApplyResult: () => ReturnType<typeof applyLyricFormattingProposal> | null
} {
  const [state, setState] = useState<LyricStructureProposalState>(initialState)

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

  const canStructure = document.structure.lines.some((line) => line.displayText.trim().length > 0)

  const runStructure = useCallback(async () => {
    const sourceDocument = buildSourceDocumentFromSongEditor(document)
    if (sourceDocument.atoms.length === 0) {
      setState({
        ...initialState,
        phase: 'error',
        runErrors: ['Add lyric lines before structuring']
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
      isStale: false
    })

    const response = await window.api.structuredGeneration.run({
      taskId: 'lyric-formatting',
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

    const proposal = response.data.output as LyricFormattingProposal
    const validation = validateLyricFormattingProposal({ document: sourceDocument }, proposal)
    setState({
      phase: validation.ok ? 'review' : 'error',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      proposal: validation.ok ? (validation.value ?? proposal) : proposal,
      validationErrors: validation.errors,
      runErrors: validation.ok ? [] : validation.errors,
      isStale: false
    })
  }, [document])

  const revert = useCallback(() => {
    setState(initialState)
  }, [])

  const updateProposal = useCallback((proposal: LyricFormattingProposal) => {
    setState((current) => {
      if (!current.sourceDocument) return current
      const validation = validateLyricFormattingProposal(
        { document: current.sourceDocument },
        proposal
      )
      return {
        ...current,
        proposal: validation.ok ? (validation.value ?? proposal) : proposal,
        validationErrors: validation.errors,
        phase: validation.ok ? 'review' : 'error',
        runErrors: validation.ok ? [] : validation.errors
      }
    })
  }, [])

  const buildApplyResult = useCallback(() => {
    if (!state.proposal || !state.sourceDocument || isStale) return null
    const validation = validateLyricFormattingProposal(
      { document: state.sourceDocument },
      state.proposal
    )
    if (!validation.ok || !validation.value)
      return { ok: false as const, errors: validation.errors }
    const result = applyLyricFormattingProposal(
      document.structure,
      state.sourceDocument,
      validation.value
    )
    if (!result.ok)
      setState((current) => ({ ...current, phase: 'error', validationErrors: result.errors }))
    return result
  }, [document.structure, isStale, state.proposal, state.sourceDocument])

  return {
    state: mergedState,
    canStructure,
    runStructure,
    reformat: runStructure,
    revert,
    updateProposal,
    buildApplyResult
  }
}
