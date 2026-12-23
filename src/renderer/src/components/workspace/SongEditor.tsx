import { flushSync } from 'react-dom'
import {
  serializeSongRecoveryDraft,
  type SongRecoveryDraft
} from '../../documents/songRecoveryDraft'
import { useRecoveryDraft } from '../../documents/useRecoveryDraft'
import { useEditorSave } from '../../hooks/useEditorSave'
import { useContext } from 'react'
import { EditorActionsContext } from '../../workspace/EditorActionsContext'
import { SongSlidePreview } from './SongSlidePreview'
import { TextEntryDialog, type TextEntryRequest } from '@/components/ui/TextEntryDialog'
import { PrepareLyricsDialog } from './PrepareLyricsDialog'
import React, {
  useState,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef
} from 'react'
import { SongWithTags, SongSectionType } from '../../../../shared/types'
import { Button, Input, Textarea } from '../ui'
import {
  FloppyDisk,
  MusicNotes,
  Swatches,
  Waveform,
  X,
  Trash,
  BookOpen,
  ArrowCounterClockwise,
  ArrowClockwise,
  Sparkle
} from '@phosphor-icons/react'
import { SECTION_TYPE_LABELS } from '../../utils/lyricsParser'
import { SongEditorHelpModal } from './SongEditorHelpModal'
import { LyricStructureReviewDialog } from './LyricStructureReviewDialog'
import { SlideGroupingReviewDialog } from './SlideGroupingReviewDialog'
import { AnomalyReviewDialog } from './AnomalyReviewDialog'
import { TaxonomySuggestionReviewDialog } from './TaxonomySuggestionReviewDialog'
import { SongMusicControls } from './SongMusicControls'
import { useSongEditorHistory } from '../../hooks/useSongEditorHistory'
import { useLyricStructureProposal } from '../../hooks/useLyricStructureProposal'
import { useSlideGroupingProposal } from '../../hooks/useSlideGroupingProposal'
import { useAnomalyReview } from '../../hooks/useAnomalyReview'
import { useTaxonomySuggestion } from '../../hooks/useTaxonomySuggestion'
import {
  documentFromStructure,
  emptySongEditorDocument,
  newSongModelId,
  defaultProjectionState,
  projectChordsForDisplay,
  projectFlatFromStructure,
  type SongEditorProjectionState,
  type PersistedSongStructure
} from '../../../../shared/songModel'
import { ARRANGEMENT_CODE } from '../../../../shared/lyrics/parseLyricsIntoSections'
import { isSongAuthoringTaskEnabled } from '../../../../shared/structuredGeneration/modelCapabilities'
import type { StructuredGenerationModelSnapshot } from '../../../../shared/structuredGeneration/ipcTypes'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import type { KeyboardScopeHandlers } from '../../keyboard/scope'

const SECTION_OPTIONS: SongSectionType[] = ['verse', 'chorus', 'bridge', 'tag', 'outro']

const PILL_COLORS: Record<SongSectionType, string> = {
  verse: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
  chorus: 'bg-purple-500/15 text-purple-400 border-purple-500/25',
  bridge: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
  tag: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  outro: 'bg-slate-500/15 text-slate-400 border-slate-500/25'
}

export interface SongEditorRef {
  save: () => Promise<boolean>
  undo: () => boolean
  redo: () => boolean
  isDirty: () => boolean
  getCommandState: () => { canSave: boolean; canUndo: boolean; canRedo: boolean }
}

export interface SongEditorProps {
  sessionId?: string
  recovered?: SongRecoveryDraft
  song: SongWithTags | null
  onSave: (
    songData: {
      title: string
      artist: string | null
      composer: string | null
      lyrics?: string | null
      verseArrangement?: string | null
      isFavorite: boolean
    },
    tags: string[],
    options?: { songId: string; usedContentVersion: boolean; versionId?: string | null }
  ) => Promise<void>
  onCancel: () => void
  onDelete?: (id: string) => Promise<void>
  onDirtyChange?: (isDirty: boolean) => void
}

function contentFingerprint(doc: { structure: PersistedSongStructure }): string {
  return JSON.stringify({
    structure: {
      definitions: doc.structure.definitions,
      lines: doc.structure.lines,
      occurrences: doc.structure.occurrences,
      arrangements: doc.structure.arrangements,
      chords: doc.structure.chords,
      lyricReview: doc.structure.lyricReview ?? null,
      projectionSlideGroups: doc.structure.projectionSlideGroups ?? null,
      meta: doc.structure.version.meta
    }
  })
}

