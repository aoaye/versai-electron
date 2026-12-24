import { useCallback } from 'react'
import type {
  MediaInfo,
  ProjectSlide,
  SongWithTags,
  SlideInfo,
  ScriptureSelection
} from '../../../shared/types'
import { useToast } from '../components/ui/Toast'
import { useScriptureStore } from '../stores/scriptureStore'
import { useSettingsStore } from '../stores/settingsStore'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import {
  type AgendaSelectMode,
  buildBlankAgendaItem,
  buildDeckAgendaItem,
  buildMediaAgendaItem,
  buildPickedMediaAgendaItem,
  buildScriptureAgendaItem,
  buildSongAgendaItem
} from './addToAgendaBuilders'
import {
  captureAgendaGuard,
  nextAgendaStamp,
  commitAgendaPlan,
  type CommitAgendaPlanDeps
} from './commitAgendaPlan'
import { importDocumentToAgenda } from './importDocumentToAgenda'
import { lyricsToSlidesWithDisplayFit } from '../utils/lyricsSlidesWithDisplayFit'
import { fitGeneratedPlainTextSlidesWithDisplayFit } from '../utils/generatedPlainTextSlidesWithDisplayFit'
import {
  AGENDA_DOCUMENT_FILTERS,
  AGENDA_MEDIA_FILTERS,
  classifyAgendaFile
} from '../utils/fileIngestion'

export type AgendaToolbarType =
  | 'song'
  | 'scripture'
  | 'presentation'
  | 'other'
  | 'media-file'
  | 'document-file'

export interface UseAddToAgendaDeps {
  captureGuard?: () => () => boolean
  markDirty: () => void
  selectItem: (id: string) => void
}

async function hydrateSong(song: SongWithTags): Promise<SongWithTags> {
  if (song.lyrics != null) return song
  try {
    const res = await window.api.songs.getById(song.id)
    if (res.success && res.data) return res.data
  } catch (err) {
    console.error('Failed to load song lyrics:', err)
  }
  return song
}

