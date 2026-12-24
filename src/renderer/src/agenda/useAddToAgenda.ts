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
import { commitAgendaPlan, type CommitAgendaPlanDeps } from './commitAgendaPlan'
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
  const { markDirty, selectItem } = deps

  const captureCommitDeps = useCallback((): CommitAgendaPlanDeps => {
    const { items, activeId } = useServiceFlowStore.getState()
    return { items, activeId, markDirty, selectItem }
  }, [markDirty, selectItem])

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
      let now = Date.now()
      while (commit.items.some((item) => item.id === 'scripture-' + now)) now++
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
      commitAgendaPlan(plan, commit)
      toast(`Added "${title}" to Agenda`, 'success')
    },
    [captureCommitDeps, toast]
  )

  const addSong = useCallback(
    async (song: SongWithTags): Promise<void> => {
      const commitDeps = captureCommitDeps()
      const full = await hydrateSong(song)
      const settings = useSettingsStore.getState()
      const plan = buildSongAgendaItem({ now: Date.now(), song: full })
      plan.slides = await lyricsToSlidesWithDisplayFit(full.lyrics, plan.item.id, {
        templates: settings.displayTemplates,
        assignments: settings.displayTemplateAssignments,
        defaultPresentationFont: settings.defaultPresentationFont,
        roleContent: { title: full.title },
        songId: full.id,
        versionId: full.latestVersionId,
        songUpdatedAt: full.updatedAt
      })
      commitAgendaPlan(plan, commitDeps)
      window.api.songs.logRecentUsage(full.id).then((res) => {
        if (!res.success) {
          console.error('Failed to log song usage:', res.error)
        }
      })
      toast(`Added "${full.title}" to Agenda`, 'success')
    },
    [captureCommitDeps, toast]
  )

  const addDeck = useCallback(
    (deck: SlideInfo): void => {
      const plan = buildDeckAgendaItem({
        now: Date.now(),
        title: deck.title,
        content: deck.content,
        librarySlideId: deck.id
      })
      commitAgendaPlan(plan, captureCommitDeps())
      toast(`Added "${deck.title}" to Agenda`, 'success')
    },
    [captureCommitDeps, toast]
  )

  const addMedia = useCallback(
    (media: MediaInfo): void => {
      const plan = buildMediaAgendaItem({ now: Date.now(), media })
      commitAgendaPlan(plan, captureCommitDeps())
      toast(`Added "${media.title}" to Agenda`, 'success')
    },
    [captureCommitDeps, toast]
  )

  const addBlank = useCallback(
    async (type: 'song' | 'scripture' | 'presentation' | 'other'): Promise<void> => {
      const commitDeps = captureCommitDeps()
      const plan = buildBlankAgendaItem({
        now: Date.now(),
        type,
        count: commitDeps.items.length + 1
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
      commitAgendaPlan(plan, commitDeps)
      toast(`Added new ${type} item to Agenda`, 'success')
    },
    [captureCommitDeps, toast]
  )

  const addPickedMedia = useCallback(
    (filePath: string, commitDeps: CommitAgendaPlanDeps): void => {
      const plan = buildPickedMediaAgendaItem({ now: Date.now(), filePath })
      commitAgendaPlan(plan, commitDeps)
      toast(`Added media "${plan.item.title}" to Agenda`, 'success')
    },
    [toast]
  )

  const addImportedDocument = useCallback(
    async (filePath: string, commitDeps: CommitAgendaPlanDeps): Promise<void> => {
      const result = await importDocumentToAgenda(filePath, { toast, updateToast })
      if (!result.ok) return
      commitAgendaPlan(result.plan, commitDeps)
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
    [toast, updateToast]
  )

  const addDroppedFiles = useCallback(
    async (filePaths: string[]): Promise<void> => {
      const unsupportedNames: string[] = []
      for (const filePath of filePaths) {
        const kind = classifyAgendaFile(filePath)
        if (kind === 'media') {
          addPickedMedia(filePath, captureCommitDeps())
        } else if (kind === 'document') {
          await addImportedDocument(filePath, captureCommitDeps())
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
    [addImportedDocument, addPickedMedia, captureCommitDeps, toast]
  )

  const addFromToolbar = useCallback(
    (type: AgendaToolbarType): void => {
      if (type === 'media-file') {
        void (async () => {
          const res = await window.api.fs.selectFiles(AGENDA_MEDIA_FILTERS)
          if (!res.success || !res.data || res.data.length === 0) return
          for (const filePath of res.data) {
            addPickedMedia(filePath, captureCommitDeps())
          }
        })()
        return
      }
      if (type === 'document-file') {
        void (async () => {
          const res = await window.api.fs.selectFiles(AGENDA_DOCUMENT_FILTERS)
          if (!res.success || !res.data || res.data.length === 0) return
          for (const filePath of res.data) {
            await addImportedDocument(filePath, captureCommitDeps())
          }
        })()
        return
      }
      void addBlank(type)
    },
    [addBlank, addImportedDocument, addPickedMedia, captureCommitDeps]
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