export const SongEditor = forwardRef<SongEditorRef, SongEditorProps>(
  ({ sessionId, recovered, song, onSave, onCancel, onDelete, onDirtyChange }, ref) => {
    const history = useSongEditorHistory(
      recovered?.document ??
        emptySongEditorDocument({ songId: song?.id ?? null, title: song?.title })
    )
    const editorActions = useContext(EditorActionsContext)
    const [projection, setProjection] = useState<SongEditorProjectionState>(defaultProjectionState)
    const [isLoading, setIsLoading] = useState(Boolean(song))
    const [isDeleting, setIsDeleting] = useState(false)
    const [showSlides, setShowSlides] = useState(false)
    const [prepareOpen, setPrepareOpen] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [textEntry, setTextEntry] = useState<TextEntryRequest | null>(null)
    const [helpOpen, setHelpOpen] = useState(false)
    const [chordDraft, setChordDraft] = useState<{
      lineId: string
      offset: number
      token: string
    } | null>(null)
    const [movingChordId, setMovingChordId] = useState<string | null>(null)
    const [savedContentFp, setSavedContentFp] = useState('')
    const [pendingLyrics, setPendingLyrics] = useState<string | null>(
      recovered?.pendingLyrics ?? null
    )
    const [tagInput, setTagInput] = useState<string | null>(null)
    const bulkTextareaRef = useRef<HTMLTextAreaElement | null>(null)
    const bulkToolbarTargetRef = useRef(false)
    const [slmSnapshot, setSlmSnapshot] = useState<StructuredGenerationModelSnapshot | null>(null)

    useEffect(() => {
      let cancelled = false
      const refreshModels = async (): Promise<void> => {
        try {
          const res = await window.api?.structuredGeneration?.listModels?.()
          if (!cancelled && res?.success && res.data) {
            setSlmSnapshot(res.data)
          }
        } catch {
          // Keep SLM tools gated if model query fails
        }
      }
      void refreshModels()
      const unsub = window.api?.structuredGeneration?.onInstallProgress?.((evt) => {
        if (evt.phase === 'installed' || evt.phase === 'active') {
          void refreshModels()
        }
      })
      return () => {
        cancelled = true
        unsub?.()
      }
    }, [])

    const canStructureLyrics = isSongAuthoringTaskEnabled(slmSnapshot, 'lyric-formatting')
    const canCoachProjection = isSongAuthoringTaskEnabled(slmSnapshot, 'slide-grouping')
    const canCheckAnomalies = isSongAuthoringTaskEnabled(slmSnapshot, 'anomaly-classification')
    const canSuggestThemes = isSongAuthoringTaskEnabled(slmSnapshot, 'taxonomy-suggestion')
    const hasAnyAiTool =
      canStructureLyrics || canCoachProjection || canCheckAnomalies || canSuggestThemes

    const doc = history.document
    const adoptedSong = useRef<string | null>(null)
    const structureProposal = useLyricStructureProposal(doc)
    const slideGroupingProposal = useSlideGroupingProposal(doc)
    const anomalyReview = useAnomalyReview(doc)
    const taxonomySuggestion = useTaxonomySuggestion(doc)

    useEffect(() => {
      let cancelled = false
      // A first save assigns a library ID to this same draft. Keep its focus,
      // history and any edits made while the write was pending.
      if (song && adoptedSong.current === song.id) {
        adoptedSong.current = null
        return
      }
      const load = async (): Promise<void> => {
        if (recovered) {
          const meta = recovered.document.structure.version.meta
          setProjection({
            ...defaultProjectionState(),
            displayKey: meta.defaultKey ?? meta.originalKey
          })
          return
        }
        if (!song) {
          const empty = emptySongEditorDocument({ title: 'Untitled Song' })
          history.replaceDocument(empty)
          setSavedContentFp(contentFingerprint(empty))
          setPendingLyrics(null)
          setTagInput(null)
          setProjection(defaultProjectionState())
          setIsLoading(false)
          return
        }
        setIsLoading(true)
        setError(null)
        try {
          const res = await window.api.songs.getStructure(song.id)
          if (cancelled) return
          const structure =
            res.success && res.data
              ? res.data
              : (await import('../../../../shared/songModel')).buildPersistedStructureFromLyrics({
                  songId: song.id,
                  lyrics: song.lyrics,
                  verseArrangement: song.verseArrangement
                })
          const next = documentFromStructure({
            songId: song.id,
            title: song.title,
            artist: song.artist,
            composer: song.composer,
            isFavorite: song.isFavorite,
            tags: song.tags.map((t) => t.name),
            structure
          })
          history.replaceDocument(next)
          setSavedContentFp(contentFingerprint(next))
          setPendingLyrics(null)
          setTagInput(null)
          setProjection({
            ...defaultProjectionState(),
            displayKey: structure.version.meta.defaultKey ?? structure.version.meta.originalKey
          })
        } catch (err) {
          console.error(err)
          if (!cancelled) setError('Failed to load song structure.')
        } finally {
          if (!cancelled) setIsLoading(false)
        }
      }
      void load()
      return () => {
        cancelled = true
      }
      // Reload only when the song identity changes.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [song?.id])

    // The projected text is authoritative until someone edits the paste field.
    const bulkLyricsDraft = pendingLyrics ?? doc.projectedLyrics ?? ''
    const hasDraft = bulkLyricsDraft !== (doc.projectedLyrics ?? '')
    const isDirty = Boolean(recovered) || history.isDirty || hasDraft
    const serialize = useCallback(
      () => serializeSongRecoveryDraft(doc, pendingLyrics),
      [doc, pendingLyrics]
    )
    useRecoveryDraft(sessionId, isDirty, serialize)
    const { isSaving, saveOnce } = useEditorSave(isDirty, onDirtyChange)

    const projectedChords = useMemo(
      () => projectChordsForDisplay(doc, projection),
      [doc, projection]
    )

    const orderedOccurrences = useMemo(() => {
      const arrangement =
        doc.structure.arrangements.find((a) => a.isDefault) ?? doc.structure.arrangements[0]
      const ids =
        arrangement?.orderedOccurrenceIds ??
        doc.structure.occurrences
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((o) => o.id)
      const byId = new Map(doc.structure.occurrences.map((o) => [o.id, o]))
      return ids.map((id) => byId.get(id)).filter((o): o is NonNullable<typeof o> => Boolean(o))
    }, [doc.structure])

    const applyBulkLyrics = useCallback(() => {
      bulkToolbarTargetRef.current = false
      if (!hasDraft) return doc
      const lines = Number(localStorage.getItem('songEditor.preferredLines'))
      const preferredLines = Number.isSafeInteger(lines) && lines > 0 ? lines : 3
      try {
        let result = history.dispatch({
          type: 'apply_bulk_lyrics',
          lyrics: bulkLyricsDraft,
          preferredLines,
          resolveConflicts: 'block'
        })
        if (result.conflicts.length > 0) {
          const remove = window.confirm(
            result.conflicts.some((c) => c.kind === 'performance_conflict')
              ? 'Some section cues or musical settings cannot be kept. Remove unmatched settings and any conflicting chords and continue?'
              : 'Applying these lyrics conflicts with existing chord anchors. Remove conflicting chords and continue?'
          )
          if (!remove) return null
          result = history.dispatch({
            type: 'apply_bulk_lyrics',
            lyrics: bulkLyricsDraft,
            preferredLines,
            resolveConflicts: 'remove'
          })
        }
        setError(null)
        setPendingLyrics(null)
        return result.doc
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not apply lyrics.')
        return null
      }
    }, [bulkLyricsDraft, hasDraft, doc, history])

    const handleSave = useCallback(
      (): Promise<boolean> =>
        saveOnce(async () => {
          if (!doc.title.trim()) {
            setError('Title is required')
            return false
          }

          const snapshot = applyBulkLyrics()
          if (!snapshot) return false
          setError(null)

          try {
            const tags = snapshot.tags
            const flat = projectFlatFromStructure(snapshot.structure)
            const songId = song?.id ?? `song-${newSongModelId()}`
            const contentChanged = contentFingerprint(snapshot) !== savedContentFp

            if (contentChanged || !song) {
              const res = await window.api.songs.saveContentVersion({
                songId,
                title: snapshot.title.trim(),
                artist: snapshot.artist,
                composer: snapshot.composer,
                isFavorite: snapshot.isFavorite,
                tags,
                structure: snapshot.structure,
                projectedLyrics: flat.projectedLyrics,
                projectedVerseArrangement: flat.projectedVerseArrangement,
                createIfMissing: !song
              })
              if (!res.success) {
                setError(res.error?.message || 'Failed to save song structure.')
                return false
              }
              if (!song) adoptedSong.current = songId
              await onSave(
                {
                  title: snapshot.title.trim(),
                  artist: snapshot.artist,
                  composer: snapshot.composer,
                  lyrics: flat.projectedLyrics,
                  verseArrangement: flat.projectedVerseArrangement,
                  isFavorite: snapshot.isFavorite
                },
                tags,
                { songId, usedContentVersion: true, versionId: res.data?.versionId ?? null }
              )
            } else {
              // Metadata-only: never pass lyrics/arrangement or updateSong rebuilds and wipes chords.
              await onSave(
                {
                  title: snapshot.title.trim(),
                  artist: snapshot.artist,
                  composer: snapshot.composer,
                  isFavorite: snapshot.isFavorite
                },
                tags,
                { songId, usedContentVersion: false }
              )
            }

            flushSync(() => {
              history.markSaved(snapshot)
              setSavedContentFp(contentFingerprint(snapshot))
            })
            return true
          } catch (err: unknown) {
            console.error(err)
            setError('Failed to save song. Please try again.')
            return false
          }
        }),
      [saveOnce, doc, applyBulkLyrics, song, onSave, savedContentFp, history]
    )

    useImperativeHandle(
      ref,
      () => ({
        save: handleSave,
        undo: () => {
          if (hasDraft || !history.canUndo) return false
          history.undo()
          return true
        },
        redo: () => {
          if (hasDraft || !history.canRedo) return false
          history.redo()
          return true
        },
        isDirty: () => isDirty,
        getCommandState: () => ({
          canSave: isDirty,
          canUndo: !hasDraft && history.canUndo,
          canRedo: !hasDraft && history.canRedo
        })
      }),
      [handleSave, history, isDirty, hasDraft]
    )

    const keyboardHandlers = useMemo<KeyboardScopeHandlers>(
      () => ({
        'Ctrl+Z': () => {
          if (hasDraft || document.activeElement === bulkTextareaRef.current) return false
          history.undo()
          return true
        },
        'Ctrl+Shift+Z': () => {
          if (hasDraft || document.activeElement === bulkTextareaRef.current) return false
          history.redo()
          return true
        },
        'Ctrl+Y': () => {
          if (hasDraft || document.activeElement === bulkTextareaRef.current) return false
          history.redo()
          return true
        },
        Escape: () => {
          if (movingChordId) {
            setMovingChordId(null)
            return true
          }
          return true
        }
      }),
      [history, hasDraft, movingChordId]
    )
    const editorScope = useKeyboardScope('song-editor', keyboardHandlers)

    const handleDeleteClick = async (): Promise<void> => {
      if (!song || !onDelete) return
      if (!window.confirm(`Are you sure you want to delete "${song.title}"?`)) return
      setIsDeleting(true)
      setError(null)
      try {
        await onDelete(song.id)
      } catch (err: unknown) {
        console.error(err)
        setError('Failed to delete song.')
        setIsDeleting(false)
      }
    }

    const commitChordDraft = (): void => {
      if (!chordDraft || !chordDraft.token.trim()) {
        setChordDraft(null)
        return
      }
      history.dispatch({
        type: 'insert_chord',
        lineId: chordDraft.lineId,
        sourceToken: chordDraft.token.trim(),
        anchor: {
          kind: 'lyric_range',
          startOffset: chordDraft.offset,
          endOffset: chordDraft.offset
        }
      })
      setChordDraft(null)
    }

    const insertSectionMarker = useCallback(
      (sectionType: SongSectionType) => {
        const marker = `[${sectionType}]\n`
        const el = bulkTextareaRef.current
        if (!el) return
        const start = el.selectionStart ?? bulkLyricsDraft.length
        const end = el.selectionEnd ?? start
        const next = `${bulkLyricsDraft.slice(0, start)}${marker}${bulkLyricsDraft.slice(end)}`
        setPendingLyrics(next)
        requestAnimationFrame(() => {
          const caret = start + marker.length
          el.focus()
          el.setSelectionRange(caret, caret)
        })
      },
      [bulkLyricsDraft]
    )

    const handleSectionToolbarClick = useCallback(
      (sectionType: SongSectionType) => {
        if (document.activeElement === bulkTextareaRef.current || bulkToolbarTargetRef.current) {
          insertSectionMarker(sectionType)
          return
        }
        if (!applyBulkLyrics()) return
        history.dispatch({
          type: 'insert_section',
          sectionType,
          content: ''
        })
      },
      [applyBulkLyrics, history, insertSectionMarker]
    )

    if (isLoading) {
      return (
        <div className="flex items-center justify-center h-full text-sm text-text-muted">
          Loading song structure…
        </div>
      )
    }

    return (
      <>
        {textEntry && <TextEntryDialog request={textEntry} onClose={() => setTextEntry(null)} />}
        <SongEditorHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
        {prepareOpen && (
          <PrepareLyricsDialog
            key={doc.songId}
            title={doc.title}
            structure={doc.structure}
            onClose={() => setPrepareOpen(false)}
            onApply={(structure, title) => {
              history.dispatch({ type: 'apply_lyric_structure', structure, title })
              setPrepareOpen(false)
            }}
          />
        )}
        <LyricStructureReviewDialog
          isOpen={
            structureProposal.state.phase === 'review' || structureProposal.state.phase === 'error'
          }
          sourceDocument={structureProposal.state.sourceDocument}
          proposal={structureProposal.state.proposal}
          validationErrors={
            structureProposal.state.validationErrors.length > 0
              ? structureProposal.state.validationErrors
              : structureProposal.state.runErrors
          }
          isStale={structureProposal.state.isStale}
          isRunning={structureProposal.state.phase === 'running'}
          onClose={() => structureProposal.revert()}
          onRevert={() => structureProposal.revert()}
          onReformat={() => void structureProposal.reformat()}
          onProposalChange={structureProposal.updateProposal}
          onAccept={() => {
            const applyResult = structureProposal.buildApplyResult()
            if (!applyResult || !applyResult.ok) return
            history.dispatch({
              type: 'apply_lyric_structure',
              structure: applyResult.structure
            })
            structureProposal.revert()
          }}
        />
        <SlideGroupingReviewDialog
          isOpen={
            slideGroupingProposal.state.phase === 'review' ||
            slideGroupingProposal.state.phase === 'error'
          }
          sourceDocument={slideGroupingProposal.state.sourceDocument}
          proposal={slideGroupingProposal.state.proposal}
          evaluation={slideGroupingProposal.state.evaluation}
          validationErrors={
            slideGroupingProposal.state.validationErrors.length > 0
              ? slideGroupingProposal.state.validationErrors
              : slideGroupingProposal.state.runErrors
          }
          isStale={slideGroupingProposal.state.isStale}
          isRunning={slideGroupingProposal.state.phase === 'running'}
          onClose={() => slideGroupingProposal.revert()}
          onRevert={() => slideGroupingProposal.revert()}
          onReformat={() => void slideGroupingProposal.reformat()}
          onAccept={() => {
            const applyResult = slideGroupingProposal.buildApplyResult()
            if (!applyResult || !applyResult.ok) return
            history.dispatch({
              type: 'apply_projection_slide_groups',
              projectionSlideGroups: applyResult.groups
            })
            slideGroupingProposal.revert()
          }}
        />
        <AnomalyReviewDialog
          isOpen={
            anomalyReview.state.phase === 'review' ||
            anomalyReview.state.phase === 'error' ||
            anomalyReview.state.phase === 'clear'
          }
          sourceDocument={anomalyReview.state.sourceDocument}
          structure={doc.structure}
          anomalies={anomalyReview.state.anomalies}
          versionSuggestions={anomalyReview.state.versionSuggestions}
          runErrors={anomalyReview.state.runErrors}
          isStale={anomalyReview.state.isStale}
          isRunning={anomalyReview.state.phase === 'running'}
          compareTarget={anomalyReview.state.compareTarget}
          onClose={() => anomalyReview.revert()}
          onRescan={() => void anomalyReview.runScan()}
          onDismiss={(findingKey) => void anomalyReview.dismissFinding(findingKey)}
          onMarkIntentional={(findingKey) => void anomalyReview.markIntentional(findingKey)}
          onOpenComparison={anomalyReview.openComparison}
          onCloseComparison={anomalyReview.closeComparison}
        />
        <TaxonomySuggestionReviewDialog
          isOpen={
            taxonomySuggestion.state.phase === 'review' ||
            taxonomySuggestion.state.phase === 'error' ||
            taxonomySuggestion.state.phase === 'clear'
          }
          sourceDocument={taxonomySuggestion.state.sourceDocument}
          suggestions={taxonomySuggestion.state.suggestions}
          selectedKeys={taxonomySuggestion.state.selectedKeys}
          runErrors={taxonomySuggestion.state.runErrors}
          isStale={taxonomySuggestion.state.isStale}
          isRunning={taxonomySuggestion.state.phase === 'running'}
          onClose={() => taxonomySuggestion.revert()}
          onRescan={() => void taxonomySuggestion.runSuggest()}
          onToggleSelected={taxonomySuggestion.toggleSelected}
          onEditTaxonomy={taxonomySuggestion.editSuggestionTaxonomy}
          onDismiss={(findingKey) => void taxonomySuggestion.dismissSuggestion(findingKey)}
          onAccept={() => {
            const result = taxonomySuggestion.buildAcceptTags()
            if (!result || !result.ok) return
            history.dispatch({ type: 'set_tags', tags: result.tags })
            taxonomySuggestion.revert()
          }}
        />

        <div
          {...editorScope}
          aria-busy={isSaving}
          className="editor-frame song-workspace bg-background"
        >
          <div data-preview={showSlides} className="song-workspace-grid">
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                void handleSave()
              }}
              className="editor-frame"
            >
              <div
                data-testid="song-editor-header"
                className="shrink-0 border-b border-border-subtle bg-background px-md py-sm flex flex-col gap-xs"
              >
                <div className="flex flex-wrap items-end justify-between gap-sm">
                  <div className="flex-1 min-w-[min(100%,180px)]">
                    <Input
                      label="Title *"
                      autoFocus={!song}
                      onFocus={(event) => {
                        if (!song && event.target.value === 'Untitled Song') event.target.select()
                      }}
                      inputSize="sm"
                      value={doc.title}
                      onChange={(e) =>
                        history.dispatch({ type: 'set_title', title: e.target.value })
                      }
                      placeholder="e.g. Amazing Grace"
                      required
                    />
                  </div>
                  <div className="editor-tools">
                    <Button
                      className="song-preview-toggle"
                      type="button"
                      size="xs"
                      variant="secondary"
                      aria-pressed={showSlides}
                      onClick={() => setShowSlides((v) => !v)}
                    >
                      {showSlides ? 'Edit lyrics' : 'Preview slides'}
                    </Button>
                    {editorActions && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        aria-label="Output themes"
                        title="Open Theme & Style Editor"
                        onClick={editorActions.themes}
                      >
                        <Swatches size={15} />
                        <span className="song-theme-label">Output themes</span>
                      </Button>
                    )}
                    <div className="flex items-center gap-2xs">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Undo"
                        disabled={hasDraft || !history.canUndo}
                        title="Undo"
                        onClick={history.undo}
                      >
                        <ArrowCounterClockwise size={14} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Redo"
                        disabled={hasDraft || !history.canRedo}
                        title="Redo"
                        onClick={history.redo}
                      >
                        <ArrowClockwise size={14} />
                      </Button>
                    </div>
                    {song && editorActions?.previewSong && (
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        disabled={isDirty || isSaving || isDeleting}
                        title={
                          isDirty
                            ? 'Save changes before sending to Preview'
                            : 'Send the saved song to Preview'
                        }
                        onClick={() => editorActions.previewSong?.(song)}
                      >
                        Send to Preview
                      </Button>
                    )}
                    {song && onDelete ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title="Delete Song"
                        aria-label="Delete Song"
                        isLoading={isDeleting}
                        disabled={isSaving}
                        onClick={() => void handleDeleteClick()}
                      >
                        <Trash size={16} />
                      </Button>
                    ) : null}
                    <div className="editor-tools ml-auto">
                      {' '}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={onCancel}
                        disabled={isSaving || isDeleting}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        aria-disabled={isSaving}
                        aria-busy={isSaving}
                        disabled={isDeleting}
                        onClick={(event) => {
                          if (isSaving) event.preventDefault()
                        }}
                        leftIcon={<FloppyDisk size={12} weight="bold" />}
                      >
                        {isSaving ? 'Saving…' : recovered ? 'Save as copy' : 'Save Song'}
                      </Button>
                    </div>
                  </div>
                </div>

                {recovered && (
                  <p role="status" className="text-xs text-muted-foreground">
                    Recovered draft. Saving creates a new song and leaves the original unchanged.
                  </p>
                )}
                {error ? (
                  <div
                    className="p-sm bg-red-500/10 border border-red-500/30 text-red-500 text-xs rounded-md"
                    role="alert"
                  >
                    {error}
                  </div>
                ) : null}

                {history.lastConflicts.length > 0 ? (
                  <div
                    className="p-sm bg-amber-500/10 border border-amber-500/30 text-amber-600 text-xs rounded-md"
                    role="status"
                  >
                    Edit conflict: {history.lastConflicts.map((c) => c.reason).join('; ')}.{' '}
                    {history.lastConflicts.some((c) => c.kind === 'performance_conflict')
                      ? 'Review section cues and musical settings before applying.'
                      : 'Remove or relocate the chord before deleting that lyric span.'}
                  </div>
                ) : null}

                {movingChordId ? (
                  <div
                    className="p-sm bg-action-primary/10 border border-action-primary/30 text-action-primary text-xs rounded-md"
                    role="status"
                  >
                    Move mode: click a lyric caret position to place the chord. Press Esc or the ↦
                    button again to cancel.
                  </div>
                ) : null}
              </div>

              <div
                data-testid="song-editor-body"
                className="editor-pane flex-1 px-3 py-3 flex flex-col gap-3"
              >
                {' '}
                <details className="text-xs text-text-secondary">
                  <summary className="cursor-pointer py-xs hover:text-text-primary truncate">
                    Artist, composer &amp; tags{doc.artist ? ' · ' + doc.artist : ''}
                  </summary>
                  <div className="grid grid-cols-1 @[630px]:grid-cols-3 items-end gap-xs py-xs">
                    <Input
                      label="Artist"
                      inputSize="sm"
                      value={doc.artist ?? ''}
                      onChange={(e) =>
                        history.dispatch({ type: 'set_artist', artist: e.target.value || null })
                      }
                      placeholder="e.g. John Newton"
                    />
                    <Input
                      label="Composer"
                      inputSize="sm"
                      value={doc.composer ?? ''}
                      onChange={(e) =>
                        history.dispatch({ type: 'set_composer', composer: e.target.value || null })
                      }
                      placeholder="e.g. Traditional"
                    />
                    <Input
                      label="Tags (comma-separated)"
                      inputSize="sm"
                      value={tagInput ?? doc.tags.join(', ')}
                      onBlur={() => setTagInput(null)}
                      onChange={(e) => {
                        setTagInput(e.target.value)
                        history.dispatch({
                          type: 'set_tags',
                          tags: e.target.value
                            .split(',')
                            .map((t) => t.trim())
                            .filter(Boolean)
                        })
                      }}
                      placeholder="Hymn, Worship"
                    />
                  </div>
                </details>
                <div className="flex items-center justify-between gap-sm flex-wrap">
                  <div className="editor-tools">
                    <span className="text-sm font-semibold text-text-primary">
                      Lyrics &amp; chords
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setHelpOpen(true)}
                      className="h-auto min-h-0 [&_svg]:size-[unset] flex items-center gap-xs text-xs text-text-muted"
                      title="Open lyrics editor guide"
                    >
                      <BookOpen size={13} weight="bold" />
                      How to use
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={hasDraft}
                      className="max-w-full h-auto py-xs whitespace-normal"
                      title="Search online, paste lyrics or read a recording"
                      leftIcon={<Waveform size={16} />}
                      onClick={() => setPrepareOpen(true)}
                    >
                      Import lyrics
                    </Button>
                  </div>
                  <div
                    className="flex flex-wrap gap-2xs items-center"
                    role="toolbar"
                    aria-label="Insert section markers"
                    data-testid="section-marker-toolbar"
                    onBlur={(e) => {
                      const next = e.relatedTarget as HTMLElement | null
                      if (next !== bulkTextareaRef.current && !e.currentTarget.contains(next)) {
                        bulkToolbarTargetRef.current = false
                      }
                    }}
                  >
                    {SECTION_OPTIONS.map((sectionType) => (
                      <Button
                        key={sectionType}
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-text-secondary"
                        title={`Insert [${sectionType}] marker when editing Bulk lyrics, or add a ${SECTION_TYPE_LABELS[sectionType]} section`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSectionToolbarClick(sectionType)}
                      >
                        + {SECTION_TYPE_LABELS[sectionType]}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-sm">
                  <Textarea
                    ref={bulkTextareaRef}
                    aria-label="Bulk lyrics paste field"
                    className="min-h-[140px] text-sm leading-relaxed"
                    placeholder="Type or paste lyrics. Use blank lines for slides and [verse] or [chorus] for sections."
                    value={bulkLyricsDraft}
                    onFocus={() => {
                      bulkToolbarTargetRef.current = true
                    }}
                    onBlur={(e) => {
                      const next = e.relatedTarget as HTMLElement | null
                      if (!next?.closest('[data-testid="section-marker-toolbar"]')) {
                        bulkToolbarTargetRef.current = false
                      }
                    }}
                    onChange={(e) =>
                      setPendingLyrics(
                        e.target.value === (doc.projectedLyrics ?? '') ? null : e.target.value
                      )
                    }
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault()
                        applyBulkLyrics()
                      }
                    }}
                  />
                  <div className="flex items-center justify-between gap-sm flex-wrap">
                    <p className="text-xs text-text-secondary flex-1 min-w-[160px]">
                      {hasDraft
                        ? 'Saving includes your edits. Apply lyrics to edit chords and sections.'
                        : 'Use blank lines for slide breaks and [verse] or [chorus] for sections.'}
                    </p>
                    {hasDraft && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setPendingLyrics(null)}
                      >
                        Discard draft
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!hasDraft}
                      onClick={applyBulkLyrics}
                      title="Apply bulk lyrics into sections (Ctrl/Cmd+Enter)"
                    >
                      Apply lyrics
                    </Button>
                  </div>
                </div>
                {hasAnyAiTool ? (
                  <div
                    className="flex flex-wrap gap-xs items-center"
                    data-testid="song-editor-ai-tools"
                  >
                    {[
                      {
                        enabled: canStructureLyrics,
                        title: 'Propose verse/chorus structure with Local AI Assistant',
                        phase: structureProposal.state.phase,
                        run: () => structureProposal.runStructure(),
                        label: 'Structure lyrics'
                      },
                      {
                        enabled: canCoachProjection,
                        title: 'Coach slide breaks with Local AI Assistant',
                        phase: slideGroupingProposal.state.phase,
                        run: () => slideGroupingProposal.runCoach(),
                        label: 'Coach projection'
                      },
                      {
                        enabled: canCheckAnomalies,
                        title: 'Check lyric anomalies with Local AI Assistant',
                        phase: anomalyReview.state.phase,
                        run: () => anomalyReview.runScan(),
                        label: 'Check anomalies'
                      },
                      {
                        enabled: canSuggestThemes,
                        title: 'Suggest song themes with Local AI Assistant',
                        phase: taxonomySuggestion.state.phase,
                        run: () => taxonomySuggestion.runSuggest(),
                        label: 'Suggest themes'
                      }
                    ].map(
                      ({ enabled, title, phase, run, label }) =>
                        enabled && (
                          <Button
                            key={label}
                            type="button"
                            variant="secondary"
                            size="sm"
                            title={title}
                            isLoading={phase === 'running'}
                            disabled={hasDraft}
                            leftIcon={<Sparkle size={14} />}
                            onClick={() => void run()}
                          >
                            {label}
                          </Button>
                        )
                    )}
                  </div>
                ) : null}
                <div
                  inert={hasDraft}
                  className="flex flex-col gap-md min-w-0 shrink-0 inert:opacity-50"
                >
                  {orderedOccurrences.map((occ) => {
                    const def = doc.structure.definitions.find((d) => d.id === occ.definitionId)
                    if (!def) return null
                    const sharedCount = doc.structure.occurrences.filter(
                      (o) => o.definitionId === def.id
                    ).length
                    const lines = doc.structure.lines
                      .filter((l) => l.definitionId === def.id)
                      .sort((a, b) => a.ordinal - b.ordinal)

                    return (
                      <section
                        key={occ.id}
                        className="rounded-md border border-border-subtle p-sm flex flex-col gap-sm"
                        aria-label={`${def.label || def.type} section`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-sm">
                          <span
                            className={`text-xs font-mono font-bold px-xs py-[1px] rounded border ${PILL_COLORS[def.type]}`}
                          >
                            {ARRANGEMENT_CODE[def.type]}
                            {occ.position + 1} · {def.label || SECTION_TYPE_LABELS[def.type]}
                          </span>
                          {sharedCount > 1 && (
                            <span className="text-xs text-amber-600">
                              Shared definition — edits apply to all {sharedCount} occurrences
                            </span>
                          )}
                        </div>

                        {lines.map((line) => {
                          const lineChords = projectedChords
                            .filter((c) => c.lineId === line.id)
                            .map((c) => {
                              const event = doc.structure.chords.find((ch) => ch.id === c.chordId)
                              return { ...c, event }
                            })
                            .filter((c) => c.event)

                          return (
                            <div key={line.id} className="flex flex-col gap-2xs">
                              <div
                                className="flex flex-wrap gap-xs items-center font-mono text-xs text-action-primary empty:hidden"
                                aria-label={`Chords for line: ${line.displayText || 'empty'}`}
                              >
                                {lineChords.map(({ chordId, rendered, event }) => {
                                  const offset =
                                    event!.anchor.kind === 'lyric_range'
                                      ? event!.anchor.startOffset
                                      : 0
                                  const sourceToken = event!.chord.sourceToken
                                  const isMoving = movingChordId === chordId
                                  return (
                                    <span
                                      key={chordId}
                                      className="inline-flex items-center gap-2xs rounded border border-border-subtle bg-background-elevated"
                                    >
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className={`h-auto min-h-0 px-2xs py-0 text-xs font-semibold ${
                                          isMoving ? 'ring-1 ring-action-primary' : ''
                                        }`}
                                        aria-label={`Edit chord ${sourceToken} (showing ${rendered})`}
                                        title={`Concert: ${sourceToken}${
                                          rendered !== sourceToken ? ` · display: ${rendered}` : ''
                                        }`}
                                        onClick={() => {
                                          setTextEntry({
                                            title: 'Edit chord',
                                            label: 'Concert chord symbol (leave empty to delete)',
                                            initialValue: sourceToken,
                                            allowEmpty: true,
                                            onSubmit: (sourceToken) => {
                                              if (!sourceToken) {
                                                history.dispatch({ type: 'delete_chord', chordId })
                                              } else {
                                                history.dispatch({
                                                  type: 'update_chord_token',
                                                  chordId,
                                                  sourceToken
                                                })
                                              }
                                            }
                                          })
                                        }}
                                      >
                                        {rendered}
                                        <span className="font-normal text-text-secondary ml-xs">
                                          {line.displayText
                                            .slice(offset)
                                            .trim()
                                            .split(/\s/)[0]
                                            ?.slice(0, 14) || 'End'}
                                        </span>
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-auto min-h-0 px-2xs py-0 text-xs"
                                        aria-label={`Move chord ${sourceToken}`}
                                        aria-pressed={isMoving}
                                        title={
                                          isMoving
                                            ? 'Click a lyric position to place this chord'
                                            : 'Move chord to a new lyric position'
                                        }
                                        onClick={() =>
                                          setMovingChordId((current) =>
                                            current === chordId ? null : chordId
                                          )
                                        }
                                      >
                                        ↦
                                      </Button>
                                    </span>
                                  )
                                })}
                                {chordDraft?.lineId === line.id && (
                                  <Input
                                    autoFocus
                                    aria-label="New chord symbol"
                                    className="h-7 w-20 text-xs"
                                    placeholder="Chord"
                                    value={chordDraft.token}
                                    onChange={(e) =>
                                      setChordDraft({ ...chordDraft, token: e.target.value })
                                    }
                                    onBlur={commitChordDraft}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        commitChordDraft()
                                      }
                                      if (e.key === 'Escape') setChordDraft(null)
                                    }}
                                  />
                                )}
                              </div>
                              <div className="flex gap-xs items-center">
                                <Input
                                  aria-label={`Lyric line ${line.ordinal + 1}`}
                                  className="min-w-0 flex-1 h-8"
                                  value={line.displayText}
                                  onChange={(e) => {
                                    const result = history.dispatch({
                                      type: 'replace_line_text',
                                      lineId: line.id,
                                      displayText: e.target.value,
                                      resolveConflicts: 'block'
                                    })
                                    if (result.conflicts.length > 0) {
                                      const remove = window.confirm(
                                        'This edit conflicts with chord anchors. Remove conflicting chords and continue?'
                                      )
                                      if (remove) {
                                        history.dispatch({
                                          type: 'replace_line_text',
                                          lineId: line.id,
                                          displayText: e.target.value,
                                          resolveConflicts: 'remove'
                                        })
                                      }
                                    }
                                  }}
                                  onClick={(e) => {
                                    const offset =
                                      (e.target as HTMLInputElement).selectionStart ?? 0
                                    if (movingChordId) {
                                      history.dispatch({
                                        type: 'move_chord_anchor',
                                        chordId: movingChordId,
                                        lineId: line.id,
                                        anchor: {
                                          kind: 'lyric_range',
                                          startOffset: offset,
                                          endOffset: offset
                                        }
                                      })
                                      setMovingChordId(null)
                                      return
                                    }
                                    if (e.altKey) {
                                      setChordDraft({ lineId: line.id, offset, token: '' })
                                    }
                                  }}
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Add chord at caret"
                                  title="Add chord (or Alt+click the lyric)"
                                  onClick={(e) => {
                                    // Clicking the button already moved focus away from the lyric.
                                    const input =
                                      e.currentTarget.parentElement?.querySelector('input')
                                    const offset = input?.selectionStart ?? line.displayText.length
                                    setChordDraft({ lineId: line.id, offset, token: '' })
                                  }}
                                >
                                  <MusicNotes size={16} />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Delete line"
                                  title="Delete line"
                                  onClick={() =>
                                    history.dispatch({ type: 'delete_line', lineId: line.id })
                                  }
                                >
                                  <X size={15} />
                                </Button>
                              </div>
                            </div>
                          )
                        })}

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="self-start text-xs"
                          onClick={() =>
                            history.dispatch({
                              type: 'insert_line',
                              definitionId: def.id,
                              displayText: ''
                            })
                          }
                        >
                          + Line
                        </Button>
                      </section>
                    )
                  })}
                </div>
                <div className="flex items-center gap-xs flex-wrap min-h-[22px]">
                  {orderedOccurrences.length > 0 ? (
                    <>
                      <span className="text-xs font-semibold text-text-muted shrink-0">
                        Structure
                      </span>
                      {orderedOccurrences.map((occ, i) => {
                        const def = doc.structure.definitions.find((d) => d.id === occ.definitionId)
                        if (!def) return null
                        return (
                          <React.Fragment key={occ.id}>
                            {i > 0 && <span className="text-text-muted/40 text-xs">·</span>}
                            <span
                              className={`text-xs font-mono font-bold px-xs py-[1px] rounded border ${PILL_COLORS[def.type]}`}
                            >
                              {ARRANGEMENT_CODE[def.type]}
                              {i + 1}
                            </span>
                          </React.Fragment>
                        )
                      })}
                    </>
                  ) : null}
                </div>
                <SongMusicControls
                  document={doc}
                  projection={projection}
                  onDispatch={(cmd) => history.dispatch(cmd)}
                  onProjectionChange={setProjection}
                />
              </div>
            </form>
            <div className="song-preview-pane">
              <SongSlidePreview
                lyrics={bulkLyricsDraft}
                structure={hasDraft ? undefined : doc.structure}
              />
            </div>
          </div>
        </div>
      </>
    )
  }
)

SongEditor.displayName = 'SongEditor'