export function useAddToAgenda(deps: UseAddToAgendaDeps): {
  addScripture: (
    title: string,
    slides: ProjectSlide[],
    scriptureSelection?: ScriptureSelection,
    select?: AgendaSelectMode
  ) => void
  addSong: (song: SongWithTags) => Promise<void>
  addDeck: (deck: SlideInfo) => void
  addMedia: (media: MediaInfo) => void
  addBlank: (type: 'song' | 'scripture' | 'presentation' | 'other') => Promise<void>
  addPickedMedia: (filePath: string, commitDeps: CommitAgendaPlanDeps) => void
  addImportedDocument: (filePath: string, commitDeps: CommitAgendaPlanDeps) => Promise<void>
  addDroppedFiles: (filePaths: string[]) => Promise<void>
  addFromToolbar: (type: AgendaToolbarType) => void
} {
  const { toast, updateToast } = useToast()
  const { markDirty, selectItem, captureGuard = captureAgendaGuard } = deps

  const captureCommitDeps = useCallback((): CommitAgendaPlanDeps => {
    return { isCurrent: captureGuard(), markDirty, selectItem }
  }, [captureGuard, markDirty, selectItem])

  const cancel = useCallback(
    (toastId?: string): void => {
      const message =
        'Agenda changed. Pending additions were canceled. Try again in the current Agenda.'
      if (toastId) updateToast(toastId, { message, type: 'warning', duration: 5000 })
      else toast(message, 'warning')
    },
    [toast, updateToast]
  )

  const addScripture = useCallback(
    (
      title: string,
      slides: ProjectSlide[],
      scriptureSelection?: ScriptureSelection,
      select?: AgendaSelectMode
    ): void => {
      const scriptureStore = useScriptureStore.getState()
      const settings = useSettingsStore.getState()
      const commit = captureCommitDeps()
      let now = nextAgendaStamp()
      while (useServiceFlowStore.getState().items.some((item) => item.id === 'scripture-' + now))
        now = nextAgendaStamp()
      const plan = buildScriptureAgendaItem({
        now,
        title,
        slides,
        select,
        scriptureSelection:
          scriptureSelection ??
          (scriptureStore.selection.segments.length > 0
            ? {
                translationId:
                  settings.primaryTranslationId || scriptureStore.selection.translationId,
                secondaryTranslationId: settings.secondaryTranslationId,
                segments: scriptureStore.selection.segments
              }
            : undefined)
      })
      if (!commitAgendaPlan(plan, commit)) return cancel()
      toast(`Added "${title}" to Agenda`, 'success')
    },
    [cancel, captureCommitDeps, toast]
  )

  const addSong = useCallback(
    async (song: SongWithTags): Promise<void> => {
      const commitDeps = captureCommitDeps()
      const full = await hydrateSong(song)
      if (!commitDeps.isCurrent()) return cancel()
      const settings = useSettingsStore.getState()
      const plan = buildSongAgendaItem({ now: nextAgendaStamp(), song: full })
      plan.slides = await lyricsToSlidesWithDisplayFit(full.lyrics, plan.item.id, {
        templates: settings.displayTemplates,
        assignments: settings.displayTemplateAssignments,
        defaultPresentationFont: settings.defaultPresentationFont,
        roleContent: { title: full.title },
        songId: full.id,
        versionId: full.latestVersionId,
        songUpdatedAt: full.updatedAt
      })
      if (!commitAgendaPlan(plan, commitDeps)) return cancel()
      window.api.songs.logRecentUsage(full.id).then((res) => {
        if (!res.success) {
          console.error('Failed to log song usage:', res.error)
        }
      })
      toast(`Added "${full.title}" to Agenda`, 'success')
    },
    [cancel, captureCommitDeps, toast]
  )

  const addDeck = useCallback(
    (deck: SlideInfo): void => {
      const plan = buildDeckAgendaItem({
        now: nextAgendaStamp(),
        title: deck.title,
        content: deck.content,
        librarySlideId: deck.id
      })
      if (!commitAgendaPlan(plan, captureCommitDeps())) return cancel()
      toast(`Added "${deck.title}" to Agenda`, 'success')
    },
    [cancel, captureCommitDeps, toast]
  )

  const addMedia = useCallback(
    (media: MediaInfo): void => {
      const plan = buildMediaAgendaItem({ now: nextAgendaStamp(), media })
      if (!commitAgendaPlan(plan, captureCommitDeps())) return cancel()
      toast(`Added "${media.title}" to Agenda`, 'success')
    },
    [cancel, captureCommitDeps, toast]
  )

  const addBlank = useCallback(
    async (type: 'song' | 'scripture' | 'presentation' | 'other'): Promise<void> => {
      const commitDeps = captureCommitDeps()
      const plan = buildBlankAgendaItem({
        now: nextAgendaStamp(),
        type,
        count: useServiceFlowStore.getState().items.length + 1
      })
      // Generated plain-text cues (not scripture placeholders, not authored decks)
      // get VRS-121 fit + pagination against their assignment-matrix row.
      if (type === 'song' || type === 'presentation' || type === 'other') {
        const settings = useSettingsStore.getState()
        plan.slides = await fitGeneratedPlainTextSlidesWithDisplayFit(plan.slides, {
          templates: settings.displayTemplates,
          assignments: settings.displayTemplateAssignments,
          defaultPresentationFont: settings.defaultPresentationFont,
          contentType: type
        })
      }
      if (!commitAgendaPlan(plan, commitDeps)) return cancel()
      toast(`Added new ${type} item to Agenda`, 'success')
    },
    [cancel, captureCommitDeps, toast]
  )

  const addPickedMedia = useCallback(
    (filePath: string, commitDeps: CommitAgendaPlanDeps): void => {
      const plan = buildPickedMediaAgendaItem({ now: nextAgendaStamp(), filePath })
      if (!commitAgendaPlan(plan, commitDeps)) return cancel()
      toast(`Added media "${plan.item.title}" to Agenda`, 'success')
    },
    [cancel, toast]
  )

  const addImportedDocument = useCallback(
    async (filePath: string, commitDeps: CommitAgendaPlanDeps): Promise<void> => {
      const result = await importDocumentToAgenda(filePath, { toast, updateToast })
      if (!result.ok) {
        if (!commitDeps.isCurrent()) cancel()
        return
      }
      if (!commitAgendaPlan(result.plan, commitDeps)) return cancel(result.toastId)
      if (result.toastId) {
        updateToast(result.toastId, {
          message: result.successMessage,
          type: result.successType,
          duration: 4000
        })
      } else {
        toast(result.successMessage, result.successType)
      }
    },
    [cancel, toast, updateToast]
  )

  const addFiles = useCallback(
    async (
      filePaths: string[],
      commit: CommitAgendaPlanDeps,
      kindOverride?: 'media' | 'document'
    ): Promise<void> => {
      const unsupportedNames: string[] = []
      for (const filePath of filePaths) {
        if (!commit.isCurrent()) return cancel()
        const kind = kindOverride ?? classifyAgendaFile(filePath)
        if (kind === 'media') {
          addPickedMedia(filePath, commit)
        } else if (kind === 'document') {
          await addImportedDocument(filePath, commit)
          if (!commit.isCurrent()) return
        } else {
          const name = filePath.replace(/\\/g, '/').split('/').pop() || filePath
          unsupportedNames.push(name)
        }
      }
      if (unsupportedNames.length > 0) {
        toast(
          `Unsupported file type for Agenda: ${unsupportedNames.join(', ')}. Drop supported media, presentation, or document files.`,
          'danger'
        )
      }
    },
    [addImportedDocument, addPickedMedia, cancel, toast]
  )
  const addDroppedFiles = useCallback(
    (filePaths: string[]) => addFiles(filePaths, captureCommitDeps()),
    [addFiles, captureCommitDeps]
  )

  const addFromToolbar = useCallback(
    (type: AgendaToolbarType): void => {
      if (type === 'media-file' || type === 'document-file') {
        const commit = captureCommitDeps()
        const media = type === 'media-file'
        void (async () => {
          const res = await window.api.fs.selectFiles(
            media ? AGENDA_MEDIA_FILTERS : AGENDA_DOCUMENT_FILTERS
          )
          if (!res.success || !res.data?.length) return
          await addFiles(res.data, commit, media ? 'media' : 'document')
        })()
        return
      }
      void addBlank(type)
    },
    [addBlank, addFiles, captureCommitDeps]
  )

  return {
    addScripture,
    addSong,
    addDeck,
    addMedia,
    addBlank,
    addPickedMedia,
    addImportedDocument,
    addDroppedFiles,
    addFromToolbar
  }
}
