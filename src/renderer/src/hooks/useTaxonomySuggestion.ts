import { useCallback, useMemo, useState } from 'react'
import type { SongEditorDocument } from '../../../shared/songModel'
import {
  applyTaxonomySuggestionsToTags,
  buildSourceDocumentFromSongEditor,
  mergeTaxonomyProposalSuggestions,
  songEditorSourceFingerprint
} from '../../../shared/songModel'
import type { TaxonomySuggestionFinding } from '../../../shared/songModel/taxonomyReviewTypes'
import {
  getTaxonomyEntry,
  listRegisteredTaxonomyIds,
  resolveTaxonomyIdFromTagName
} from '../../../shared/taxonomy/registry'
import type { TaxonomySuggestionProposal } from '../../../shared/structuredGeneration/tasks/taxonomySuggestion'
import { validateTaxonomySuggestionProposal } from '../../../shared/structuredGeneration/tasks/taxonomySuggestion'
import type { SourceDocument } from '../../../shared/structuredGeneration/sourceSpans'

export type TaxonomyReviewPhase = 'idle' | 'running' | 'review' | 'error' | 'clear'

export interface TaxonomyReviewState {
  phase: TaxonomyReviewPhase
  sourceDocument: SourceDocument | null
  sourceFingerprint: string | null
  sourceHash: string | null
  suggestions: TaxonomySuggestionFinding[]
  selectedKeys: string[]
  runErrors: string[]
  isStale: boolean
}

const initialState: TaxonomyReviewState = {
  phase: 'idle',
  sourceDocument: null,
  sourceFingerprint: null,
  sourceHash: null,
  suggestions: [],
  selectedKeys: [],
  runErrors: [],
  isStale: false
}

export function useTaxonomySuggestion(document: SongEditorDocument): {
  state: TaxonomyReviewState
  canSuggest: boolean
  runSuggest: () => Promise<void>
  toggleSelected: (findingKey: string) => void
  editSuggestionTaxonomy: (findingKey: string, taxonomyId: string) => void
  dismissSuggestion: (findingKey: string) => Promise<void>
  buildAcceptTags: () => ReturnType<typeof applyTaxonomySuggestionsToTags> | null
  revert: () => void
} {
  const [state, setState] = useState<TaxonomyReviewState>(initialState)
  const liveFingerprint = useMemo(() => songEditorSourceFingerprint(document), [document])
  const isStale =
    state.sourceFingerprint !== null &&
    state.sourceFingerprint !== liveFingerprint &&
    state.phase === 'review'

  const mergedState = useMemo(() => ({ ...state, isStale }), [state, isStale])
  const canSuggest =
    Boolean(document.songId) &&
    document.structure.lines.some((line) => line.displayText.trim().length > 0)

  const runSuggest = useCallback(async () => {
    if (!document.songId) {
      setState({
        ...initialState,
        phase: 'error',
        runErrors: ['Save the song before suggesting themes']
      })
      return
    }

    const sourceDocument = buildSourceDocumentFromSongEditor(document)
    setState({
      phase: 'running',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      sourceHash: null,
      suggestions: [],
      selectedKeys: [],
      runErrors: [],
      isStale: false
    })

    const scanRes = await window.api.songs.scanTaxonomySuggestions({
      songId: document.songId,
      structure: document.structure,
      existingTags: document.tags
    })
    if (!scanRes.success || !scanRes.data) {
      setState((current) => ({
        ...current,
        phase: 'error',
        runErrors: [
          scanRes.success ? 'Taxonomy scan failed' : (scanRes.error?.message ?? 'Unavailable')
        ]
      }))
      return
    }

    let suggestions = scanRes.data.suggestions
    const appliedIds = new Set(
      document.tags
        .map((tag) => resolveTaxonomyIdFromTagName(tag))
        .filter((id): id is string => Boolean(id))
    )
    for (const entry of suggestions) appliedIds.add(entry.taxonomyId)

    const allowedForModel = listRegisteredTaxonomyIds().filter((id) => !appliedIds.has(id))
    if (allowedForModel.length > 0) {
      const response = await window.api.structuredGeneration.run({
        taskId: 'taxonomy-suggestion',
        input: {
          document: sourceDocument,
          allowedTaxonomyIds: allowedForModel
        },
        priority: 'interactive'
      })
      if (response.success && response.data?.ok && response.data.output) {
        const proposal = response.data.output as TaxonomySuggestionProposal
        const validation = validateTaxonomySuggestionProposal(
          { document: sourceDocument, allowedTaxonomyIds: allowedForModel },
          proposal
        )
        if (validation.ok && validation.value) {
          suggestions = mergeTaxonomyProposalSuggestions(suggestions, validation.value.suggestions)
          suggestions = suggestions.filter(
            (entry) => !document.tags.some((tag) => tag.toLowerCase() === entry.label.toLowerCase())
          )
        }
      }
    }

    setState({
      phase: suggestions.length > 0 ? 'review' : 'clear',
      sourceDocument,
      sourceFingerprint: sourceDocument.hash,
      sourceHash: scanRes.data.sourceHash,
      suggestions,
      selectedKeys: suggestions.map((entry) => entry.findingKey),
      runErrors: suggestions.length > 0 ? [] : ['No theme or metadata suggestions found.'],
      isStale: false
    })
  }, [document])

  const dismissSuggestion = useCallback(
    async (findingKey: string) => {
      if (!document.songId || !state.sourceHash) return
      await window.api.songs.recordTaxonomyReview({
        songId: document.songId,
        songVersionId: document.structure.version.id,
        findingKey,
        sourceHash: state.sourceHash,
        decision: 'dismissed'
      })
      setState((current) => {
        const suggestions = current.suggestions.filter((entry) => entry.findingKey !== findingKey)
        const selectedKeys = current.selectedKeys.filter((key) => key !== findingKey)
        return {
          ...current,
          suggestions,
          selectedKeys,
          phase: suggestions.length > 0 ? 'review' : 'clear'
        }
      })
    },
    [document.songId, document.structure.version.id, state.sourceHash]
  )

  return {
    state: mergedState,
    canSuggest,
    runSuggest,
    toggleSelected: (findingKey) =>
      setState((current) => ({
        ...current,
        selectedKeys: current.selectedKeys.includes(findingKey)
          ? current.selectedKeys.filter((key) => key !== findingKey)
          : [...current.selectedKeys, findingKey]
      })),
    editSuggestionTaxonomy: (findingKey, taxonomyId) => {
      const entry = getTaxonomyEntry(taxonomyId)
      if (!entry) return
      setState((current) => ({
        ...current,
        suggestions: current.suggestions.map((item) =>
          item.findingKey === findingKey
            ? {
                ...item,
                taxonomyId: entry.id,
                label: entry.label,
                mediaSearchTerms: entry.mediaSearchTerms
              }
            : item
        )
      }))
    },
    dismissSuggestion,
    buildAcceptTags: () => {
      if (isStale || !state.sourceHash) return null
      const accepted = state.suggestions.filter((entry) =>
        state.selectedKeys.includes(entry.findingKey)
      )
      if (accepted.length === 0) return null
      return applyTaxonomySuggestionsToTags(document.tags, accepted)
    },
    revert: () => setState(initialState)
  }
}
